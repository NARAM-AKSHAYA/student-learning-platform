import { API_BASE_URL } from "../config";

import { useCallback, useEffect, useRef, useState } from "react";
import "./StudentAssessmentAttempt.css";

const API_URL = API_BASE_URL;

function StudentAssessmentAttempt({ assessmentId, onBack, onSubmitted }) {
    const [assessment, setAssessment] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [attempt, setAttempt] = useState(null);
    const [answers, setAnswers] = useState({});
    const [answersLoaded, setAnswersLoaded] = useState(false);
    const [currentQuestion, setCurrentQuestion] = useState(0);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [saveError, setSaveError] = useState("");
    const [remainingSeconds, setRemainingSeconds] = useState(null);
    const [submitted, setSubmitted] = useState(false);

    const submissionLock = useRef(false);
    const saveQueueRef = useRef(Promise.resolve());
    const answersRef = useRef({});
    const mountedRef = useRef(true);

    const getAnswerStorageKey = (attemptId) =>
        `student_assessment_answers_${attemptId}`;

    // Queue autosaves so older requests cannot overwrite newer selections.
    const queueAnswerSave = useCallback((token, questionId, option) => {
        saveQueueRef.current = saveQueueRef.current
            .then(async () => {
                const response = await fetch(
                    `${API_URL}/student/assessments/${assessmentId}/answers`,
                    {
                        method: "POST",
                        headers: {
                            Authorization: `Bearer ${token}`,
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            answers: [
                                {
                                    question_id: questionId,
                                    selected_option: option
                                }
                            ]
                        })
                    }
                );

                const data = await response.json();

                if (!response.ok) {
                    throw new Error(
                        data.message || "Unable to save your answer."
                    );
                }

                if (mountedRef.current) {
                    setSaveError("");
                }
            })
            .catch((err) => {
                console.error("Answer autosave failed:", err);

                if (mountedRef.current) {
                    setSaveError(
                        "Some answers could not be saved yet. They will be included when you submit."
                    );
                }
            });

        return saveQueueRef.current;
    }, [assessmentId]);

    const loadAssessment = useCallback(async () => {
        try {
            setLoading(true);
            setError("");
            setSaveError("");
            setAnswers({});
            answersRef.current = {};
            setAnswersLoaded(false);
            setAttempt(null);
            setSubmitted(false);
            setCurrentQuestion(0);
            setRemainingSeconds(null);
            setAssessment(null);
            setQuestions([]);
            submissionLock.current = false;
            saveQueueRef.current = Promise.resolve();

            const token = localStorage.getItem("token");

            if (!token) {
                throw new Error(
                    "Your session has expired. Please log in again."
                );
            }

            // Load assessment details and any answers already saved on the server.
            const detailResponse = await fetch(
                `${API_URL}/student/assessments/${assessmentId}`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            const detailData = await detailResponse.json();

            if (!detailResponse.ok) {
                throw new Error(
                    detailData.message || "Unable to load assessment."
                );
            }

            setAssessment(detailData.assessment);

            const loadedQuestions = detailData.questions || [];
            setQuestions(loadedQuestions);

            if (!loadedQuestions.length) {
                throw new Error(
                    "No questions are available for this assessment."
                );
            }

            // Resume an active attempt or create a new attempt.
            const startResponse = await fetch(
                `${API_URL}/student/assessments/${assessmentId}/start`,
                {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${token}`,
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({})
                }
            );

            const startData = await startResponse.json();

            if (!startResponse.ok) {
                throw new Error(
                    startData.message || "Unable to start assessment."
                );
            }

            const activeAttempt =
                startData.attempt ||
                startData.data?.attempt ||
                startData;

            if (!activeAttempt?.id) {
                throw new Error(
                    "The server did not return a valid assessment attempt."
                );
            }

            if (activeAttempt.status !== "in_progress") {
                throw new Error(
                    "There is no active attempt. Please refresh your assessments and try again."
                );
            }

            setAttempt(activeAttempt);

            // Restore server-saved answers.
            const restoredAnswers = {};

            (detailData.savedAnswers || []).forEach((item) => {
                if (item.question_id && item.selected_option) {
                    restoredAnswers[item.question_id] =
                        item.selected_option;
                }
            });

            // Merge local answers as a fallback for answers not yet autosaved.
            const storageKey = getAnswerStorageKey(activeAttempt.id);
            const localSavedAnswers = localStorage.getItem(storageKey);

            if (localSavedAnswers) {
                try {
                    const parsedAnswers = JSON.parse(localSavedAnswers);

                    if (
                        parsedAnswers &&
                        typeof parsedAnswers === "object" &&
                        !Array.isArray(parsedAnswers)
                    ) {
                        Object.assign(restoredAnswers, parsedAnswers);
                    } else {
                        localStorage.removeItem(storageKey);
                    }
                } catch {
                    localStorage.removeItem(storageKey);
                }
            }

            answersRef.current = restoredAnswers;
            setAnswers(restoredAnswers);
            setAnswersLoaded(true);

            // Synchronize locally restored answers with the backend.
            Object.entries(restoredAnswers).forEach(
                ([questionId, option]) => {
                    if (["A", "B", "C", "D"].includes(option)) {
                        queueAnswerSave(token, questionId, option);
                    }
                }
            );
        } catch (err) {
            setError(err.message || "Something went wrong.");
        } finally {
            setLoading(false);
        }
    }, [assessmentId, queueAnswerSave]);

    useEffect(() => {
        mountedRef.current = true;
        loadAssessment();

        return () => {
            mountedRef.current = false;
        };
    }, [loadAssessment]);

    // Keep a local backup for recovery if the browser or connection fails.
    useEffect(() => {
        if (!attempt?.id || !answersLoaded || submitted) return;

        try {
            localStorage.setItem(
                getAnswerStorageKey(attempt.id),
                JSON.stringify(answers)
            );
        } catch (err) {
            console.error("Unable to save local answers:", err);
        }
    }, [answers, answersLoaded, attempt, submitted]);

    // Countdown uses the backend expiry time.
    useEffect(() => {
        if (!attempt?.expires_at || submitted) return;

        const updateTimer = () => {
            const difference = Math.max(
                0,
                Math.floor(
                    (new Date(attempt.expires_at).getTime() - Date.now()) / 1000
                )
            );

            setRemainingSeconds(difference);
        };

        updateTimer();

        const timer = setInterval(updateTimer, 1000);

        return () => clearInterval(timer);
    }, [attempt, submitted]);

    const formatTime = (seconds) => {
        if (seconds === null) return "--:--";

        const minutes = Math.floor(seconds / 60);
        const remaining = seconds % 60;

        return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
    };

    const selectAnswer = (questionId, option) => {
        if (submitting || submitted || remainingSeconds === 0) return;

        const updatedAnswers = {
            ...answersRef.current,
            [questionId]: option
        };

        answersRef.current = updatedAnswers;
        setAnswers(updatedAnswers);
        setSaveError("");

        const token = localStorage.getItem("token");

        if (token) {
            queueAnswerSave(token, questionId, option);
        }
    };

    const handleSubmit = useCallback(async (automatic = false) => {
        if (
            submissionLock.current ||
            submitting ||
            submitted ||
            !attempt?.id
        ) {
            return;
        }

        if (!automatic) {
            const unanswered = questions.filter(
                question => !answersRef.current[question.question_id]
            );

            const confirmed = window.confirm(
                unanswered.length > 0
                    ? `You have ${unanswered.length} unanswered question(s). Submit anyway?`
                    : "Are you sure you want to submit your assessment?"
            );

            if (!confirmed) return;
        }

        submissionLock.current = true;

        try {
            setSubmitting(true);
            setError("");
            setSaveError("");

            const token = localStorage.getItem("token");

            if (!token) {
                throw new Error(
                    "Your session has expired. Please log in again."
                );
            }

            // Wait until all queued autosave requests have finished.
            await saveQueueRef.current;

            // Include every question, including unanswered questions.
            const answerList = questions.map(question => ({
                question_id: question.question_id,
                selected_option:
                    answersRef.current[question.question_id] || null
            }));

            const response = await fetch(
                `${API_URL}/student/assessments/${assessmentId}/submit`,
                {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${token}`,
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        answers: answerList
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Unable to submit assessment."
                );
            }

            setSubmitted(true);

            localStorage.removeItem(getAnswerStorageKey(attempt.id));

            if (onSubmitted) {
                onSubmitted();
            }
        } catch (err) {
            setError(err.message || "Unable to submit assessment.");
            submissionLock.current = false;
        } finally {
            setSubmitting(false);
        }
    }, [
        assessmentId,
        attempt,
        onSubmitted,
        questions,
        submitted,
        submitting
    ]);

    // Automatically submit when the timer reaches zero.
    useEffect(() => {
        if (
            remainingSeconds === 0 &&
            attempt?.id &&
            !submitted &&
            !submitting
        ) {
            handleSubmit(true);
        }
    }, [
        remainingSeconds,
        attempt,
        submitted,
        submitting,
        handleSubmit
    ]);

    if (loading) {
        return (
            <section className="student-panel">
                <div className="student-state">
                    Loading assessment...
                </div>
            </section>
        );
    }

    if (error && !attempt) {
        return (
            <section className="student-panel">
                <div className="student-error">{error}</div>
                <button
                    className="student-primary-button"
                    onClick={onBack}
                >
                    Back to Assessments
                </button>
            </section>
        );
    }

    if (submitted) {
        return (
            <section className="student-panel sat-complete">
                <div className="sat-complete-icon">✓</div>
                <h2>Assessment Submitted</h2>
                <p>
                    Your answers have been submitted successfully.
                    Your instructor must release the results before
                    you can view your score.
                </p>
                <button
                    className="student-primary-button"
                    onClick={onBack}
                >
                    Back to Assessments
                </button>
            </section>
        );
    }

    const question = questions[currentQuestion];

    if (!question) {
        return (
            <section className="student-panel">
                <p>No questions are available for this assessment.</p>
                <button
                    className="student-primary-button"
                    onClick={onBack}
                >
                    Back
                </button>
            </section>
        );
    }

    const options = [
        { key: "A", value: question.option_a },
        { key: "B", value: question.option_b },
        { key: "C", value: question.option_c },
        { key: "D", value: question.option_d }
    ];

    const answeredCount = questions.filter(
        item => answers[item.question_id]
    ).length;

    return (
        <section className="student-panel sat-container">
            <div className="sat-header">
                <div>
                    <h2>{assessment?.title}</h2>
                    <p>{assessment?.course_title}</p>
                </div>

                <div className="sat-timer">
                    <span>TIME REMAINING</span>
                    <strong
                        className={
                            remainingSeconds !== null &&
                            remainingSeconds < 300
                                ? "sat-warning"
                                : ""
                        }
                    >
                        {formatTime(remainingSeconds)}
                    </strong>
                </div>
            </div>

            {error && (
                <div className="student-error sat-error">
                    {error}
                </div>
            )}

            {saveError && (
                <div className="student-error sat-error">
                    {saveError}
                </div>
            )}

            {remainingSeconds === 0 && submitting && (
                <div className="student-error sat-error">
                    Time is over. Your assessment is being submitted automatically.
                </div>
            )}

            <div className="sat-progress">
                <div>
                    Question {currentQuestion + 1} of {questions.length}
                </div>
                <div>{answeredCount} answered</div>
            </div>

            <div className="sat-progress-track">
                <div
                    className="sat-progress-fill"
                    style={{
                        width: `${((currentQuestion + 1) / questions.length) * 100}%`
                    }}
                />
            </div>

            <div className="sat-question">
                <div className="sat-question-number">
                    QUESTION {currentQuestion + 1}
                </div>

                <h3>{question.question_text}</h3>

                <div className="sat-options">
                    {options.map(option => (
                        <label
                            key={option.key}
                            className={
                                answers[question.question_id] === option.key
                                    ? "sat-option selected"
                                    : "sat-option"
                            }
                        >
                            <input
                                type="radio"
                                name={`question-${question.question_id}`}
                                value={option.key}
                                checked={
                                    answers[question.question_id] === option.key
                                }
                                disabled={
                                    submitting ||
                                    remainingSeconds === 0
                                }
                                onChange={() =>
                                    selectAnswer(
                                        question.question_id,
                                        option.key
                                    )
                                }
                            />

                            <span className="sat-option-letter">
                                {option.key}
                            </span>

                            <span className="sat-option-text">
                                {option.value}
                            </span>
                        </label>
                    ))}
                </div>
            </div>

            <div className="sat-question-navigation">
                <button
                    className="sat-secondary-button"
                    disabled={
                        currentQuestion === 0 ||
                        submitting ||
                        remainingSeconds === 0
                    }
                    onClick={() =>
                        setCurrentQuestion(previous => previous - 1)
                    }
                >
                    ← Previous
                </button>

                {currentQuestion < questions.length - 1 ? (
                    <button
                        className="student-primary-button"
                        disabled={
                            submitting ||
                            remainingSeconds === 0
                        }
                        onClick={() =>
                            setCurrentQuestion(previous => previous + 1)
                        }
                    >
                        Next →
                    </button>
                ) : (
                    <button
                        className="sat-submit-button"
                        disabled={
                            submitting ||
                            remainingSeconds === 0
                        }
                        onClick={() => handleSubmit(false)}
                    >
                        {submitting ? "Submitting..." : "Submit Assessment"}
                    </button>
                )}
            </div>

            <div className="sat-question-palette">
                <h4>Question Navigation</h4>

                <div className="sat-palette-grid">
                    {questions.map((item, index) => (
                        <button
                            key={item.question_id}
                            className={[
                                "sat-palette-button",
                                currentQuestion === index ? "current" : "",
                                answers[item.question_id] ? "answered" : ""
                            ].join(" ")}
                            disabled={
                                submitting ||
                                remainingSeconds === 0
                            }
                            onClick={() => setCurrentQuestion(index)}
                        >
                            {index + 1}
                        </button>
                    ))}
                </div>
            </div>
        </section>
    );
}

export default StudentAssessmentAttempt;
