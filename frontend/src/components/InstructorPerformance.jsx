import { API_ORIGIN } from "../config";

import { useCallback, useEffect, useState } from "react";
import "./InstructorPerformance.css";

const API_BASE_URL = API_ORIGIN;

function InstructorPerformance() {
    const [overview, setOverview] = useState({});
    const [courses, setCourses] = useState([]);
    const [students, setStudents] = useState([]);

    const [selectedStudent, setSelectedStudent] = useState(null);
    const [studentReport, setStudentReport] = useState(null);

    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [reportLoading, setReportLoading] = useState(false);
    const [error, setError] = useState("");

    const getHeaders = () => ({
        Authorization: `Bearer ${localStorage.getItem("token")}`,
        "Content-Type": "application/json"
    });

    const fetchOverview = useCallback(async () => {
        const response = await fetch(
            `${API_BASE_URL}/api/instructor/performance/overview`,
            { headers: getHeaders() }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || "Unable to load performance overview.");
        }

        setOverview(data.stats || {});
    }, []);

    const fetchCourses = useCallback(async () => {
        const response = await fetch(
            `${API_BASE_URL}/api/instructor/performance/courses`,
            { headers: getHeaders() }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || "Unable to load course performance.");
        }

        setCourses(data.courses || []);
    }, []);

    const fetchStudents = useCallback(async (searchValue = "") => {
        const params = new URLSearchParams();

        if (searchValue.trim()) {
            params.set("search", searchValue.trim());
        }

        const response = await fetch(
            `${API_BASE_URL}/api/instructor/performance/students?${params.toString()}`,
            { headers: getHeaders() }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || "Unable to load student performance.");
        }

        setStudents(data.students || []);
    }, []);

    const loadDashboard = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            await Promise.all([
                fetchOverview(),
                fetchCourses(),
                fetchStudents(search)
            ]);
        } catch (err) {
            setError(err.message || "Something went wrong while loading performance data.");
        } finally {
            setLoading(false);
        }
    }, [fetchOverview, fetchCourses, fetchStudents, search]);

    useEffect(() => {
        loadDashboard();
    }, [loadDashboard]);

    useEffect(() => {
        if (selectedStudent) return;

        const timer = setTimeout(() => {
            fetchStudents(search).catch((err) => {
                setError(err.message || "Unable to search students.");
            });
        }, 300);

        return () => clearTimeout(timer);
    }, [search, selectedStudent, fetchStudents]);

    const openStudentReport = async (student) => {
        setSelectedStudent(student);
        setStudentReport(null);
        setReportLoading(true);
        setError("");

        try {
            const response = await fetch(
                `${API_BASE_URL}/api/instructor/performance/students/${student.student_id}`,
                { headers: getHeaders() }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to load student report.");
            }

            setStudentReport(data);
        } catch (err) {
            setError(err.message || "Unable to load individual student report.");
        } finally {
            setReportLoading(false);
        }
    };

    const backToDashboard = () => {
        setSelectedStudent(null);
        setStudentReport(null);
        setError("");
    };

    const formatNumber = (value, decimals = 1) => {
        const number = Number(value);

        return Number.isFinite(number)
            ? number.toFixed(decimals)
            : "0.0";
    };

    const formatDate = (value) => {
        if (!value) return "—";

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) return "—";

        return date.toLocaleString();
    };

    const getStatusClass = (status) => {
        const value = String(status || "unknown").toLowerCase();

        if (["active", "submitted", "evaluated", "published", "completed"].includes(value)) {
            return "success";
        }

        if (["draft", "in_progress", "pending"].includes(value)) {
            return "warning";
        }

        if (["closed", "failed", "inactive"].includes(value)) {
            return "danger";
        }

        return "neutral";
    };

    const getOptionText = (answer, option) => {
        if (!option) return "Not answered";

        const key = `option_${String(option).toLowerCase()}`;
        return answer[key]
            ? `${option}. ${answer[key]}`
            : option;
    };

    const renderOverview = () => {
        const stats = overview || {};

        const cards = [
            {
                label: "Total Students",
                value: stats.total_students ?? 0,
                icon: "👨‍🎓"
            },
            {
                label: "Assigned Courses",
                value: stats.total_courses ?? 0,
                icon: "📚"
            },
            {
                label: "Assessments",
                value: stats.total_assessments ?? 0,
                icon: "📝"
            },
            {
                label: "Evaluated Attempts",
                value: stats.evaluated_attempts ?? 0,
                icon: "✅"
            },
            {
                label: "Average Score",
                value: `${formatNumber(stats.average_score)}%`,
                icon: "📊"
            },
            {
                label: "Low Performance",
                value: stats.low_performance_attempts ?? 0,
                icon: "⚠️"
            }
        ];

        return (
            <div className="instructor-performance-overview">
                {cards.map((card) => (
                    <div className="instructor-performance-stat-card" key={card.label}>
                        <div className="instructor-performance-stat-icon">
                            {card.icon}
                        </div>

                        <div>
                            <p>{card.label}</p>
                            <h3>{card.value}</h3>
                        </div>
                    </div>
                ))}
            </div>
        );
    };

    const renderCoursePerformance = () => (
        <section className="instructor-performance-section">
            <div className="instructor-performance-section-header">
                <div>
                    <h2>Course Performance</h2>
                    <p>Review performance across your assigned courses.</p>
                </div>
            </div>

            {courses.length === 0 ? (
                <div className="instructor-performance-empty">
                    No course performance data available.
                </div>
            ) : (
                <div className="instructor-performance-table-wrapper">
                    <table className="instructor-performance-table">
                        <thead>
                            <tr>
                                <th>Course</th>
                                <th>Students</th>
                                <th>Topics</th>
                                <th>Assessments</th>
                                <th>Completed Attempts</th>
                                <th>Average Score</th>
                                <th>Low Performance</th>
                            </tr>
                        </thead>

                        <tbody>
                            {courses.map((course) => (
                                <tr key={course.course_id}>
                                    <td>
                                        <strong>{course.course_title || "Untitled Course"}</strong>
                                    </td>
                                    <td>{course.enrolled_students ?? 0}</td>
                                    <td>{course.total_topics ?? 0}</td>
                                    <td>{course.total_assessments ?? 0}</td>
                                    <td>{course.completed_attempts ?? 0}</td>
                                    <td>
                                        <span className="instructor-performance-score">
                                            {formatNumber(course.average_score)}%
                                        </span>
                                    </td>
                                    <td>{course.low_performance_attempts ?? 0}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );

    const renderStudentList = () => (
        <section className="instructor-performance-section">
            <div className="instructor-performance-section-header">
                <div>
                    <h2>Student Performance</h2>
                    <p>Search students and open their individual performance reports.</p>
                </div>

                <span className="instructor-performance-count">
                    {students.length} Students
                </span>
            </div>

            <div className="instructor-performance-search">
                <span>🔍</span>
                <input
                    type="text"
                    placeholder="Search by student name, email, roll number or course..."
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                />
            </div>

            {students.length === 0 ? (
                <div className="instructor-performance-empty">
                    No students found.
                </div>
            ) : (
                <div className="instructor-performance-table-wrapper">
                    <table className="instructor-performance-table">
                        <thead>
                            <tr>
                                <th>Student</th>
                                <th>Roll Number</th>
                                <th>Enrolled Courses</th>
                                <th>Evaluated Attempts</th>
                                <th>Average Score</th>
                                <th>Low Performance</th>
                                <th>Last Result</th>
                                <th>Action</th>
                            </tr>
                        </thead>

                        <tbody>
                            {students.map((student) => (
                                <tr key={student.student_id}>
                                    <td>
                                        <div className="instructor-performance-student-name">
                                            <strong>{student.student_name}</strong>
                                            <small>{student.student_email}</small>
                                        </div>
                                    </td>
                                    <td>{student.roll_number || "—"}</td>
                                    <td>{student.enrolled_courses ?? 0}</td>
                                    <td>{student.evaluated_attempts ?? 0}</td>
                                    <td>
                                        <span className="instructor-performance-score">
                                            {formatNumber(student.average_score)}%
                                        </span>
                                    </td>
                                    <td>{student.low_performance_attempts ?? 0}</td>
                                    <td>{formatDate(student.last_result_date)}</td>
                                    <td>
                                        <button
                                            className="instructor-performance-view-btn"
                                            onClick={() => openStudentReport(student)}
                                        >
                                            View Report
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );

    const renderStudentReport = () => {
        if (reportLoading) {
            return (
                <div className="instructor-performance-loading">
                    Loading individual student report...
                </div>
            );
        }

        if (!studentReport) {
            return (
                <div className="instructor-performance-empty">
                    {error || "Student report could not be loaded."}
                </div>
            );
        }

        const {
            student,
            summary = {},
            enrollments = [],
            assessment_performance = [],
            topic_performance = [],
            answers = [],
            recent_activities = []
        } = studentReport;

        return (
            <div className="instructor-performance-report">
                <div className="instructor-performance-report-header">
                    <div>
                        <h2>{student?.student_name || selectedStudent?.student_name}</h2>
                        <p>
                            {student?.student_email || selectedStudent?.student_email}
                            {" • "}
                            Roll Number: {student?.roll_number || "—"}
                        </p>
                    </div>

                    <button
                        className="instructor-performance-back-btn"
                        onClick={backToDashboard}
                    >
                        ← Back to Performance
                    </button>
                </div>

                <div className="instructor-performance-overview">
                    {[
                        ["Total Attempts", summary.total_attempts ?? 0],
                        ["Evaluated Attempts", summary.evaluated_attempts ?? 0],
                        ["Obtained Marks", formatNumber(summary.obtained_marks)],
                        ["Total Marks", formatNumber(summary.total_marks)],
                        ["Average Score", `${formatNumber(summary.average_score)}%`],
                        ["Low Performance", summary.low_performance_attempts ?? 0]
                    ].map(([label, value]) => (
                        <div className="instructor-performance-stat-card" key={label}>
                            <div>
                                <p>{label}</p>
                                <h3>{value}</h3>
                            </div>
                        </div>
                    ))}
                </div>

                <section className="instructor-performance-section">
                    <h2>Course Enrollments</h2>

                    {enrollments.length === 0 ? (
                        <div className="instructor-performance-empty">
                            No course enrollments found.
                        </div>
                    ) : (
                        <div className="instructor-performance-table-wrapper">
                            <table className="instructor-performance-table">
                                <thead>
                                    <tr>
                                        <th>Course</th>
                                        <th>Enrollment Date</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {enrollments.map((item) => (
                                        <tr key={item.enrollment_id}>
                                            <td>{item.course_title}</td>
                                            <td>{formatDate(item.enrolled_at)}</td>
                                            <td>
                                                <span className={`instructor-performance-status ${getStatusClass(item.enrollment_status)}`}>
                                                    {item.enrollment_status || "Unknown"}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>

                <section className="instructor-performance-section">
                    <h2>Assessment Performance</h2>

                    {assessment_performance.length === 0 ? (
                        <div className="instructor-performance-empty">
                            This student has not completed any assessments yet.
                        </div>
                    ) : (
                        <div className="instructor-performance-table-wrapper">
                            <table className="instructor-performance-table">
                                <thead>
                                    <tr>
                                        <th>Assessment</th>
                                        <th>Course</th>
                                        <th>Submitted</th>
                                        <th>Marks</th>
                                        <th>Percentage</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {assessment_performance.map((item) => (
                                        <tr key={item.attempt_id}>
                                            <td>{item.assessment_title}</td>
                                            <td>{item.course_title}</td>
                                            <td>{formatDate(item.submitted_at)}</td>
                                            <td>
                                                {item.obtained_marks ?? "—"} / {item.total_marks ?? "—"}
                                            </td>
                                            <td>
                                                {item.percentage == null
                                                    ? "—"
                                                    : `${formatNumber(item.percentage)}%`}
                                            </td>
                                            <td>
                                                <span className={`instructor-performance-status ${getStatusClass(item.result_status || item.attempt_status)}`}>
                                                    {item.result_status || item.attempt_status || "Pending"}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>

                <section className="instructor-performance-section">
                    <h2>Topic-wise Performance</h2>

                    {topic_performance.length === 0 ? (
                        <div className="instructor-performance-empty">
                            No topic performance data available yet.
                        </div>
                    ) : (
                        <div className="instructor-performance-table-wrapper">
                            <table className="instructor-performance-table">
                                <thead>
                                    <tr>
                                        <th>Course</th>
                                        <th>Topic</th>
                                        <th>Total Questions</th>
                                        <th>Correct Answers</th>
                                        <th>Score</th>
                                        <th>Last Updated</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {topic_performance.map((item) => (
                                        <tr key={item.performance_id}>
                                            <td>{item.course_title}</td>
                                            <td>{item.topic_name || "Unspecified Topic"}</td>
                                            <td>{item.total_questions ?? 0}</td>
                                            <td>{item.correct_answers ?? 0}</td>
                                            <td>{formatNumber(item.score_percentage)}%</td>
                                            <td>{formatDate(item.last_updated)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>

                <section className="instructor-performance-section">
                    <h2>Assessment Answer Review</h2>
                    <p className="instructor-performance-section-description">
                        Review the student's submitted answers, correctness and explanations.
                    </p>

                    {answers.length === 0 ? (
                        <div className="instructor-performance-empty">
                            No submitted answers available.
                        </div>
                    ) : (
                        <div className="instructor-performance-answer-list">
                            {answers.map((answer, index) => (
                                <div
                                    className="instructor-performance-answer-card"
                                    key={`${answer.attempt_id}-${answer.question_id}-${index}`}
                                >
                                    <div className="instructor-performance-answer-heading">
                                        <strong>Question {index + 1}</strong>
                                        <span className={answer.is_correct ? "correct" : "incorrect"}>
                                            {answer.is_correct === null
                                                ? "Not evaluated"
                                                : answer.is_correct
                                                    ? "Correct"
                                                    : "Incorrect"}
                                        </span>
                                    </div>

                                    <p>{answer.question_text}</p>

                                    {String(answer.question_type || "").toLowerCase() === "mcq" && (
                                        <div className="instructor-performance-answer-options">
                                            {["a", "b", "c", "d"].map((option) => {
                                                const optionLabel = option.toUpperCase();
                                                const isSelected =
                                                    String(answer.selected_option || "").toUpperCase() === optionLabel;
                                                const isCorrect =
                                                    String(answer.correct_option || "").toUpperCase() === optionLabel;

                                                return (
                                                    <div
                                                        key={option}
                                                        className={[
                                                            "instructor-performance-answer-option",
                                                            isSelected ? "selected" : "",
                                                            isCorrect ? "correct-option" : ""
                                                        ].filter(Boolean).join(" ")}
                                                    >
                                                        {optionLabel}. {answer[`option_${option}`] || "—"}
                                                        {isSelected && " (Selected)"}
                                                        {isCorrect && " (Correct answer)"}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {String(answer.question_type || "").toLowerCase() !== "mcq" && (
                                        <div className="instructor-performance-answer-text">
                                            <p>
                                                <strong>Student Answer:</strong>{" "}
                                                {answer.selected_option || "—"}
                                            </p>
                                            <p>
                                                <strong>Correct Answer:</strong>{" "}
                                                {answer.correct_answer || answer.correct_option || "—"}
                                            </p>
                                        </div>
                                    )}

                                    {answer.explanation && (
                                        <div className="instructor-performance-explanation">
                                            <strong>Explanation:</strong> {answer.explanation}
                                        </div>
                                    )}

                                    <div className="instructor-performance-answer-footer">
                                        <span>Assessment: {answer.assessment_title || "—"}</span>
                                        <span>Marks Awarded: {answer.marks_awarded ?? "—"}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                <section className="instructor-performance-section">
                    <h2>Recent Student Activities</h2>

                    {recent_activities.length === 0 ? (
                        <div className="instructor-performance-empty">
                            No recent activities recorded.
                        </div>
                    ) : (
                        <div className="instructor-performance-activity-list">
                            {recent_activities.map((activity) => (
                                <div
                                    className="instructor-performance-activity"
                                    key={activity.id}
                                >
                                    <div>
                                        <strong>
                                            {activity.activity_type || "Activity"}
                                        </strong>
                                        <p>{activity.activity_details || "No additional details."}</p>
                                        <small>{activity.course_title || "Course"}</small>
                                    </div>

                                    <span>{formatDate(activity.created_at)}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            </div>
        );
    };

    if (loading) {
        return (
            <div className="instructor-performance-loading">
                Loading instructor performance...
            </div>
        );
    }

    return (
        <div className="instructor-performance-container">
            {!selectedStudent ? (
                <>
                    <div className="instructor-performance-page-header">
                        <div>
                            <h1>Student Performance Overview</h1>
                            <p>
                                Monitor student progress and academic performance
                                across your assigned courses.
                            </p>
                        </div>

                    </div>

                    {error && (
                        <div className="instructor-performance-error">
                            {error}
                        </div>
                    )}

                    {renderOverview()}
                    {renderCoursePerformance()}
                    {renderStudentList()}
                </>
            ) : (
                <>
                    {error && (
                        <div className="instructor-performance-error">
                            {error}
                        </div>
                    )}

                    {renderStudentReport()}
                </>
            )}
        </div>
    );
}

export default InstructorPerformance;
