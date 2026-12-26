import { API_ORIGIN } from "../config";

import { useCallback, useEffect, useState } from "react";
import "./PerformanceReports.css";

const API_BASE_URL = API_ORIGIN;

function PerformanceReports() {
  const [overview, setOverview] = useState({});
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const token = localStorage.getItem("token");

  const apiRequest = useCallback(async (endpoint) => {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token && {
          Authorization: `Bearer ${token}`,
        }),
      },
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Unable to retrieve course performance data."
      );
    }

    return data;
  }, [token]);

  const fetchPerformanceData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const [overviewData, courseData] = await Promise.all([
        apiRequest("/api/admin/performance/overview"),
        apiRequest("/api/admin/performance/courses"),
      ]);

      setOverview(overviewData.stats || {});
      setCourses(courseData.courses || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiRequest]);

  useEffect(() => {
    fetchPerformanceData();
  }, [fetchPerformanceData]);

  const publishedCourses = courses.filter(
    (course) => course.course_status === "published"
  ).length;

  const coursesWithLearningData = courses.filter(
    (course) => Number(course.total_questions) > 0
  ).length;

  const coursesWithScores = courses.filter(
    (course) =>
      Number(course.total_questions) > 0 &&
      Number(course.total_topics) > 0
  );

  const averageCoursePerformance =
    coursesWithScores.length > 0
      ? (
          coursesWithScores.reduce(
            (total, course) => total + Number(course.average_score || 0),
            0
          ) / coursesWithScores.length
        ).toFixed(1)
      : "0.0";

  const statisticCards = [
    {
      title: "Total Courses",
      value: overview.total_courses ?? courses.length,
      icon: "▣",
      color: "blue",
    },
    {
      title: "Average Performance",
      value: `${averageCoursePerformance}%`,
      icon: "▥",
      color: "purple",
    },
    {
      title: "Published Courses",
      value: publishedCourses,
      icon: "✓",
      color: "green",
    },
    {
      title: "Courses with Learning Data",
      value: coursesWithLearningData,
      icon: "▤",
      color: "orange",
    },
  ];

  if (loading) {
    return (
      <section className="performance-page">
        <div className="performance-message">
          Loading course performance reports...
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="performance-page">
        <div className="performance-page-heading">
          <div>
            <h2>Course Performance</h2>
            <p>Overall academic performance across courses.</p>
          </div>
        </div>

        <div className="performance-error">{error}</div>
      </section>
    );
  }

  return (
    <section className="performance-page">

      {/* PAGE HEADER */}
      <div className="performance-page-heading">
        <div>
          <h2>Course Performance</h2>
          <p>
            Overall academic performance and course-wise learning statistics.
          </p>
        </div>
      </div>

      {/* OVERVIEW STATISTICS */}
      <div className="performance-stat-grid">
        {statisticCards.map((card) => (
          <div className="performance-stat-card" key={card.title}>
            <div className={`performance-stat-icon ${card.color}`}>
              {card.icon}
            </div>

            <div className="performance-stat-content">
              <p>{card.title}</p>
              <h3>{card.value}</h3>
            </div>
          </div>
        ))}
      </div>

      {/* COURSE-WISE PERFORMANCE */}
      <div className="performance-section">
        <div className="performance-section-heading">
          <div>
            <h2>Course-wise Performance</h2>
            <p>
              Course enrollment, learning topics and average scores.
            </p>
          </div>

          <span className="performance-count">
            {courses.length} {courses.length === 1 ? "Course" : "Courses"}
          </span>
        </div>

        <div className="performance-table-container">
          <table className="performance-table">
            <thead>
              <tr>
                <th>Course Name</th>
                <th>Status</th>
                <th>Enrolled Students</th>
                <th>Total Topics</th>
                <th>Average Score</th>
                <th>Total Questions</th>
              </tr>
            </thead>

            <tbody>
              {courses.length === 0 ? (
                <tr>
                  <td colSpan="6" className="performance-empty">
                    No course records available.
                  </td>
                </tr>
              ) : (
                courses.map((course) => (
                  <tr key={course.course_id}>
                    <td>
                      <strong>{course.course_title}</strong>
                    </td>

                    <td>
                      <span
                        className={`performance-badge course-${course.course_status}`}
                      >
                        {course.course_status}
                      </span>
                    </td>

                    <td>
                      {Number(course.enrolled_students || 0)}
                    </td>

                    <td>
                      {Number(course.total_topics || 0)}
                    </td>

                    <td>
                      <strong>
                        {Number(course.average_score || 0).toFixed(1)}%
                      </strong>
                    </td>

                    <td>
                      {Number(course.total_questions || 0)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* INFORMATION */}
      <div className="performance-info">
        <div className="performance-info-icon">ⓘ</div>

        <div>
          <strong>Performance Report Information</strong>
          <p>
            This dashboard displays aggregated course-level statistics only.
            Individual student performance is managed by instructors assigned
            to their respective courses. Average scores are based on available
            topic performance records. Assessment marks will be included after
            Assessment Management is implemented.
          </p>
        </div>
      </div>

    </section>
  );
}

export default PerformanceReports;
