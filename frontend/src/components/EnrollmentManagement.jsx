import { API_ORIGIN } from "../config";
import { useCallback, useEffect, useState } from "react";
import "./EnrollmentManagement.css";

const API_BASE_URL = API_ORIGIN;

function EnrollmentManagement() {
  const [stats, setStats] = useState({
    total: 0,
    active: 0,
    inactive: 0,
  });

  const [enrollments, setEnrollments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedEnrollment, setSelectedEnrollment] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);

  const token = localStorage.getItem("token");

  const apiRequest = useCallback(async (endpoint, options = {}) => {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: `Bearer ${token}` }),
        ...options.headers,
      },
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "API request failed");
    }

    return data;
  }, [token]);

  const fetchEnrollments = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const params = new URLSearchParams();

      if (search.trim()) {
        params.append("search", search.trim());
      }

      params.append("status", statusFilter);

      const [statsData, enrollmentData] = await Promise.all([
        apiRequest("/api/admin/enrollments/stats"),
        apiRequest(`/api/admin/enrollments?${params.toString()}`),
      ]);

      setStats({
        total: Number(statsData.stats?.total || 0),
        active: Number(statsData.stats?.active || 0),
        inactive: Number(statsData.stats?.inactive || 0),
      });

      setEnrollments(enrollmentData.enrollments || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiRequest, search, statusFilter]);

  useEffect(() => {
    fetchEnrollments();
  }, [fetchEnrollments]);

  const handleStatusChange = async (enrollment) => {
    const newStatus =
      enrollment.status === "active" ? "inactive" : "active";

    const confirmed = window.confirm(
      `Are you sure you want to ${newStatus === "active" ? "activate" : "deactivate"} this enrollment?`
    );

    if (!confirmed) return;

    try {
      setUpdatingId(enrollment.id);
      setError("");

      await apiRequest(
        `/api/admin/enrollments/${enrollment.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: newStatus }),
        }
      );

      await fetchEnrollments();

      if (selectedEnrollment?.id === enrollment.id) {
        const detail = await apiRequest(
          `/api/admin/enrollments/${enrollment.id}`
        );

        setSelectedEnrollment(detail.enrollment);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  const viewDetails = async (id) => {
    try {
      setError("");

      const data = await apiRequest(
        `/api/admin/enrollments/${id}`
      );

      setSelectedEnrollment(data.enrollment);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="admin-section enrollment-management">

      <div className="enrollment-heading">
        <div>
          <h2>Course Enrollments</h2>
          <p className="section-description">
            View and manage student registrations in platform courses.
          </p>
        </div>

      </div>

      {error && (
        <div className="dashboard-error">{error}</div>
      )}

      {/* STATISTICS */}
      <div className="admin-stats enrollment-stats">

        <div className="stat-card">
          <div className="stat-icon blue">▣</div>
          <div>
            <p>Total Enrollments</p>
            <h2>{loading ? "..." : stats.total}</h2>
            <span>All course registrations</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon green">✓</div>
          <div>
            <p>Active Enrollments</p>
            <h2>{loading ? "..." : stats.active}</h2>
            <span>Currently active</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon orange">◷</div>
          <div>
            <p>Inactive Enrollments</p>
            <h2>{loading ? "..." : stats.inactive}</h2>
            <span>Deactivated registrations</span>
          </div>
        </div>

      </div>

      {/* SEARCH AND FILTER */}
      <div className="user-filter-panel">

        <div className="user-search">
          <label htmlFor="enrollmentSearch">
            Search Enrollments
          </label>

          <input
            id="enrollmentSearch"
            type="text"
            placeholder="Search student, email, roll number or course..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <div className="user-filter">
          <label htmlFor="enrollmentStatus">
            Enrollment Status
          </label>

          <select
            id="enrollmentStatus"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

      </div>

      {/* ENROLLMENT TABLE */}
      <div className="user-table-container">
        <table className="user-management-table">

          <thead>
            <tr>
              <th>ID</th>
              <th>Student</th>
              <th>Course</th>
              <th>Enrollment Date</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>

            {loading ? (
              <tr>
                <td colSpan="6" className="table-message">
                  Loading enrollments...
                </td>
              </tr>
            ) : enrollments.length === 0 ? (
              <tr>
                <td colSpan="6" className="table-message">
                  No enrollments found.
                </td>
              </tr>
            ) : (
              enrollments.map((item) => (
                <tr key={item.id}>

                  <td>{item.id}</td>

                  <td>
                    <div className="user-details-cell">
                      <strong>{item.student_name || item.full_name}</strong>
                      <span>{item.student_email || item.email}</span>
                    </div>
                  </td>

                  <td>{item.course_title || item.title}</td>

                  <td>
                    {item.enrolled_at
                      ? new Date(item.enrolled_at).toLocaleDateString()
                      : "—"}
                  </td>

                  <td>
                    <span
                      className={`user-status ${
                        item.status === "active" ? "active" : "inactive"
                      }`}
                    >
                      {item.status}
                    </span>
                  </td>

                  <td>
                    <div className="enrollment-actions">

                      <button
                        className="enrollment-view-btn"
                        onClick={() => viewDetails(item.id)}
                      >
                        View
                      </button>

                      <button
                        className={`user-action-btn ${
                          item.status === "active"
                            ? "deactivate"
                            : "activate"
                        }`}
                        onClick={() => handleStatusChange(item)}
                        disabled={updatingId === item.id}
                      >
                        {updatingId === item.id
                          ? "Updating..."
                          : item.status === "active"
                          ? "Deactivate"
                          : "Activate"}
                      </button>

                    </div>
                  </td>

                </tr>
              ))
            )}

          </tbody>
        </table>
      </div>

      <div className="user-table-footer">
        Displaying {enrollments.length} enrollment(s)
      </div>

      {/* ENROLLMENT DETAILS */}
      {selectedEnrollment && (
        <div className="enrollment-detail-panel">

          <div className="enrollment-detail-heading">
            <h3>Enrollment Details</h3>

            <button
              className="enrollment-close-btn"
              onClick={() => setSelectedEnrollment(null)}
            >
              ✕ Close
            </button>
          </div>

          <div className="enrollment-detail-grid">

            <div>
              <span>Enrollment ID</span>
              <strong>{selectedEnrollment.id}</strong>
            </div>

            <div>
              <span>Student Name</span>
              <strong>
                {selectedEnrollment.student_name ||
                  selectedEnrollment.full_name ||
                  "—"}
              </strong>
            </div>

            <div>
              <span>Email</span>
              <strong>
                {selectedEnrollment.student_email ||
                  selectedEnrollment.email ||
                  "—"}
              </strong>
            </div>

            <div>
              <span>Roll Number</span>
              <strong>{selectedEnrollment.roll_number || "—"}</strong>
            </div>

            <div>
              <span>Course</span>
              <strong>
                {selectedEnrollment.course_title ||
                  selectedEnrollment.title ||
                  "—"}
              </strong>
            </div>

            <div>
              <span>Status</span>
              <strong>{selectedEnrollment.status}</strong>
            </div>

            <div>
              <span>Enrollment Date</span>
              <strong>
                {selectedEnrollment.enrolled_at
                  ? new Date(
                      selectedEnrollment.enrolled_at
                    ).toLocaleString()
                  : "—"}
              </strong>
            </div>

            <div className="enrollment-description">
              <span>Course Description</span>
              <p>
                {selectedEnrollment.course_description ||
                  selectedEnrollment.description ||
                  "No description available."}
              </p>
            </div>

          </div>
        </div>
      )}

    </section>
  );
}

export default EnrollmentManagement;