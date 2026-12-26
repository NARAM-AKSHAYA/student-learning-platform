import { API_BASE_URL } from "../config";

import { useEffect, useState } from "react";
import "./StudentAssessmentResults.css";

const API_URL = API_BASE_URL;

function StudentAssessmentResults({ assessmentId, onBack }) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [noAnswersSubmitted, setNoAnswersSubmitted] = useState(false);

    useEffect(() => {
        let isMounted = true;

        const fetchResult = async () => {
            try {
                setLoading(true);
                setError("");
                setData(null);
                setNoAnswersSubmitted(false);

                const token = localStorage.getItem("token");

                if (!token) {
                    throw new Error(
                        "Your session has expired. Please log in again."
                    );
                }

                const response = await fetch(
                    `${API_URL}/student/assessments/${assessmentId}/result`,
                    {
                        headers: {
                            Authorization: `Bearer ${token}`
                        }
                    }
                );

                const result = await response.json();

                if (!response.ok || !result.success) {
                    const message = result.message || "";

                    if (
                        message.toLowerCase().includes(
                            "no submitted assessment result found"
                        )
                    ) {
                        if (isMounted) {
                            setNoAnswersSubmitted(true);
                        }
                        return;
                    }

                    throw new Error(
                        message || "Unable to load assessment results."
                    );
                }

                if (isMounted) {
                    setData(result);
                }
            } catch (err) {
                if (isMounted) {
                    setError(
                        err.message || "Unable to load assessment results."
                    );
                }
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        if (assessmentId) {
            fetchResult();
        } else {
            setError("Assessment ID is missing.");
            setLoading(false);
        }

        return () => {
            isMounted = false;
        };
    }, [assessmentId]);

    if (loading) {
        return (
            <div className="sar-state">
                Loading assessment results...
            </div>
        );
    }

    if (noAnswersSubmitted) {
    return (
        <div className="sar-container">
            <div className="sar-header">
                <button
                    className="sar-back-button"
                    onClick={onBack}
                >
                    ← Back to Assessments
                </button>

                <h2>Assessment Result</h2>
                <p>Introduction to Data Analytics</p>
                <span>Data Analytics</span>
            </div>

            <div className="sar-state">
                <h2>Assessment Auto-Submitted</h2>

                <p>
                    Your assessment time expired and the assessment
                    was automatically submitted.
                </p>

                <p>
                    You did not answer any questions, so no answers
                    were saved and no marks could be awarded.
                </p>

                <h3>No Result Available</h3>

                <p>
                    Correct answers, marks, and question-wise
                    explanations are not available for this attempt.
                </p>
            </div>
        </div>
    );
}

    if (error) {
        return (
            <div className="sar-state sar-error">
                <p>{error}</p>
                <button onClick={onBack}>Go Back</button>
            </div>
        );
    }

    if (!data || !data.result) {
        return (
            <div className="sar-state">
                <p>Assessment result is not available yet.</p>
                <button onClick={onBack}>Go Back</button>
            </div>
        );
    }

    const { assessment, result } = data;
    const answers = Array.isArray(data.answers) ? data.answers : [];

    if (result.result_status === "pending") {
        return (
            <div className="sar-container">
                <div className="sar-header">
                    <button
                        className="sar-back-button"
                        onClick={onBack}
                    >
                        ← Back to Assessments
                    </button>

                    <h2>Assessment Result</h2>
                    <p>{assessment?.title}</p>
                    <span>{assessment?.course_title}</span>
                </div>

                <div className="sar-state">
                    <h2>Results Not Released Yet</h2>

                    <p>
                        Your assessment has been submitted and evaluated.
                        Your instructor has not released the results yet.
                    </p>

                    <p>
                        Please check again after your instructor releases
                        the results.
                    </p>

                    <button
                        className="sar-back-button"
                        onClick={onBack}
                    >
                        Back to Assessments
                    </button>
                </div>
            </div>
        );
    }

    const correctCount = answers.filter(
        answer => answer.is_correct === true
    ).length;

    const unansweredCount = answers.filter(
        answer => !answer.selected_option
    ).length;

    const incorrectCount = answers.filter(
        answer =>
            answer.selected_option &&
            answer.is_correct === false
    ).length;

    const percentage = Math.min(
        100,
        Math.max(0, Number(result.percentage) || 0)
    );

    const formatMarks = (value) => {
        const number = Number(value);

        return Number.isFinite(number)
            ? number.toFixed(2).replace(/\.00$/, "")
            : "0";
    };

    return (
        <div className="sar-container">

            <div className="sar-header">
                <button
                    className="sar-back-button"
                    onClick={onBack}
                >
                    ← Back to Assessments
                </button>

                <h2>Assessment Results</h2>
                <p>{assessment?.title}</p>
                <span>{assessment?.course_title}</span>
            </div>

            <div className="sar-summary">

                <div className="sar-score-card">
                    <span>Final Score</span>
                    <h1>{percentage.toFixed(1)}%</h1>
                    <span>
                        {formatMarks(result.obtained_marks)} /{" "}
                        {formatMarks(result.total_marks)} marks
                    </span>
                </div>

                <div className="sar-status-card">
                    <span>Result Status</span>
                    <h2
                        className={
                            result.result_status === "passed"
                                ? "sar-passed"
                                : "sar-failed"
                        }
                    >
                        {String(result.result_status).toUpperCase()}
                    </h2>
                </div>

                <div className="sar-stat-card">
                    <h2>{correctCount}</h2>
                    <span>Correct Answers</span>
                </div>

                <div className="sar-stat-card">
                    <h2>{incorrectCount}</h2>
                    <span>Incorrect Answers</span>
                </div>

                <div className="sar-stat-card">
                    <h2>{unansweredCount}</h2>
                    <span>Unanswered</span>
                </div>

            </div>

            <div className="sar-progress-section">
                <div className="sar-progress-label">
                    <span>Overall Performance</span>
                    <strong>{percentage.toFixed(1)}%</strong>
                </div>

                <div className="sar-progress-track">
                    <div
                        className="sar-progress-fill"
                        style={{
                            width: `${percentage}%`
                        }}
                    />
                </div>
            </div>

            <div className="sar-answer-section">
                <h2>Question-wise Review</h2>

                {answers.length === 0 ? (
                    <p>No question-wise details are available.</p>
                ) : (
                    answers.map((answer, index) => {
                        const selectedOption = answer.selected_option;

                        const selectedText = selectedOption
                            ? answer[
                                `option_${selectedOption.toLowerCase()}`
                            ]
                            : null;

                        const correctOption = answer.correct_option;

                        const correctText = correctOption
                            ? answer[
                                `option_${correctOption.toLowerCase()}`
                            ]
                            : null;

                        const isUnanswered = !selectedOption;
                        const isCorrect = answer.is_correct === true;

                        const questionClass = isCorrect
                            ? "sar-question-correct"
                            : "sar-question-incorrect";

                        return (
                            <div
                                className={`sar-question-card ${questionClass}`}
                                key={answer.question_id || index}
                            >
                                <div className="sar-question-heading">
                                    <h3>Question {index + 1}</h3>

                                    <span
                                        className={
                                            isCorrect
                                                ? "sar-correct-label"
                                                : "sar-incorrect-label"
                                        }
                                    >
                                        {isUnanswered
                                            ? "Not Answered"
                                            : isCorrect
                                                ? "Correct"
                                                : "Incorrect"}
                                    </span>
                                </div>

                                <p className="sar-question-text">
                                    {answer.question_text}
                                </p>

                                <div className="sar-answer-detail">
                                    <p>
                                        <strong>Your answer:</strong>{" "}
                                        {selectedOption
                                            ? `${selectedOption}. ${selectedText || ""}`
                                            : "Not answered"}
                                    </p>

                                    <p>
                                        <strong>Correct answer:</strong>{" "}
                                        {correctOption
                                            ? `${correctOption}. ${correctText || ""}`
                                            : "Not available"}
                                    </p>

                                    <p>
                                        <strong>Marks awarded:</strong>{" "}
                                        {formatMarks(answer.marks_awarded)} /{" "}
                                        {formatMarks(answer.marks)}
                                    </p>
                                </div>

                                {answer.explanation && (
                                    <div className="sar-explanation">
                                        <strong>Explanation</strong>
                                        <p>{answer.explanation}</p>
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}
            </div>

            <div className="sar-footer">
                Submitted:{" "}
                {result.submitted_at
                    ? new Date(result.submitted_at).toLocaleString()
                    : "Not available"}
            </div>

        </div>
    );
}

export default StudentAssessmentResults;
