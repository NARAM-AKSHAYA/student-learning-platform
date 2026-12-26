import { API_BASE_URL } from "../config";

import { useCallback, useEffect, useState } from "react";
import "./StudentDashboard.css";
import StudentCourses from "./StudentCourses";
import StudentBrowseCourses from "./StudentBrowseCourses";
import StudentLearningMaterials from "./StudentLearningMaterials";
import StudentAssessmentResults from "./StudentAssessmentResults";
import StudentAssessmentAttempt from "./StudentAssessmentAttempt";
import StudentPerformance from "./StudentPerformance";
import StudentAIAssistant from "./StudentAIAssistant";
import StudentSettings from "./StudentSettings";

const API_URL = API_BASE_URL;

const isSubmittedStatus = (status) =>
    status === "submitted" || status === "auto_submitted";

function StudentDashboard({ user, onLogout }) {
    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [activePage, setActivePage] = useState("Dashboard");

    const [assessments, setAssessments] = useState([]);
    const [assessmentsLoading, setAssessmentsLoading] = useState(false);
    const [assessmentsError, setAssessmentsError] = useState("");

    const [selectedAssessmentId, setSelectedAssessmentId] = useState(null);
    const [attemptAssessmentId, setAttemptAssessmentId] = useState(null);

    // Student appearance theme
    const [theme, setTheme] = useState("light");

    const fetchStudentSettings = useCallback(async () => {
        try {
            const token = localStorage.getItem("token");

            const response = await fetch(`${API_URL}/student/settings`, {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to load student settings.");
            }

            const savedTheme =
                data.appearance_preferences?.theme === "dark"
                    ? "dark"
                    : "light";

            setTheme(savedTheme);
            localStorage.setItem("studentTheme", savedTheme);
        } catch (err) {
            console.error("Student settings loading error:", err);
        }
    }, []);

    const handleAppearanceChange = ({ theme: nextTheme }) => {
        const validTheme = nextTheme === "dark" ? "dark" : "light";

        setTheme(validTheme);
        localStorage.setItem("studentTheme", validTheme);
    };

    const fetchCourses = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const token = localStorage.getItem("token");

            const response = await fetch(`${API_URL}/student/courses`, {
                headers: { Authorization: `Bearer ${token}` }
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to load your courses.");
            }

            setCourses(data.courses || []);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, []);

    const fetchAssessments = useCallback(async () => {
        try {
            setAssessmentsLoading(true);
            setAssessmentsError("");

            const token = localStorage.getItem("token");

            const response = await fetch(
                `${API_URL}/student/assessments`,
                {
                    headers: { Authorization: `Bearer ${token}` }
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to load assessments.");
            }

            setAssessments(data.assessments || []);
        } catch (err) {
            setAssessmentsError(err.message);
        } finally {
            setAssessmentsLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchCourses();
        fetchStudentSettings();
    }, [fetchCourses, fetchStudentSettings]);

    useEffect(() => {
        if (
            activePage === "Assessments" ||
            activePage === "My Results" ||
            activePage === "Dashboard"
        ) {
            fetchAssessments();
        }
    }, [activePage, fetchAssessments]);

    const handleEnrollmentSuccess = () => {
        fetchCourses();
    };

    const openResult = (assessmentId) => {
        setAttemptAssessmentId(null);
        setSelectedAssessmentId(assessmentId);
    };

    const openAttempt = (assessmentId) => {
        const assessment = assessments.find(
            item => Number(item.id) === Number(assessmentId)
        );

        if (!assessment) return;

        const submitted = isSubmittedStatus(assessment.attempt_status);
        const inProgress = assessment.attempt_status === "in_progress";
        const published = assessment.status === "published";

        if (submitted || (!inProgress && !published)) return;

        setSelectedAssessmentId(null);
        setAttemptAssessmentId(assessmentId);
    };

    const closeAssessment = () => {
        setSelectedAssessmentId(null);
        setAttemptAssessmentId(null);
        fetchAssessments();
    };

const menuItems = [
    { name: "Dashboard", icon: "⌂" },
    { name: "Browse Courses", icon: "⌕" },
    { name: "My Courses", icon: "▤" },
    { name: "Learning Materials", icon: "▣" },
    { name: "Assessments", icon: "✎" },
    { name: "My Results", icon: "▥" },
    { name: "My Performance", icon: "▧" },
    { name: "AI Learning Assistant", icon: "✧" },
    { name: "Settings", icon: "⚙" }
];

    const firstName = user?.full_name
        ? user.full_name.split(" ")[0]
        : "Student";

    const completedAssessments = assessments.filter(item =>
        isSubmittedStatus(item.attempt_status)
    ).length;

    const publishedResults = assessments.filter(item =>
        isSubmittedStatus(item.attempt_status) &&
        item.results_released === true
    ).length;

    const renderDashboard = () => (
        <>
            <div className="student-welcome">
                <div>
                    <h1>Welcome back, {firstName}!</h1>
                    <p>
                        Continue learning and keep moving towards
                        your academic goals.
                    </p>
                </div>

                <div className="student-date">
                    <span>YOUR LEARNING SPACE</span>
                    <strong>Student Dashboard</strong>
                </div>
            </div>

            <div className="student-stat-grid">
                <div className="student-stat-card">
                    <div className="student-stat-icon purple">▤</div>
                    <div>
                        <p>Enrolled Courses</p>
                        <h2>{loading ? "..." : courses.length}</h2>
                        <span>Active courses</span>
                    </div>
                </div>

                <div className="student-stat-card">
                    <div className="student-stat-icon orange">✎</div>
                    <div>
                        <p>Assessments</p>
                        <h2>{assessmentsLoading ? "..." : assessments.length}</h2>
                        <span>Available assessments</span>
                    </div>
                </div>

                <div className="student-stat-card">
                    <div className="student-stat-icon green">▥</div>
                    <div>
                        <p>Completed Assessments</p>
                        <h2>{assessmentsLoading ? "..." : completedAssessments}</h2>
                        <span>Submitted assessments</span>
                    </div>
                </div>

                <div className="student-stat-card student-result-stat-card">
                    <div className="student-stat-icon blue">✓</div>
                    <div>
                        <p>Results Published</p>
                        <h2>{assessmentsLoading ? "..." : publishedResults}</h2>
                        <span>Released assessment results</span>
                    </div>
                </div>
            </div>

            <div className="student-content-grid">
                <section className="student-panel student-courses-panel">
                    <div className="student-panel-heading">
                        <div>
                            <h2>My Courses</h2>
                            <p>Courses you are currently enrolled in.</p>
                        </div>

                        <button
                            className="student-text-button"
                            onClick={() => setActivePage("My Courses")}
                        >
                            View all →
                        </button>
                    </div>

                    {loading ? (
                        <div className="student-state">Loading your courses...</div>
                    ) : error ? (
                        <div className="student-error">{error}</div>
                    ) : courses.length === 0 ? (
                        <div className="student-empty">
                            <div className="student-empty-icon">▤</div>
                            <h3>No courses enrolled yet</h3>
                            <p>
                                Browse available courses and enroll
                                to start learning.
                            </p>

                            <button
                                className="student-primary-button"
                                onClick={() => setActivePage("Browse Courses")}
                            >
                                Browse Courses
                            </button>
                        </div>
                    ) : (
                        <div className="student-course-list">
                            {courses.slice(0, 4).map(course => (
                                <div className="student-course-item" key={course.course_id}>
                                    <div className="student-course-icon">
                                        {course.title?.charAt(0)?.toUpperCase() || "C"}
                                    </div>

                                    <div className="student-course-info">
                                        <h3>{course.title}</h3>
                                        <p>{course.category_name || "General Course"}</p>
                                        <span>
                                            Instructor: {course.instructor_name || "Not assigned"}
                                        </span>
                                    </div>

                                    <span className="student-active-label">Active</span>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                <section className="student-panel student-activity-panel">
                    <div className="student-panel-heading">
                        <div>
                            <h2>Learning Overview</h2>
                            <p>Your academic activity at a glance.</p>
                        </div>
                    </div>

                    <div className="student-overview-item">
                        <span>Course enrollment</span>
                        <strong>{loading ? "..." : courses.length}</strong>
                    </div>

                    <div className="student-overview-item">
                        <span>Completed assessments</span>
                        <strong>{completedAssessments}</strong>
                    </div>

                    <div className="student-overview-item">
                        <span>Results published</span>
                        <strong>{publishedResults}</strong>
                    </div>

                    <div className="student-overview-item">
                        <span>Assessments in progress</span>
                        <strong>
                            {assessments.filter(
                                item => item.attempt_status === "in_progress"
                            ).length}
                        </strong>
                    </div>

                    <div className="student-overview-note">
                        Your academic activity and published results
                        will be updated as you complete assessments.
                    </div>
                </section>
            </div>
        </>
    );

    const renderAssessmentList = (resultsOnly = false) => {
        const visibleAssessments = resultsOnly
            ? assessments.filter(item =>
                isSubmittedStatus(item.attempt_status) &&
                item.results_released === true
            )
            : assessments;

        return (
            <section className="student-panel">
                <div className="student-panel-heading">
                    <div>
                        <h2>
                            {resultsOnly ? "My Assessment Results" : "My Assessments"}
                        </h2>
                        <p>
                            {resultsOnly
                                ? "View your published assessment results and answer explanations."
                                : "Open an available assessment and answer its questions."}
                        </p>
                    </div>

                    <button className="student-text-button" onClick={fetchAssessments}>
                        Refresh ↻
                    </button>
                </div>

                {assessmentsLoading ? (
                    <div className="student-state">Loading assessments...</div>
                ) : assessmentsError ? (
                    <div className="student-error">{assessmentsError}</div>
                ) : visibleAssessments.length === 0 ? (
                    <div className="student-empty">
                        <div className="student-empty-icon">▥</div>
                        <h3>
                            {resultsOnly ? "No published results yet" : "No assessments available"}
                        </h3>
                        <p>
                            {resultsOnly
                                ? "Your results will appear here after your instructor releases them."
                                : "Published assessments from your enrolled courses will appear here."}
                        </p>
                    </div>
                ) : (
                    <div className="student-result-list">
                        {visibleAssessments.map(assessment => {
                            const inProgress = assessment.attempt_status === "in_progress";
                            const submitted = isSubmittedStatus(assessment.attempt_status);
                            const released = assessment.results_released === true;
                            const published = assessment.status === "published";

                            const canResume = inProgress;
                            const canStart = !inProgress && !submitted && published;
                            const canAttempt = canResume || canStart;
                            const latestResultAvailable = submitted && released;

                            return (
                                <div className="student-result-item" key={assessment.id}>
                                    <div className="student-result-info">
                                        <h3>{assessment.title}</h3>
                                        <p>{assessment.course_title}</p>

                                        <span>
                                            {assessment.duration_minutes} minutes
                                            {" · "}
                                            {assessment.total_marks} marks
                                            {" · "}
                                            {assessment.question_count} questions
                                        </span>

                                        {inProgress && (
                                            <p>An assessment attempt is currently in progress.</p>
                                        )}

                                        {latestResultAvailable && (
                                            <p>
                                                Latest score: {assessment.obtained_marks ?? "—"}
                                                /{assessment.total_marks}
                                                {" · "}
                                                {assessment.percentage ?? "—"}%
                                            </p>
                                        )}
                                    </div>

                                    <div className="student-result-actions">
                                        {inProgress ? (
                                            <span className="student-result-status pending">In progress</span>
                                        ) : submitted ? (
                                            <span className="student-result-status">Submitted</span>
                                        ) : (
                                            <span className="student-result-status pending">
                                                {published ? "Not attempted" : assessment.status}
                                            </span>
                                        )}

                                        {latestResultAvailable && (
                                            <button
                                                className="student-primary-button"
                                                onClick={() => openResult(assessment.id)}
                                            >
                                                View Result
                                            </button>
                                        )}

                                        {!resultsOnly && canAttempt && (
                                            <button
                                                className="student-primary-button"
                                                onClick={() => openAttempt(assessment.id)}
                                            >
                                                {canResume ? "Resume Assessment" : "Attempt Assessment"}
                                            </button>
                                        )}

                                        {submitted && !released && (
                                            <span className="student-result-waiting">
                                                Results not released
                                            </span>
                                        )}

                                        {!canAttempt && !submitted && !published && !inProgress && (
                                            <span className="student-result-waiting">
                                                Assessment not available
                                            </span>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>
        );
    };

    return (
        <div className={`student-layout ${theme === "dark" ? "student-dark-theme" : ""}`}>
            <aside className="student-sidebar">
                <div className="student-brand">
                    <div className="student-brand-logo">SL</div>
                    <div>
                        <h2>Student Portal</h2>
                        <span>Learning Platform</span>
                    </div>
                </div>

                <div className="student-sidebar-label">LEARNING MENU</div>

                <nav className="student-navigation">
                    {menuItems.map(item => (
                        <button
                            key={item.name}
                            className={
                                activePage === item.name
                                    ? "student-nav-item active"
                                    : "student-nav-item"
                            }
                            onClick={() => {
                                setSelectedAssessmentId(null);
                                setAttemptAssessmentId(null);
                                setActivePage(item.name);
                            }}
                        >
                            <span className="student-nav-icon">{item.icon}</span>
                            <span>{item.name}</span>
                        </button>
                    ))}
                </nav>

                <div className="student-sidebar-bottom">
                    <div className="student-sidebar-user">
                        <div className="student-avatar">
                            {firstName.charAt(0).toUpperCase()}
                        </div>
                        <div className="student-user-details">
                            <strong>{user?.full_name || "Student"}</strong>
                            <span>Student</span>
                        </div>
                    </div>

                    <button className="student-logout-button" onClick={onLogout}>
                        ↪ Sign Out
                    </button>
                </div>
            </aside>

            <main className="student-main">
                <header className="student-topbar">
                    <div>
                        <span>STUDENT PORTAL</span>
                        <h2>
                            {attemptAssessmentId
                                ? "Attempt Assessment"
                                : selectedAssessmentId
                                    ? "Assessment Result"
                                    : activePage}
                        </h2>
                    </div>

                    <div className="student-topbar-user">
                        <div className="student-topbar-avatar">
                            {firstName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                            <strong>{user?.full_name || "Student"}</strong>
                            <span>{user?.email || ""}</span>
                        </div>
                    </div>
                </header>

                <div className="student-page-content">
                    {attemptAssessmentId ? (
                        <StudentAssessmentAttempt
                            assessmentId={attemptAssessmentId}
                            onBack={closeAssessment}
                            onSubmitted={fetchAssessments}
                        />
                    ) : selectedAssessmentId ? (
                        <StudentAssessmentResults
                            assessmentId={selectedAssessmentId}
                            onBack={closeAssessment}
                        />
                    ) : (
                        <>
                            {activePage === "Dashboard" && renderDashboard()}

                            {activePage === "Browse Courses" && (
                                <StudentBrowseCourses
                                    onEnrollmentSuccess={handleEnrollmentSuccess}
                                />
                            )}

                            {activePage === "My Courses" && (
                                <StudentCourses
                                    courses={courses}
                                    loading={loading}
                                    error={error}
                                />
                            )}

                            {activePage === "Learning Materials" && (
                                <StudentLearningMaterials />
                            )}

                            {activePage === "Assessments" && renderAssessmentList(false)}

                            {activePage === "My Results" && renderAssessmentList(true)}

                            {activePage === "My Performance" && (
                                <StudentPerformance />
                            )}

                            {activePage === "AI Learning Assistant" && (
                                <StudentAIAssistant />
                            )}


                            {activePage === "Settings" && (
                                <StudentSettings
                                    user={user}
                                    onLogout={onLogout}
                                    onAppearanceChange={handleAppearanceChange}
                                />
                            )}

                            {![
                                "Dashboard",
                                "Browse Courses",
                                "My Courses",
                                "Learning Materials",
                                "Assessments",
                                "My Results",
                                "My Performance",
                                "AI Learning Assistant",
                                "Settings"
                            ].includes(activePage) && (
                                <section className="student-panel student-coming-soon">
                                    <div className="student-empty-icon">✧</div>
                                    <h2>{activePage}</h2>
                                    <p>
                                        This section is planned for the Student
                                        module and will be implemented next.
                                    </p>

                                    <button
                                        className="student-primary-button"
                                        onClick={() => setActivePage("Dashboard")}
                                    >
                                        Back to Dashboard
                                    </button>
                                </section>
                            )}
                        </>
                    )}
                </div>
            </main>
        </div>
    );
}

export default StudentDashboard;
