import { API_ORIGIN } from "../config";
import { useEffect, useState } from "react";
import "./InstructorAssessments.css";

const API_BASE_URL = API_ORIGIN;

function InstructorAssessments() {
    const [courses, setCourses] = useState([]);
    const [assessments, setAssessments] = useState([]);
    const [questions, setQuestions] = useState([]);

    const [selectedCourse, setSelectedCourse] = useState("");
    const [selectedQuestions, setSelectedQuestions] = useState({});

    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [duration, setDuration] = useState(30);
    const [startTime, setStartTime] = useState("");
    const [endTime, setEndTime] = useState("");

    const [showCreateForm, setShowCreateForm] = useState(false);
    const [loading, setLoading] = useState(true);
    const [questionsLoading, setQuestionsLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    // ASSESSMENT DETAILS
    const [showDetails, setShowDetails] = useState(false);
    const [selectedAssessment, setSelectedAssessment] = useState(null);
    const [assessmentQuestions, setAssessmentQuestions] = useState([]);
    const [detailsLoading, setDetailsLoading] = useState(false);

    // EDIT ASSESSMENT
    const [editMode, setEditMode] = useState(false);
    const [editTitle, setEditTitle] = useState("");
    const [editDescription, setEditDescription] = useState("");
    const [editDuration, setEditDuration] = useState(30);
    const [editStartTime, setEditStartTime] = useState("");
    const [editEndTime, setEditEndTime] = useState("");

    // QUESTION MANAGEMENT
    const [availableQuestions, setAvailableQuestions] = useState([]);
    const [questionsToAdd, setQuestionsToAdd] = useState({});
    const [markInputs, setMarkInputs] = useState({});
    const [addingQuestions, setAddingQuestions] = useState(false);

    // RELEASE RESULTS
    const [releasingResults, setReleasingResults] = useState(false);

    const token = localStorage.getItem("token");

    const requestHeaders = {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
    };

    // --------------------------------------------------
    // COMMON API REQUEST
    // --------------------------------------------------

    const apiRequest = async (url, options = {}) => {
        const response = await fetch(`${API_BASE_URL}${url}`, {
            ...options,
            headers: {
                ...requestHeaders,
                ...(options.headers || {})
            }
        });

        let data;

        try {
            data = await response.json();
        } catch {
            throw new Error("The server returned an invalid response.");
        }

        if (!response.ok || !data.success) {
            throw new Error(data.message || "Something went wrong.");
        }

        return data;
    };

    // --------------------------------------------------
    // QUESTION TYPE NORMALIZATION
    // --------------------------------------------------

    const getQuestionType = (type) => {
        return String(type || "")
            .trim()
            .toLowerCase()
            .replace(/[\s-]+/g, "_");
    };

    // --------------------------------------------------
    // LOAD COURSES AND ASSESSMENTS
    // --------------------------------------------------

    const loadInitialData = async () => {
        setLoading(true);
        setError("");

        try {
            const [courseData, assessmentData] = await Promise.all([
                apiRequest("/api/instructor/courses?search="),
                apiRequest("/api/instructor/assessments")
            ]);

            setCourses(courseData.courses || []);
            setAssessments(assessmentData.assessments || []);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadInitialData();
    }, []);

    // --------------------------------------------------
    // LOAD AVAILABLE QUESTIONS
    // --------------------------------------------------

    const loadQuestions = async (courseId) => {
        setQuestions([]);
        setSelectedQuestions({});

        if (!courseId) return;

        setQuestionsLoading(true);
        setError("");

        try {
            const data = await apiRequest(
                `/api/instructor/assessments/available-questions?course_id=${courseId}`
            );

            setQuestions(data.questions || []);
        } catch (err) {
            setError(err.message);
        } finally {
            setQuestionsLoading(false);
        }
    };

    const handleCourseChange = (event) => {
        const courseId = event.target.value;
        setSelectedCourse(courseId);
        loadQuestions(courseId);
    };

    // --------------------------------------------------
    // CREATE ASSESSMENT QUESTION SELECTION
    // --------------------------------------------------

    const toggleQuestion = (questionId) => {
        setSelectedQuestions((previous) => {
            const updated = { ...previous };

            if (updated[questionId]) {
                delete updated[questionId];
            } else {
                updated[questionId] = 1;
            }

            return updated;
        });
    };

    const updateQuestionMarks = (questionId, marks) => {
        setSelectedQuestions((previous) => ({
            ...previous,
            [questionId]: Math.max(1, Number(marks) || 1)
        }));
    };

    const selectedQuestionCount = Object.keys(selectedQuestions).length;

    const totalMarks = Object.values(selectedQuestions).reduce(
        (total, marks) => total + Number(marks),
        0
    );

    // --------------------------------------------------
    // RESET CREATE FORM
    // --------------------------------------------------

    const resetForm = () => {
        setTitle("");
        setDescription("");
        setDuration(30);
        setStartTime("");
        setEndTime("");
        setSelectedCourse("");
        setSelectedQuestions({});
        setQuestions([]);
        setShowCreateForm(false);
    };

    // --------------------------------------------------
    // CREATE ASSESSMENT
    // --------------------------------------------------

    const handleCreateAssessment = async (event) => {
        event.preventDefault();

        setError("");
        setMessage("");

        if (!selectedCourse) {
            setError("Please select a course.");
            return;
        }

        if (!title.trim()) {
            setError("Assessment title is required.");
            return;
        }

        if (selectedQuestionCount === 0) {
            setError("Please select at least one question.");
            return;
        }

        if (Number(duration) <= 0) {
            setError("Duration must be greater than zero.");
            return;
        }

        if (startTime && endTime && new Date(endTime) <= new Date(startTime)) {
            setError("End time must be later than start time.");
            return;
        }

        const questionItems = Object.entries(selectedQuestions).map(
            ([questionId, marks]) => ({
                question_id: Number(questionId),
                marks: Number(marks)
            })
        );

        const payload = {
            course_id: Number(selectedCourse),
            title: title.trim(),
            description: description.trim(),
            duration_minutes: Number(duration),
            start_time: startTime ? new Date(startTime).toISOString() : null,
            end_time: endTime ? new Date(endTime).toISOString() : null,
            questions: questionItems
        };

        setSaving(true);

        try {
            await apiRequest("/api/instructor/assessments", {
                method: "POST",
                body: JSON.stringify(payload)
            });

            setMessage("Assessment saved successfully as a draft.");
            resetForm();
            await loadInitialData();
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    // --------------------------------------------------
    // FORMAT DATE FOR DATETIME-LOCAL INPUT
    // --------------------------------------------------

    const formatDateTimeLocal = (dateValue) => {
        if (!dateValue) return "";

        const date = new Date(dateValue);

        if (Number.isNaN(date.getTime())) return "";

        const localDate = new Date(
            date.getTime() - date.getTimezoneOffset() * 60000
        );

        return localDate.toISOString().slice(0, 16);
    };

    // --------------------------------------------------
    // VIEW ASSESSMENT DETAILS
    // --------------------------------------------------

    const openAssessmentDetails = async (assessmentId) => {
        setShowDetails(true);
        setDetailsLoading(true);
        setEditMode(false);
        setError("");
        setMessage("");

        setSelectedAssessment(null);
        setAssessmentQuestions([]);
        setAvailableQuestions([]);
        setQuestionsToAdd({});
        setMarkInputs({});

        try {
            const data = await apiRequest(
                `/api/instructor/assessments/${assessmentId}`
            );

            setSelectedAssessment(data.assessment);
            setAssessmentQuestions(data.questions || []);

            const initialMarks = {};

            (data.questions || []).forEach((question) => {
                initialMarks[question.question_id] = question.marks;
            });

            setMarkInputs(initialMarks);
        } catch (err) {
            setError(err.message);
        } finally {
            setDetailsLoading(false);
        }
    };

    const closeDetails = () => {
        setShowDetails(false);
        setSelectedAssessment(null);
        setAssessmentQuestions([]);
        setEditMode(false);
        setAvailableQuestions([]);
        setQuestionsToAdd({});
        setError("");
        setMessage("");
    };

    // --------------------------------------------------
    // START EDITING DRAFT
    // --------------------------------------------------

    const startEditing = () => {
        if (!selectedAssessment || selectedAssessment.status !== "draft") {
            return;
        }

        setEditTitle(selectedAssessment.title || "");
        setEditDescription(selectedAssessment.description || "");
        setEditDuration(selectedAssessment.duration_minutes || 30);

        setEditStartTime(
            formatDateTimeLocal(selectedAssessment.start_time)
        );

        setEditEndTime(
            formatDateTimeLocal(selectedAssessment.end_time)
        );

        setEditMode(true);
        setError("");
        setMessage("");
    };

    // --------------------------------------------------
    // SAVE EDITED ASSESSMENT
    // --------------------------------------------------

    const saveAssessmentDetails = async (event) => {
        event.preventDefault();

        if (!editTitle.trim()) {
            setError("Assessment title is required.");
            return;
        }

        if (Number(editDuration) <= 0) {
            setError("Duration must be greater than zero.");
            return;
        }

        if (
            editStartTime &&
            editEndTime &&
            new Date(editEndTime) <= new Date(editStartTime)
        ) {
            setError("End time must be later than start time.");
            return;
        }

        setSaving(true);
        setError("");

        try {
            const payload = {
                title: editTitle.trim(),
                description: editDescription.trim(),
                duration_minutes: Number(editDuration),
                start_time: editStartTime
                    ? new Date(editStartTime).toISOString()
                    : null,
                end_time: editEndTime
                    ? new Date(editEndTime).toISOString()
                    : null
            };

            const data = await apiRequest(
                `/api/instructor/assessments/${selectedAssessment.id}`,
                {
                    method: "PUT",
                    body: JSON.stringify(payload)
                }
            );

            setSelectedAssessment(data.assessment);
            setEditMode(false);
            setMessage("Assessment details updated successfully.");

            await loadInitialData();
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    // --------------------------------------------------
    // LOAD QUESTIONS FOR ADDING TO A DRAFT
    // --------------------------------------------------

    const loadAvailableQuestionsForEdit = async () => {
        if (!selectedAssessment) return;

        setQuestionsLoading(true);
        setError("");

        try {
            const data = await apiRequest(
                `/api/instructor/assessments/available-questions?course_id=${selectedAssessment.course_id}`
            );

            const existingIds = assessmentQuestions.map(
                (question) => Number(question.question_id)
            );

            const filteredQuestions = (data.questions || []).filter(
                (question) => !existingIds.includes(Number(question.id))
            );

            setAvailableQuestions(filteredQuestions);
            setQuestionsToAdd({});
        } catch (err) {
            setError(err.message);
        } finally {
            setQuestionsLoading(false);
        }
    };

    // --------------------------------------------------
    // SELECT QUESTIONS TO ADD
    // --------------------------------------------------

    const toggleQuestionToAdd = (questionId) => {
        setQuestionsToAdd((previous) => {
            const updated = { ...previous };

            if (updated[questionId]) {
                delete updated[questionId];
            } else {
                updated[questionId] = 1;
            }

            return updated;
        });
    };

    const updateNewQuestionMarks = (questionId, marks) => {
        setQuestionsToAdd((previous) => ({
            ...previous,
            [questionId]: Math.max(1, Number(marks) || 1)
        }));
    };

    // --------------------------------------------------
    // REFRESH SELECTED ASSESSMENT DETAILS
    // --------------------------------------------------

    const refreshSelectedAssessment = async () => {
        if (!selectedAssessment) return;

        const data = await apiRequest(
            `/api/instructor/assessments/${selectedAssessment.id}`
        );

        setSelectedAssessment(data.assessment);
        setAssessmentQuestions(data.questions || []);

        const updatedMarks = {};

        (data.questions || []).forEach((question) => {
            updatedMarks[question.question_id] = question.marks;
        });

        setMarkInputs(updatedMarks);

        await loadInitialData();
    };

    // --------------------------------------------------
    // ADD QUESTIONS TO EXISTING DRAFT
    // --------------------------------------------------

    const addQuestionsToAssessment = async () => {
        const questionItems = Object.entries(questionsToAdd).map(
            ([questionId, marks]) => ({
                question_id: Number(questionId),
                marks: Number(marks)
            })
        );

        if (questionItems.length === 0) {
            setError("Select at least one question to add.");
            return;
        }

        setAddingQuestions(true);
        setError("");

        try {
            await apiRequest(
                `/api/instructor/assessments/${selectedAssessment.id}/questions`,
                {
                    method: "POST",
                    body: JSON.stringify({
                        questions: questionItems
                    })
                }
            );

            setMessage("Questions added successfully.");
            setAvailableQuestions([]);
            setQuestionsToAdd({});

            await refreshSelectedAssessment();
        } catch (err) {
            setError(err.message);
        } finally {
            setAddingQuestions(false);
        }
    };

    // --------------------------------------------------
    // UPDATE QUESTION MARKS
    // --------------------------------------------------

    const saveQuestionMarks = async (questionId) => {
        const marks = Number(markInputs[questionId]);

        if (!Number.isInteger(marks) || marks <= 0) {
            setError("Marks must be a positive whole number.");
            return;
        }

        setError("");

        try {
            await apiRequest(
                `/api/instructor/assessments/${selectedAssessment.id}/questions/${questionId}`,
                {
                    method: "PUT",
                    body: JSON.stringify({ marks })
                }
            );

            setMessage("Question marks updated successfully.");
            await refreshSelectedAssessment();
        } catch (err) {
            setError(err.message);
        }
    };

    // --------------------------------------------------
    // REMOVE QUESTION FROM DRAFT
    // --------------------------------------------------

    const removeAssessmentQuestion = async (questionId) => {
        if (assessmentQuestions.length <= 1) {
            setError(
                "An assessment must contain at least one question. Add another question before removing this one."
            );
            return;
        }

        if (!window.confirm("Remove this question from the assessment?")) {
            return;
        }

        setError("");

        try {
            await apiRequest(
                `/api/instructor/assessments/${selectedAssessment.id}/questions/${questionId}`,
                {
                    method: "DELETE"
                }
            );

            setMessage("Question removed successfully.");
            await refreshSelectedAssessment();
        } catch (err) {
            setError(err.message);
        }
    };

    // --------------------------------------------------
    // PUBLISH OR CLOSE ASSESSMENT
    // --------------------------------------------------

    const updateAssessmentStatus = async (assessmentId, action) => {
        setError("");
        setMessage("");

        const confirmation =
            action === "publish"
                ? "Are you sure you want to publish this assessment?"
                : "Are you sure you want to close this assessment? Closing it will prevent students from starting new attempts.";

        if (!window.confirm(confirmation)) return;

        try {
            await apiRequest(
                `/api/instructor/assessments/${assessmentId}/${action}`,
                {
                    method: "PATCH"
                }
            );

            setMessage(
                action === "publish"
                    ? "Assessment published successfully."
                    : "Assessment closed successfully. You can now release its results."
            );

            await loadInitialData();

            if (
                selectedAssessment &&
                Number(selectedAssessment.id) === Number(assessmentId)
            ) {
                await openAssessmentDetails(assessmentId);
            }
        } catch (err) {
            setError(err.message);
        }
    };

    // --------------------------------------------------
    // RELEASE ASSESSMENT RESULTS
    // --------------------------------------------------

    const handleReleaseResults = async () => {
        if (!selectedAssessment) return;

        if (selectedAssessment.status !== "closed") {
            setError("Close the assessment before releasing its results.");
            return;
        }

        if (
            selectedAssessment.results_released === true ||
            selectedAssessment.results_released === "true"
        ) {
            setMessage("Results have already been released.");
            return;
        }

        const confirmed = window.confirm(
            `Release results for "${selectedAssessment.title}"? Students will be able to view their marks and answer explanations.`
        );

        if (!confirmed) return;

        setReleasingResults(true);
        setError("");
        setMessage("");

        try {
            const data = await apiRequest(
                `/api/instructor/assessments/${selectedAssessment.id}/release-results`,
                {
                    method: "PATCH"
                }
            );

            setSelectedAssessment((previous) => ({
                ...previous,
                results_released: true
            }));

            setMessage(
                `${data.message || "Assessment results released successfully."} ${Number(data.released_results_count) || 0} result(s) released.`
            );

            await loadInitialData();

            // Reload assessment details from backend.
            const refreshed = await apiRequest(
                `/api/instructor/assessments/${selectedAssessment.id}`
            );

            setSelectedAssessment({
                ...refreshed.assessment,
                results_released: true
            });

            setAssessmentQuestions(refreshed.questions || []);
        } catch (err) {
            setError(err.message);
        } finally {
            setReleasingResults(false);
        }
    };

    // --------------------------------------------------
    // CHECK WHETHER RESULTS ARE RELEASED
    // --------------------------------------------------

    const areResultsReleased = (assessment) => {
        return (
            assessment?.results_released === true ||
            assessment?.results_released === "true" ||
            assessment?.results_released === 1
        );
    };

    // --------------------------------------------------
    // STATUS CLASS
    // --------------------------------------------------

    const getStatusClass = (status) => {
        return `assessment-status assessment-status-${status}`;
    };

    // --------------------------------------------------
    // LOADING SCREEN
    // --------------------------------------------------

    if (loading) {
        return (
            <div className="assessment-loading">
                Loading assessment data...
            </div>
        );
    }

    // --------------------------------------------------
    // MAIN UI
    // --------------------------------------------------

    return (
        <div className="instructor-assessments">

            {/* PAGE HEADER */}

            <div className="assessment-page-header">
                <div>
                    <h2>Assessment Management</h2>
                    <p>Create assessments and manage student evaluations.</p>
                </div>

                <button
                    className="assessment-primary-btn"
                    onClick={() => {
                        setShowCreateForm(!showCreateForm);
                        setError("");
                        setMessage("");
                    }}
                >
                    {showCreateForm ? "Cancel" : "+ Create Assessment"}
                </button>
            </div>

            {/* MESSAGES */}

            {message && (
                <div className="assessment-message">
                    {message}
                </div>
            )}

            {error && !showDetails && (
                <div className="assessment-error">
                    {error}
                </div>
            )}

            {/* SUMMARY CARDS */}

            <div className="assessment-summary">

                <div className="assessment-summary-card">
                    <span>Total Assessments</span>
                    <h3>{assessments.length}</h3>
                </div>

                <div className="assessment-summary-card">
                    <span>Draft Assessments</span>
                    <h3>
                        {assessments.filter(
                            (item) => item.status === "draft"
                        ).length}
                    </h3>
                </div>

                <div className="assessment-summary-card">
                    <span>Published</span>
                    <h3>
                        {assessments.filter(
                            (item) => item.status === "published"
                        ).length}
                    </h3>
                </div>

                <div className="assessment-summary-card">
                    <span>Closed</span>
                    <h3>
                        {assessments.filter(
                            (item) => item.status === "closed"
                        ).length}
                    </h3>
                </div>

            </div>

            {/* CREATE ASSESSMENT FORM */}

            {showCreateForm && (
                <form
                    className="assessment-create-form"
                    onSubmit={handleCreateAssessment}
                >
                    <div className="assessment-form-heading">
                        <div>
                            <h3>Create New Assessment</h3>
                            <p>
                                Configure the assessment and choose questions
                                from your approved question bank.
                            </p>
                        </div>
                    </div>

                    <div className="assessment-form-grid">

                        <div className="assessment-field">
                            <label>Assessment Title *</label>
                            <input
                                type="text"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Example: SQL Joins Assessment"
                                maxLength="200"
                                required
                            />
                        </div>

                        <div className="assessment-field">
                            <label>Select Course *</label>
                            <select
                                value={selectedCourse}
                                onChange={handleCourseChange}
                                required
                            >
                                <option value="">Choose a course</option>

                                {courses.map((course) => (
                                    <option key={course.id} value={course.id}>
                                        {course.title}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="assessment-field assessment-full-width">
                            <label>Description</label>
                            <textarea
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="Enter assessment instructions or description..."
                                rows="3"
                            />
                        </div>

                        <div className="assessment-field">
                            <label>Duration (minutes) *</label>
                            <input
                                type="number"
                                min="1"
                                value={duration}
                                onChange={(e) => setDuration(e.target.value)}
                                required
                            />
                        </div>

                        <div className="assessment-field">
                            <label>Start Time (optional)</label>
                            <input
                                type="datetime-local"
                                value={startTime}
                                onChange={(e) => setStartTime(e.target.value)}
                            />
                        </div>

                        <div className="assessment-field">
                            <label>End Time (optional)</label>
                            <input
                                type="datetime-local"
                                value={endTime}
                                onChange={(e) => setEndTime(e.target.value)}
                            />
                        </div>

                    </div>

                    {/* QUESTION SELECTION */}

                    <div className="assessment-question-section">

                        <div className="assessment-question-heading">
                            <div>
                                <h3>Select Questions</h3>
                                <p>
                                    Only approved questions for the selected
                                    course are displayed.
                                </p>
                            </div>

                            <div className="assessment-question-count">
                                {selectedQuestionCount} selected
                            </div>
                        </div>

                        {!selectedCourse && (
                            <div className="assessment-empty">
                                Select a course to view available questions.
                            </div>
                        )}

                        {questionsLoading && (
                            <div className="assessment-empty">
                                Loading available questions...
                            </div>
                        )}

                        {selectedCourse &&
                            !questionsLoading &&
                            questions.length === 0 && (
                                <div className="assessment-empty">
                                    No approved questions are available for
                                    this course yet. Generate questions first
                                    using the AI Question Generator.
                                </div>
                            )}

                        {!questionsLoading && questions.map((question) => {
                            const isSelected = Boolean(
                                selectedQuestions[question.id]
                            );

                            return (
                                <div
                                    className={`assessment-question-card ${
                                        isSelected ? "selected" : ""
                                    }`}
                                    key={question.id}
                                >
                                    <div className="assessment-question-top">

                                        <label className="assessment-question-select">
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() =>
                                                    toggleQuestion(question.id)
                                                }
                                            />

                                            <span>{question.question_text}</span>
                                        </label>

                                        <span className="assessment-difficulty">
                                            {question.difficulty || "General"}
                                        </span>

                                    </div>

                                    {question.topic_name && (
                                        <p className="assessment-topic">
                                            Topic: {question.topic_name}
                                        </p>
                                    )}

                                    <div className="assessment-question-meta">
                                        <span>
                                            {question.question_type || "Question"}
                                        </span>

                                        {isSelected && (
                                            <label className="assessment-marks">
                                                Marks:
                                                <input
                                                    type="number"
                                                    min="1"
                                                    value={selectedQuestions[question.id]}
                                                    onChange={(e) =>
                                                        updateQuestionMarks(
                                                            question.id,
                                                            e.target.value
                                                        )
                                                    }
                                                />
                                            </label>
                                        )}
                                    </div>

                                    {getQuestionType(question.question_type) === "mcq" && (
                                        <div className="assessment-options">
                                            {["a", "b", "c", "d"].map((option) => {
                                                const optionText =
                                                    question[`option_${option}`];

                                                return optionText ? (
                                                    <span key={option}>
                                                        {option.toUpperCase()}. {optionText}
                                                    </span>
                                                ) : null;
                                            })}
                                        </div>
                                    )}

                                </div>
                            );
                        })}

                    </div>

                    {/* TOTAL MARKS */}

                    <div className="assessment-total-section">
                        <div>
                            <span>Selected Questions</span>
                            <strong>{selectedQuestionCount}</strong>
                        </div>

                        <div>
                            <span>Total Marks</span>
                            <strong>{totalMarks}</strong>
                        </div>
                    </div>

                    <div className="assessment-form-actions">
                        <button
                            type="button"
                            className="assessment-cancel-btn"
                            onClick={resetForm}
                        >
                            Cancel
                        </button>

                        <button
                            type="submit"
                            className="assessment-primary-btn"
                            disabled={saving || selectedQuestionCount === 0}
                        >
                            {saving ? "Saving..." : "Save as Draft"}
                        </button>
                    </div>

                </form>
            )}

            {/* ASSESSMENT LIST */}

            <div className="assessment-list-section">

                <div className="assessment-list-heading">
                    <div>
                        <h3>My Assessments</h3>
                        <p>View and manage the assessments you created.</p>
                    </div>

                    <button
                        className="assessment-refresh-btn"
                        onClick={loadInitialData}
                    >
                        ↻ Refresh
                    </button>
                </div>

                {assessments.length === 0 ? (
                    <div className="assessment-empty">
                        <h3>No assessments created yet</h3>
                        <p>
                            Create your first assessment using your
                            course question bank.
                        </p>
                    </div>
                ) : (
                    <div className="assessment-table-wrapper">
                        <table className="assessment-table">
                            <thead>
                                <tr>
                                    <th>Assessment</th>
                                    <th>Course</th>
                                    <th>Questions</th>
                                    <th>Total Marks</th>
                                    <th>Duration</th>
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>

                            <tbody>
                                {assessments.map((assessment) => (
                                    <tr key={assessment.id}>
                                        <td>
                                            <strong>{assessment.title}</strong>
                                        </td>

                                        <td>
                                            {assessment.course_title || "-"}
                                        </td>

                                        <td>
                                            {assessment.question_count ?? 0}
                                        </td>

                                        <td>{assessment.total_marks}</td>

                                        <td>
                                            {assessment.duration_minutes} min
                                        </td>

                                        <td>
                                            <span className={getStatusClass(
                                                assessment.status
                                            )}>
                                                {assessment.status}
                                            </span>
                                        </td>

                                        <td>
                                            <div className="assessment-actions">

                                                <button
                                                    className="assessment-view-btn"
                                                    onClick={() =>
                                                        openAssessmentDetails(
                                                            assessment.id
                                                        )
                                                    }
                                                >
                                                    View
                                                </button>

                                                {assessment.status === "draft" && (
                                                    <button
                                                        className="assessment-publish-btn"
                                                        onClick={() =>
                                                            updateAssessmentStatus(
                                                                assessment.id,
                                                                "publish"
                                                            )
                                                        }
                                                    >
                                                        Publish
                                                    </button>
                                                )}

                                                {assessment.status === "published" && (
                                                    <button
                                                        className="assessment-close-btn"
                                                        onClick={() =>
                                                            updateAssessmentStatus(
                                                                assessment.id,
                                                                "close"
                                                            )
                                                        }
                                                    >
                                                        Close
                                                    </button>
                                                )}

                                                {assessment.status === "closed" && (
                                                    <span className="assessment-no-action">
                                                        Completed
                                                    </span>
                                                )}

                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

            </div>

            {/* ASSESSMENT DETAILS MODAL */}

            {showDetails && (
                <div
                    className="assessment-modal-overlay"
                    onClick={closeDetails}
                >
                    <div
                        className="assessment-details-modal"
                        onClick={(e) => e.stopPropagation()}
                    >

                        <div className="assessment-modal-header">
                            <div>
                                <h2>
                                    {selectedAssessment?.title || "Assessment Details"}
                                </h2>
                                <p>View and manage assessment information.</p>
                            </div>

                            <button
                                className="assessment-modal-close"
                                onClick={closeDetails}
                            >
                                ×
                            </button>
                        </div>

                        {error && (
                            <div className="assessment-error">
                                {error}
                            </div>
                        )}

                        {message && (
                            <div className="assessment-message">
                                {message}
                            </div>
                        )}

                        {detailsLoading ? (
                            <div className="assessment-empty">
                                Loading assessment details...
                            </div>
                        ) : selectedAssessment && (
                            <div className="assessment-details-content">

                                {/* ASSESSMENT INFORMATION */}

                                <div className="assessment-detail-summary">

                                    <div>
                                        <span>Course</span>
                                        <strong>
                                            {assessments.find(
                                                (item) =>
                                                    Number(item.id) ===
                                                    Number(selectedAssessment.id)
                                            )?.course_title || "-"}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>Status</span>
                                        <strong className={getStatusClass(
                                            selectedAssessment.status
                                        )}>
                                            {selectedAssessment.status}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>Duration</span>
                                        <strong>
                                            {selectedAssessment.duration_minutes} minutes
                                        </strong>
                                    </div>

                                    <div>
                                        <span>Total Marks</span>
                                        <strong>
                                            {selectedAssessment.total_marks}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>Total Questions</span>
                                        <strong>
                                            {assessmentQuestions.length}
                                        </strong>
                                    </div>

                                </div>

                                {/* RELEASE RESULTS */}

                                {selectedAssessment.status === "closed" && (
                                    <div className="assessment-release-results-section">
                                        <h3>Assessment Results</h3>

                                        {areResultsReleased(selectedAssessment) ? (
                                            <div className="assessment-message">
                                                Results have already been released.
                                                Students can now view their marks and answer explanations.
                                            </div>
                                        ) : (
                                            <>
                                                <p>
                                                    This assessment is closed.
                                                    You can now release the submitted students' results.
                                                </p>

                                                <button
                                                    type="button"
                                                    className="assessment-primary-btn"
                                                    onClick={handleReleaseResults}
                                                    disabled={releasingResults}
                                                >
                                                    {releasingResults
                                                        ? "Releasing Results..."
                                                        : "Release Results"}
                                                </button>
                                            </>
                                        )}
                                    </div>
                                )}

                                {selectedAssessment.status === "published" && (
                                    <div className="assessment-release-results-section">
                                        <h3>Assessment Results</h3>
                                        <p>
                                            Close this assessment before releasing results.
                                            This prevents students from starting new attempts
                                            while answers and marks are being published.
                                        </p>
                                    </div>
                                )}

                                {/* EDIT BUTTON */}

                                {selectedAssessment.status === "draft" && !editMode && (
                                    <div className="assessment-detail-actions">
                                        <button
                                            className="assessment-primary-btn"
                                            onClick={startEditing}
                                        >
                                            Edit Assessment Details
                                        </button>
                                    </div>
                                )}

                                {/* EDIT FORM */}

                                {editMode && (
                                    <form
                                        className="assessment-edit-form"
                                        onSubmit={saveAssessmentDetails}
                                    >
                                        <h3>Edit Assessment</h3>

                                        <div className="assessment-field">
                                            <label>Assessment Title *</label>
                                            <input
                                                type="text"
                                                maxLength="200"
                                                value={editTitle}
                                                onChange={(e) =>
                                                    setEditTitle(e.target.value)
                                                }
                                                required
                                            />
                                        </div>

                                        <div className="assessment-field">
                                            <label>Description</label>
                                            <textarea
                                                rows="3"
                                                value={editDescription}
                                                onChange={(e) =>
                                                    setEditDescription(e.target.value)
                                                }
                                            />
                                        </div>

                                        <div className="assessment-field">
                                            <label>Duration (minutes) *</label>
                                            <input
                                                type="number"
                                                min="1"
                                                value={editDuration}
                                                onChange={(e) =>
                                                    setEditDuration(e.target.value)
                                                }
                                                required
                                            />
                                        </div>

                                        <div className="assessment-field">
                                            <label>Start Time</label>
                                            <input
                                                type="datetime-local"
                                                value={editStartTime}
                                                onChange={(e) =>
                                                    setEditStartTime(e.target.value)
                                                }
                                            />
                                        </div>

                                        <div className="assessment-field">
                                            <label>End Time</label>
                                            <input
                                                type="datetime-local"
                                                value={editEndTime}
                                                onChange={(e) =>
                                                    setEditEndTime(e.target.value)
                                                }
                                            />
                                        </div>

                                        <div className="assessment-form-actions">
                                            <button
                                                type="button"
                                                className="assessment-cancel-btn"
                                                onClick={() => setEditMode(false)}
                                            >
                                                Cancel
                                            </button>

                                            <button
                                                type="submit"
                                                className="assessment-primary-btn"
                                                disabled={saving}
                                            >
                                                {saving ? "Saving..." : "Save Changes"}
                                            </button>
                                        </div>
                                    </form>
                                )}

                                {/* SCHEDULE INFORMATION */}

                                {!editMode && (
                                    <div className="assessment-schedule">
                                        <h3>Assessment Schedule</h3>

                                        <p>
                                            <strong>Start:</strong>{" "}
                                            {selectedAssessment.start_time
                                                ? new Date(
                                                    selectedAssessment.start_time
                                                ).toLocaleString()
                                                : "Not scheduled"}
                                        </p>

                                        <p>
                                            <strong>End:</strong>{" "}
                                            {selectedAssessment.end_time
                                                ? new Date(
                                                    selectedAssessment.end_time
                                                ).toLocaleString()
                                                : "Not scheduled"}
                                        </p>

                                        <p>
                                            <strong>Description:</strong>{" "}
                                            {selectedAssessment.description ||
                                                "No description provided."}
                                        </p>
                                    </div>
                                )}

                                {/* QUESTION MANAGEMENT */}

                                <div className="assessment-detail-questions">

                                    <div className="assessment-question-heading">
                                        <div>
                                            <h3>Assessment Questions</h3>
                                            <p>
                                                Review questions and manage their marks.
                                            </p>
                                        </div>

                                        <strong>
                                            {assessmentQuestions.length} Questions
                                        </strong>
                                    </div>

                                    {assessmentQuestions.map((question, index) => {
                                        const questionType = getQuestionType(
                                            question.question_type
                                        );

                                        return (
                                            <div
                                                className="assessment-detail-question-card"
                                                key={question.assessment_question_id}
                                            >
                                                <div className="assessment-detail-question-top">
                                                    <strong>
                                                        Question {index + 1}
                                                    </strong>

                                                    <div className="assessment-question-badges">
                                                        <span className="assessment-question-type">
                                                            {questionType === "mcq"
                                                                ? "Multiple Choice"
                                                                : questionType === "true_false"
                                                                ? "True / False"
                                                                : questionType === "short_answer"
                                                                ? "Short Answer"
                                                                : question.question_type || "Question"}
                                                        </span>

                                                        <span className="assessment-difficulty">
                                                            {question.difficulty || "General"}
                                                        </span>
                                                    </div>
                                                </div>

                                                <p className="assessment-detail-question-text">
                                                    {question.question_text}
                                                </p>

                                                {/* MCQ OPTIONS */}

                                                {questionType === "mcq" && (
                                                    <div className="assessment-options assessment-detail-options">
                                                        {["a", "b", "c", "d"].map((option) => {
                                                            const optionText =
                                                                question[`option_${option}`];

                                                            if (!optionText) return null;

                                                            const isCorrect =
                                                                String(question.correct_option || "")
                                                                    .trim()
                                                                    .toUpperCase() ===
                                                                option.toUpperCase();

                                                            return (
                                                                <div
                                                                    key={option}
                                                                    className={
                                                                        isCorrect
                                                                            ? "assessment-correct-option"
                                                                            : ""
                                                                    }
                                                                >
                                                                    <strong>
                                                                        {option.toUpperCase()}.
                                                                    </strong>{" "}
                                                                    {optionText}

                                                                    {isCorrect && (
                                                                        <span className="assessment-correct-label">
                                                                            ✓ Correct Answer
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}

                                                {questionType === "true_false" && (
                                                    <p className="assessment-answer">
                                                        <strong>Correct Answer:</strong>{" "}
                                                        {question.correct_answer ||
                                                            question.correct_option ||
                                                            "-"}
                                                    </p>
                                                )}

                                                {questionType === "short_answer" && (
                                                    <p className="assessment-answer">
                                                        <strong>Expected Answer:</strong>{" "}
                                                        {question.correct_answer || "-"}
                                                    </p>
                                                )}

                                                {question.explanation && (
                                                    <p className="assessment-explanation">
                                                        <strong>Explanation:</strong>{" "}
                                                        {question.explanation}
                                                    </p>
                                                )}

                                                {/* MARKS */}

                                                <div className="assessment-detail-question-actions">

                                                    <label>
                                                        Marks:

                                                        {selectedAssessment.status === "draft" ? (
                                                            <input
                                                                type="number"
                                                                min="1"
                                                                value={
                                                                    markInputs[question.question_id] ??
                                                                    question.marks ??
                                                                    1
                                                                }
                                                                onChange={(e) =>
                                                                    setMarkInputs((previous) => ({
                                                                        ...previous,
                                                                        [question.question_id]:
                                                                            e.target.value
                                                                    }))
                                                                }
                                                            />
                                                        ) : (
                                                            <strong className="assessment-mark-value">
                                                                {Number(question.marks) || 0}
                                                            </strong>
                                                        )}
                                                    </label>

                                                    {selectedAssessment.status === "draft" && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                className="assessment-save-mark-btn"
                                                                onClick={() =>
                                                                    saveQuestionMarks(
                                                                        question.question_id
                                                                    )
                                                                }
                                                            >
                                                                Save Marks
                                                            </button>

                                                            <button
                                                                type="button"
                                                                className="assessment-remove-question-btn"
                                                                onClick={() =>
                                                                    removeAssessmentQuestion(
                                                                        question.question_id
                                                                    )
                                                                }
                                                            >
                                                                Remove
                                                            </button>
                                                        </>
                                                    )}

                                                </div>
                                            </div>
                                        );
                                    })}

                                </div>

                                {/* ADD QUESTIONS TO DRAFT */}

                                {selectedAssessment.status === "draft" && (
                                    <div className="assessment-add-questions-section">

                                        <div className="assessment-question-heading">
                                            <div>
                                                <h3>Add More Questions</h3>
                                                <p>
                                                    Select additional approved questions
                                                    from this course.
                                                </p>
                                            </div>

                                            <button
                                                type="button"
                                                className="assessment-refresh-btn"
                                                onClick={loadAvailableQuestionsForEdit}
                                            >
                                                Load Questions
                                            </button>
                                        </div>

                                        {questionsLoading && (
                                            <div className="assessment-empty">
                                                Loading questions...
                                            </div>
                                        )}

                                        {!questionsLoading &&
                                            availableQuestions.length === 0 && (
                                                <div className="assessment-empty">
                                                    Click Load Questions to view
                                                    additional approved questions.
                                                </div>
                                            )}

                                        {!questionsLoading &&
                                            availableQuestions.map((question) => {
                                                const isSelected = Boolean(
                                                    questionsToAdd[question.id]
                                                );

                                                const questionType = getQuestionType(
                                                    question.question_type
                                                );

                                                return (
                                                    <div
                                                        className={`assessment-question-card ${
                                                            isSelected ? "selected" : ""
                                                        }`}
                                                        key={question.id}
                                                    >
                                                        <div className="assessment-question-top">
                                                            <label className="assessment-question-select">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={isSelected}
                                                                    onChange={() =>
                                                                        toggleQuestionToAdd(
                                                                            question.id
                                                                        )
                                                                    }
                                                                />

                                                                <span>
                                                                    {question.question_text}
                                                                </span>
                                                            </label>

                                                            <span className="assessment-difficulty">
                                                                {question.difficulty || "General"}
                                                            </span>
                                                        </div>

                                                        {question.topic_name && (
                                                            <p className="assessment-topic">
                                                                Topic: {question.topic_name}
                                                            </p>
                                                        )}

                                                        {questionType === "mcq" && (
                                                            <div className="assessment-options">
                                                                {["a", "b", "c", "d"].map((option) => {
                                                                    const optionText =
                                                                        question[`option_${option}`];

                                                                    return optionText ? (
                                                                        <span key={option}>
                                                                            {option.toUpperCase()}. {optionText}
                                                                        </span>
                                                                    ) : null;
                                                                })}
                                                            </div>
                                                        )}

                                                        {isSelected && (
                                                            <label className="assessment-marks">
                                                                Marks:
                                                                <input
                                                                    type="number"
                                                                    min="1"
                                                                    value={questionsToAdd[question.id]}
                                                                    onChange={(e) =>
                                                                        updateNewQuestionMarks(
                                                                            question.id,
                                                                            e.target.value
                                                                        )
                                                                    }
                                                                />
                                                            </label>
                                                        )}
                                                    </div>
                                                );
                                            })}

                                        {availableQuestions.length > 0 && (
                                            <button
                                                type="button"
                                                className="assessment-primary-btn"
                                                onClick={addQuestionsToAssessment}
                                                disabled={
                                                    addingQuestions ||
                                                    Object.keys(questionsToAdd).length === 0
                                                }
                                            >
                                                {addingQuestions
                                                    ? "Adding Questions..."
                                                    : `Add ${Object.keys(questionsToAdd).length} Selected Questions`}
                                            </button>
                                        )}

                                    </div>
                                )}

                            </div>
                        )}

                    </div>
                </div>
            )}

        </div>
    );
}

export default InstructorAssessments;