import { API_ORIGIN } from "../config";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

import "./AdminAssessmentReports.css";

const API_BASE_URL = API_ORIGIN;

const STATUS_COLORS = {
  draft: "#94a3b8",
  published: "#3b82f6",
  closed: "#16a34a",
};

function AdminAssessmentReports() {
  const [overview, setOverview] = useState(null);
  const [statuses, setStatuses] = useState([]);
  const [courses, setCourses] = useState([]);
  const [scoreCourses, setScoreCourses] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  const [courseFilter, setCourseFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const token = localStorage.getItem("token");

  const apiRequest = useCallback(async (endpoint) => {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to load assessment reports.");
    }

    return data;
  }, [token]);

  const buildQuery = useCallback(() => {
    const params = new URLSearchParams();

    if (courseFilter !== "all") {
      params.append("courseId", courseFilter);
    }

    if (fromDate) {
      params.append("fromDate", fromDate);
    }

    if (toDate) {
      params.append("toDate", toDate);
    }

    const query = params.toString();

    return query ? `?${query}` : "";
  }, [courseFilter, fromDate, toDate]);

  const fetchReports = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const query = buildQuery();

      const [
        overviewData,
        statusData,
        courseData,
        scoreData,
      ] = await Promise.all([
        apiRequest(`/api/admin/assessment-reports/overview${query}`),
        apiRequest(`/api/admin/assessment-reports/status${query}`),
        apiRequest(`/api/admin/assessment-reports/courses${query}`),
        apiRequest(`/api/admin/assessment-reports/score-distribution${query}`),
      ]);

      setOverview(overviewData.stats || {});
      setStatuses(statusData.statuses || []);
      setCourses(courseData.courses || []);
      setScoreCourses(scoreData.courses || []);

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiRequest, buildQuery]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const statusChartData = useMemo(() => {
  return statuses.map((item) => ({
    name: item.status.charAt(0).toUpperCase() + item.status.slice(1),
    value: Number(item.total || 0),
    status: item.status,
  }));
}, [statuses]);

  const scoreChartData = useMemo(() => {
    return scoreCourses.map((course) => ({
      name: course.course_title || course.title || `Course ${course.course_id}`,
      average: Number(course.average_score || 0),
    }));
  }, [scoreCourses]);

  const statisticCards = [
    {
      title: "Total Assessments",
      value: overview?.total_assessments ?? 0,
      description: "All created assessments",
      icon: "▣",
      color: "blue",
    },
    {
      title: "Published Assessments",
      value: overview?.published_assessments ?? 0,
      description: "Available assessments",
      icon: "✓",
      color: "green",
    },
    {
      title: "Total Attempts",
      value: overview?.total_attempts ?? 0,
      description: "Student assessment attempts",
      icon: "◷",
      color: "purple",
    },
    {
      title: "Average Score",
      value: overview?.average_score == null
        ? "—"
        : `${Number(overview.average_score).toFixed(1)}%`,
      description: "Average evaluated score",
      icon: "▥",
      color: "orange",
    },
  ];

  const handleResetFilters = () => {
    setCourseFilter("all");
    setFromDate("");
    setToDate("");
  };

  const handleExportPDF = () => {
    try {
      setExporting(true);

      const doc = new jsPDF();

      doc.setFontSize(18);
      doc.text("Assessment Reports", 14, 18);

      doc.setFontSize(10);
      doc.text(
        `Generated: ${new Date().toLocaleString()}`,
        14,
        26
      );

      doc.text(
        `Date range: ${fromDate || "All"} to ${toDate || "All"}`,
        14,
        33
      );

      autoTable(doc, {
        startY: 40,
        head: [["Metric", "Value"]],
        body: [
          ["Total Assessments", overview?.total_assessments ?? 0],
          ["Draft Assessments", overview?.draft_assessments ?? 0],
          ["Published Assessments", overview?.published_assessments ?? 0],
          ["Closed Assessments", overview?.closed_assessments ?? 0],
          ["Total Attempts", overview?.total_attempts ?? 0],
          ["Submitted Attempts", overview?.submitted_attempts ?? 0],
          ["Evaluated Attempts", overview?.evaluated_attempts ?? 0],
          [
            "Average Score",
            overview?.average_score == null
              ? "No results yet"
              : `${Number(overview.average_score).toFixed(2)}%`,
          ],
          ["Passed Attempts", overview?.passed_attempts ?? 0],
          ["Failed Attempts", overview?.failed_attempts ?? 0],
        ],
        theme: "grid",
        headStyles: {
          fillColor: [37, 99, 235],
        },
      });

      autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 12,
        head: [[
          "Course",
          "Assessments",
          "Attempts",
          "Submitted",
          "Evaluated",
          "Average Score",
          "Passed",
          "Failed",
        ]],
        body: courses.map((course) => [
          course.course_title || course.title || `Course ${course.course_id}`,
          course.total_assessments ?? 0,
          course.total_attempts ?? 0,
          course.submitted_attempts ?? 0,
          course.evaluated_attempts ?? 0,
          course.average_score == null
            ? "No results"
            : `${Number(course.average_score).toFixed(1)}%`,
          course.passed_attempts ?? 0,
          course.failed_attempts ?? 0,
        ]),
        theme: "grid",
        styles: {
          fontSize: 7,
        },
        headStyles: {
          fillColor: [37, 99, 235],
        },
      });

      doc.save("admin-assessment-reports.pdf");

    } catch (err) {
      alert(`PDF export failed: ${err.message}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="assessment-reports-page">

      <div className="assessment-report-heading">
        <div>
          <h2>Assessment Analytics</h2>
          <p>
            Monitor assessment creation, participation and overall results.
          </p>
        </div>

        <button
          className="assessment-export-btn"
          onClick={handleExportPDF}
          disabled={loading || exporting || !overview}
        >
          {exporting ? "Exporting..." : "↓ Export PDF"}
        </button>
      </div>

      {/* FILTERS */}
      <section className="assessment-filter-panel">

        <div className="assessment-filter-field">
          <label htmlFor="assessmentCourse">Course</label>

          <select
            id="assessmentCourse"
            value={courseFilter}
            onChange={(event) => setCourseFilter(event.target.value)}
          >
            <option value="all">All Courses</option>

            {courses.map((course) => (
              <option
                key={course.course_id}
                value={course.course_id}
              >
                {course.course_title || course.title || `Course ${course.course_id}`}
              </option>
            ))}
          </select>
        </div>

        <div className="assessment-filter-field">
          <label htmlFor="assessmentFromDate">From Date</label>

          <input
            id="assessmentFromDate"
            type="date"
            value={fromDate}
            max={toDate || undefined}
            onChange={(event) => setFromDate(event.target.value)}
          />
        </div>

        <div className="assessment-filter-field">
          <label htmlFor="assessmentToDate">To Date</label>

          <input
            id="assessmentToDate"
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={(event) => setToDate(event.target.value)}
          />
        </div>

        <button
          className="assessment-reset-btn"
          onClick={handleResetFilters}
        >
          Reset Filters
        </button>

      </section>

      {error && (
        <div className="assessment-error">
          {error}
          <button onClick={fetchReports}>Retry</button>
        </div>
      )}

      {/* STATISTICS */}
      <section className="assessment-stat-grid">

        {statisticCards.map((card) => (
          <div className="assessment-stat-card" key={card.title}>

            <div className={`assessment-stat-icon ${card.color}`}>
              {card.icon}
            </div>

            <div>
              <p>{card.title}</p>

              <h3>
                {loading ? "..." : card.value}
              </h3>

              <span>{card.description}</span>
            </div>

          </div>
        ))}

      </section>

      {/* STATUS AND SCORE CHARTS */}
      <section className="assessment-chart-grid">

        <div className="assessment-panel">

          <div className="assessment-panel-heading">
            <h3>Assessment Status Distribution</h3>
            <p>Distribution of draft, published and closed assessments.</p>
          </div>

          {loading ? (
            <div className="assessment-empty">Loading chart...</div>
          ) : statusChartData.reduce((sum, item) => sum + item.value, 0) === 0 ? (
            <div className="assessment-empty">No assessment data available.</div>
          ) : (
            <div className="assessment-chart">
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={statusChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={65}
                    outerRadius={95}
                    paddingAngle={3}
                  >
                    {statusChartData.map((item) => (
                      <Cell
                        key={item.status}
                        fill={STATUS_COLORS[item.status] || "#64748b"}
                      />
                    ))}
                  </Pie>

                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

        </div>

        <div className="assessment-panel">

          <div className="assessment-panel-heading">
            <h3>Course-wise Average Scores</h3>
            <p>Average percentage of evaluated assessment results.</p>
          </div>

          {loading ? (
            <div className="assessment-empty">Loading chart...</div>
          ) : scoreChartData.length === 0 ? (
            <div className="assessment-empty">
              <strong>No results yet</strong>
              <span>
                Course score comparisons will appear after students
                complete assessments and their results are evaluated.
              </span>
            </div>
          ) : (
            <div className="assessment-chart">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={scoreChartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="name"
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={65}
                  />
                  <YAxis domain={[0, 100]} />
                  <Tooltip formatter={(value) => `${value}%`} />
                  <Bar
                    dataKey="average"
                    name="Average Score"
                    fill="#3b82f6"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

        </div>

      </section>

      {/* COURSE-WISE REPORT TABLE */}
      <section className="assessment-panel assessment-course-panel">

        <div className="assessment-panel-heading">
          <h3>Course-wise Assessment Summary</h3>
          <p>
            Aggregate assessment and participation statistics by course.
          </p>
        </div>

        <div className="assessment-table-wrapper">

          <table className="assessment-report-table">

            <thead>
              <tr>
                <th>Course</th>
                <th>Assessments</th>
                <th>Attempts</th>
                <th>Submitted</th>
                <th>Evaluated</th>
                <th>Average Score</th>
                <th>Passed</th>
                <th>Failed</th>
              </tr>
            </thead>

            <tbody>

              {loading ? (
                <tr>
                  <td colSpan="8" className="assessment-table-message">
                    Loading course reports...
                  </td>
                </tr>
              ) : courses.length === 0 ? (
                <tr>
                  <td colSpan="8" className="assessment-table-message">
                    No course assessment data available.
                  </td>
                </tr>
              ) : (
                courses.map((course) => (
                  <tr key={course.course_id}>

                    <td className="assessment-course-name">
                      {course.course_title || course.title || `Course ${course.course_id}`}
                    </td>

                    <td>{course.total_assessments ?? 0}</td>
                    <td>{course.total_attempts ?? 0}</td>
                    <td>{course.submitted_attempts ?? 0}</td>
                    <td>{course.evaluated_attempts ?? 0}</td>

                    <td>
                      {course.average_score == null
                        ? "—"
                        : `${Number(course.average_score).toFixed(1)}%`}
                    </td>

                    <td>{course.passed_attempts ?? 0}</td>
                    <td>{course.failed_attempts ?? 0}</td>

                  </tr>
                ))
              )}

            </tbody>

          </table>

        </div>

        {!loading && courses.length > 0 && (
          <div className="assessment-table-footer">
            Total Courses: {courses.length}
          </div>
        )}

      </section>

    </div>
  );
}

export default AdminAssessmentReports;
