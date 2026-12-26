import { API_BASE_URL } from "../config";

import { useCallback, useEffect, useState } from "react";
import "./StudentPerformance.css";

const API_URL = API_BASE_URL;

function StudentPerformance() {
    const [performance, setPerformance] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const fetchPerformance = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const token = localStorage.getItem("token");

            const response = await fetch(`${API_URL}/student/performance`, {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to load performance.");
            }

            setPerformance(data);
        } catch (err) {
            setError(err.message || "Something went wrong.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchPerformance();
    }, [fetchPerformance]);

    const overview = performance?.overview || {};
    const assessments = performance?.assessments || [];
    const courses = performance?.courses || [];

    const averageScore = Number(overview.average_percentage || 0);
    const completedAssessments = Number(overview.completed_assessments || 0);
    const enrolledCourses = Number(overview.enrolled_courses || 0);
    const passedAssessments = Number(overview.passed_assessments || 0);

    const getPercentage = (value) => {
        const number = Number(value || 0);
        return Math.max(0, Math.min(100, number));
    };

    const getStatusClass = (status) => {
        const value = String(status || "").toLowerCase();

        if (value === "passed") return "passed";
        if (value === "failed") return "failed";
        return "pending";
    };

    const chartPoints = assessments.map((assessment, index) => {
        const x =
            assessments.length === 1
                ? 350
                : 55 + (index * 590) / (assessments.length - 1);

        const percentage = getPercentage(assessment.percentage);
        const y = 205 - (percentage * 1.6);

        return {
            x,
            y,
            percentage,
            title: assessment.assessment_title || "Assessment"
        };
    });

    const linePath = chartPoints
        .map((point, index) =>
            `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`
        )
        .join(" ");

    if (loading) {
        return (
            <div className="sp-page">
                <div className="sp-loading">
                    Loading your performance...
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="sp-page">
                <div className="sp-error">
                    <p>{error}</p>
                    <button onClick={fetchPerformance}>
                        Try Again
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="sp-page">

            {/* PAGE HEADER */}
            <div className="sp-header">
                <div>
                    <h1>My Performance</h1>
                    <p>
                        Track your academic progress and assessment results.
                    </p>
                </div>

                <button
                    className="sp-refresh-btn"
                    onClick={fetchPerformance}
                    disabled={loading}
                >
                    ↻ Refresh
                </button>
            </div>

            {/* STATISTICS */}
            <div className="sp-stats-grid">

                <div className="sp-stat-card">
                    <div className="sp-stat-icon purple">%</div>
                    <div>
                        <p>Average Score</p>
                        <h2>{averageScore.toFixed(0)}%</h2>
                        <span>Based on released results</span>
                    </div>
                </div>

                <div className="sp-stat-card">
                    <div className="sp-stat-icon blue">✓</div>
                    <div>
                        <p>Completed Assessments</p>
                        <h2>{completedAssessments}</h2>
                        <span>Submitted attempts</span>
                    </div>
                </div>

                <div className="sp-stat-card">
                    <div className="sp-stat-icon orange">▣</div>
                    <div>
                        <p>Enrolled Courses</p>
                        <h2>{enrolledCourses}</h2>
                        <span>Active enrollments</span>
                    </div>
                </div>

                <div className="sp-stat-card">
                    <div className="sp-stat-icon green">★</div>
                    <div>
                        <p>Passed Assessments</p>
                        <h2>{passedAssessments}</h2>
                        <span>Released passing results</span>
                    </div>
                </div>

            </div>

            {/* CHARTS */}
            <div className="sp-charts-grid">

                {/* LINE CHART */}
                <section className="sp-panel">
                    <div className="sp-panel-header">
                        <div>
                            <h2>Assessment Progress</h2>
                            <p>
                                Your percentage scores across assessments.
                            </p>
                        </div>
                    </div>

                    {assessments.length === 0 ? (
                        <div className="sp-chart-empty">
                            No released assessment data available yet.
                        </div>
                    ) : (
                        <>
                            <div className="sp-line-chart">
                                <svg
                                    viewBox="0 0 700 260"
                                    role="img"
                                    aria-label="Assessment percentage progress line chart"
                                >
                                    {[45, 85, 125, 165, 205].map((y, index) => (
                                        <g key={y}>
                                            <line
                                                x1="55"
                                                y1={y}
                                                x2="645"
                                                y2={y}
                                                className="sp-grid-line"
                                            />
                                            <text
                                                x="42"
                                                y={y + 4}
                                                className="sp-axis-label"
                                                textAnchor="end"
                                            >
                                                {100 - index * 25}%
                                            </text>
                                        </g>
                                    ))}

                                    {chartPoints.length > 1 && (
                                        <path
                                            d={linePath}
                                            className="sp-line-path"
                                        />
                                    )}

                                    {chartPoints.map((point, index) => (
                                        <g key={`${point.title}-${index}`}>
                                            <circle
                                                cx={point.x}
                                                cy={point.y}
                                                r="6"
                                                className="sp-line-point"
                                            >
                                                <title>
                                                    {point.title}: {point.percentage}%
                                                </title>
                                            </circle>

                                            <text
                                                x={point.x}
                                                y="235"
                                                className="sp-axis-label"
                                                textAnchor="middle"
                                            >
                                                {index + 1}
                                            </text>
                                        </g>
                                    ))}
                                </svg>
                            </div>

                            <div className="sp-chart-legend">
                                <span className="sp-legend-dot"></span>
                                Assessment percentage
                            </div>

                            <p className="sp-chart-note">
                                Assessment numbers on the horizontal axis
                                follow the order of your assessment records.
                            </p>
                        </>
                    )}
                </section>

                {/* BAR CHART */}
                <section className="sp-panel">
                    <div className="sp-panel-header">
                        <div>
                            <h2>Assessment Marks</h2>
                            <p>
                                Obtained marks compared with total marks.
                            </p>
                        </div>
                    </div>

                    {assessments.length === 0 ? (
                        <div className="sp-chart-empty">
                            No released assessment marks available yet.
                        </div>
                    ) : (
                        <div className="sp-marks-chart">
                            {assessments.map((assessment, index) => {
                                const total = Number(assessment.total_marks || 0);
                                const obtained = Number(
                                    assessment.obtained_marks || 0
                                );

                                const percentage =
                                    total > 0
                                        ? Math.max(
                                            0,
                                            Math.min(100, (obtained / total) * 100)
                                        )
                                        : 0;

                                return (
                                    <div
                                        className="sp-mark-row"
                                        key={`${assessment.assessment_id}-${index}`}
                                    >
                                        <div className="sp-mark-heading">
                                            <span title={assessment.assessment_title}>
                                                {assessment.assessment_title}
                                            </span>
                                            <strong>
                                                {obtained} / {total}
                                            </strong>
                                        </div>

                                        <div className="sp-mark-track">
                                            <div
                                                className="sp-mark-fill"
                                                style={{
                                                    width: `${percentage}%`
                                                }}
                                            />
                                        </div>

                                        <div className="sp-mark-percentage">
                                            {percentage.toFixed(0)}%
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>

            </div>

            {/* ASSESSMENT TABLE */}
            <section className="sp-panel sp-assessment-panel">
                <div className="sp-panel-header">
                    <div>
                        <h2>Assessment Performance</h2>
                        <p>
                            Your submitted assessments with released results.
                        </p>
                    </div>
                </div>

                {assessments.length === 0 ? (
                    <div className="sp-empty">
                        No released assessment results available yet.
                    </div>
                ) : (
                    <div className="sp-table-wrapper">
                        <table className="sp-table">
                            <thead>
                                <tr>
                                    <th>Assessment</th>
                                    <th>Course</th>
                                    <th>Marks</th>
                                    <th>Percentage</th>
                                    <th>Status</th>
                                </tr>
                            </thead>

                            <tbody>
                                {assessments.map((assessment, index) => (
                                    <tr
                                        key={`${assessment.assessment_id}-${index}`}
                                    >
                                        <td>
                                            {assessment.assessment_title}
                                        </td>
                                        <td>{assessment.course_title}</td>
                                        <td>
                                            {assessment.obtained_marks} /{" "}
                                            {assessment.total_marks}
                                        </td>
                                        <td>
                                            {Number(
                                                assessment.percentage || 0
                                            ).toFixed(0)}%
                                        </td>
                                        <td>
                                            <span
                                                className={`sp-status ${getStatusClass(
                                                    assessment.result_status
                                                )}`}
                                            >
                                                {assessment.result_status}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {/* COURSE-WISE PERFORMANCE */}
            <section className="sp-panel sp-course-panel">
                <div className="sp-panel-header">
                    <div>
                        <h2>Course-wise Performance</h2>
                        <p>
                            Your assessment performance in each enrolled course.
                        </p>
                    </div>
                </div>

                {courses.length === 0 ? (
                    <div className="sp-empty">
                        No course performance data available yet.
                    </div>
                ) : (
                    <div className="sp-courses-list">
                        {courses.map((course) => {
                            const percentage = getPercentage(
                                course.average_percentage
                            );

                            return (
                                <div
                                    className="sp-course-item"
                                    key={course.course_id}
                                >
                                    <div className="sp-course-heading">
                                        <strong>{course.course_title}</strong>
                                        <strong>
                                            {percentage.toFixed(0)}%
                                        </strong>
                                    </div>

                                    <div
                                        className="sp-progress-track"
                                        role="progressbar"
                                        aria-valuenow={percentage}
                                        aria-valuemin="0"
                                        aria-valuemax="100"
                                    >
                                        <div
                                            className="sp-progress-fill"
                                            style={{
                                                width: `${percentage}%`
                                            }}
                                        />
                                    </div>

                                    <span className="sp-course-count">
                                        {course.completed_assessments} released
                                        {Number(course.completed_assessments) === 1
                                            ? " assessment"
                                            : " assessments"}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>

        </div>
    );
}

export default StudentPerformance;

