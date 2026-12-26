import { API_ORIGIN } from "../config";

import { useCallback, useEffect, useRef, useState } from "react";

import "./AdminDashboard.css";

import CourseManagement from "./CourseManagement";
import EnrollmentManagement from "./EnrollmentManagement";
import PerformanceReports from "./PerformanceReports";
import AdminAssessmentReports from "./AdminAssessmentReports";
import AdminSettings from "./AdminSettings";

const API_BASE_URL = API_ORIGIN;
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;

function AdminDashboard({ user, onLogout }) {

  // NAVIGATION
  const [activePage, setActivePage] = useState("dashboard");

  // ADMIN THEME
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("adminTheme") === "dark"
      ? "dark"
      : "light";
  });

  const handleAppearanceChange = useCallback((preferences) => {
    const selectedTheme =
      preferences?.theme === "dark" ? "dark" : "light";

    setTheme(selectedTheme);
    localStorage.setItem("adminTheme", selectedTheme);
  }, []);

  // DASHBOARD STATISTICS
  const [stats, setStats] = useState({
    total_students: 0,
    total_instructors: 0,
    total_courses: 0,
    total_assessments: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // PROFILE PICTURE
  const [profileImage, setProfileImage] = useState(
    user?.profile_image || null
  );

  const [profileImageVersion, setProfileImageVersion] = useState(Date.now());
  const [profileImageError, setProfileImageError] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);

  const profileInputRef = useRef(null);

  // COURSE STATUS OVERVIEW
  const [allCourses, setAllCourses] = useState([]);
  const [courseStatusLoading, setCourseStatusLoading] = useState(true);
  const [courseStatusError, setCourseStatusError] = useState("");

  // USER MANAGEMENT
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState("");
  const [updatingUserId, setUpdatingUserId] = useState(null);

  // USER FILTERS
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const token = localStorage.getItem("token");

  // COMMON API REQUEST FUNCTION
  const apiRequest = useCallback(
    async (endpoint, options = {}) => {
      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          ...(token && {
            Authorization: `Bearer ${token}`,
          }),
          ...options.headers,
        },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "API request failed");
      }

      return data;
    },
    [token]
  );

  // LOAD SAVED ADMIN THEME
  useEffect(() => {
    let cancelled = false;

    const loadAdminTheme = async () => {
      try {
        const data = await apiRequest("/api/admin/settings");

        const appearance =
          data.settings?.appearance_preferences ||
          data.appearance_preferences;

        if (!cancelled && appearance) {
          handleAppearanceChange(appearance);
        }
      } catch (err) {
        console.error("Unable to load admin theme:", err.message);
      }
    };

    loadAdminTheme();

    return () => {
      cancelled = true;
    };
  }, [apiRequest, handleAppearanceChange]);

  // UPDATE PROFILE IMAGE
  const handleProfileImageChange = useCallback((imagePath) => {
    setProfileImage(imagePath || null);
    setProfileImageVersion(Date.now());
    setProfileImageError(false);
  }, []);

  // FETCH ADMIN PROFILE
  const fetchAdminProfile = useCallback(async () => {
    try {
      const data = await apiRequest("/api/users/profile");

      if (data.user) {
        handleProfileImageChange(data.user.profile_image);
      }
    } catch (err) {
      console.error("Unable to load admin profile:", err.message);
    }
  }, [apiRequest, handleProfileImageChange]);

  // LOAD ADMIN PROFILE WHEN DASHBOARD OPENS
  useEffect(() => {
    fetchAdminProfile();
  }, [fetchAdminProfile]);

  // PROFILE IMAGE URL
  const profileImageUrl = profileImage
    ? `${API_BASE_URL}${profileImage}?v=${profileImageVersion}`
    : null;

  // OPEN IMAGE PICKER
  const openProfileImagePicker = () => {
    if (!imageUploading) {
      profileInputRef.current?.click();
    }
  };

  // UPLOAD PROFILE IMAGE
  const handleProfileImageUpload = async (event) => {
    const file = event.target.files?.[0];

    if (!file) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      alert("Please select a JPG, PNG, or WebP image.");
      event.target.value = "";
      return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      alert("Image size must not exceed 2 MB.");
      event.target.value = "";
      return;
    }

    try {
      setImageUploading(true);

      const imageData = await new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => resolve(reader.result);
        reader.onerror = () =>
          reject(new Error("Unable to read the selected image."));

        reader.readAsDataURL(file);
      });

      const response = await fetch(
        `${API_BASE_URL}/api/users/profile-image`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            image: imageData,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Image upload failed.");
      }

      let savedImage =
        data.profile_image ||
        data.user?.profile_image;

      if (!savedImage) {
        const profileData = await apiRequest("/api/users/profile");
        savedImage = profileData.user?.profile_image;
      }

      if (!savedImage) {
        throw new Error(
          "Image uploaded, but the server did not return its saved path."
        );
      }

      handleProfileImageChange(savedImage);

      alert("Profile picture updated successfully.");
    } catch (err) {
      alert(err.message);
    } finally {
      setImageUploading(false);

      if (profileInputRef.current) {
        profileInputRef.current.value = "";
      }
    }
  };

  // RENDER PROFILE AVATAR
  const renderAvatar = (className) => (
    <button
      type="button"
      className={`${className} clickable-avatar`}
      onClick={openProfileImagePicker}
      title="Click to upload or change profile picture"
      aria-label="Upload or change profile picture"
      disabled={imageUploading}
    >
      {profileImageUrl && !profileImageError ? (
        <img
          src={profileImageUrl}
          alt="Admin profile"
          className="admin-avatar-image"
          onError={() => setProfileImageError(true)}
        />
      ) : (
        (user?.full_name || "A").charAt(0).toUpperCase()
      )}
    </button>
  );

  // FETCH DASHBOARD STATISTICS
  const fetchAdminStats = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const data = await apiRequest("/api/admin/stats");

      setStats({
        total_students: Number(data.stats?.total_students || 0),
        total_instructors: Number(data.stats?.total_instructors || 0),
        total_courses: Number(data.stats?.total_courses || 0),
        total_assessments: Number(data.stats?.total_assessments || 0),
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiRequest]);

  // FETCH COURSE STATUS SUMMARY
  const fetchCourseStatusSummary = useCallback(async () => {
    try {
      setCourseStatusLoading(true);
      setCourseStatusError("");

      const data = await apiRequest("/api/admin/courses");

      setAllCourses(data.courses || []);
    } catch (err) {
      setCourseStatusError(err.message);
    } finally {
      setCourseStatusLoading(false);
    }
  }, [apiRequest]);

  // REFRESH DASHBOARD
  const refreshDashboard = useCallback(async () => {
    await Promise.all([
      fetchAdminStats(),
      fetchCourseStatusSummary(),
    ]);
  }, [fetchAdminStats, fetchCourseStatusSummary]);

  // INITIAL DASHBOARD LOADING
  useEffect(() => {
    refreshDashboard();
  }, [refreshDashboard]);

  // FETCH USERS
  const fetchUsers = useCallback(async () => {
    try {
      setUsersLoading(true);
      setUsersError("");

      const params = new URLSearchParams();

      if (search.trim()) {
        params.append("search", search.trim());
      }

      params.append("role", "all");
      params.append("status", statusFilter);

      const data = await apiRequest(
        `/api/admin/users?${params.toString()}`
      );

      setUsers(data.users || []);
    } catch (err) {
      setUsersError(err.message);
    } finally {
      setUsersLoading(false);
    }
  }, [apiRequest, search, statusFilter]);

  // LOAD USERS WHEN USER MANAGEMENT OPENS
  useEffect(() => {
    if (activePage === "users") {
      fetchUsers();
    }
  }, [activePage, fetchUsers]);

  // ACTIVATE OR DEACTIVATE USER
  const handleStatusChange = async (selectedUser) => {
    const newStatus = !selectedUser.is_active;
    const action = newStatus ? "activate" : "deactivate";

    const confirmed = window.confirm(
      `Are you sure you want to ${action} ${selectedUser.full_name}'s account?`
    );

    if (!confirmed) return;

    try {
      setUpdatingUserId(selectedUser.id);
      setUsersError("");

      const data = await apiRequest(
        `/api/admin/users/${selectedUser.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({
            is_active: newStatus,
          }),
        }
      );

      setUsers((previousUsers) =>
        previousUsers.map((item) =>
          item.id === selectedUser.id ? data.user : item
        )
      );

      await Promise.all([
        fetchAdminStats(),
        fetchCourseStatusSummary(),
      ]);

      if (
        (statusFilter === "active" && !newStatus) ||
        (statusFilter === "inactive" && newStatus)
      ) {
        await fetchUsers();
      }
    } catch (err) {
      setUsersError(err.message);
    } finally {
      setUpdatingUserId(null);
    }
  };

  // COURSE STATUS COUNTS
  const actualCourseStatusCounts = {
    draft: allCourses.filter(
      (course) => course.status === "draft"
    ).length,

    published: allCourses.filter(
      (course) => course.status === "published"
    ).length,

    archived: allCourses.filter(
      (course) => course.status === "archived"
    ).length,
  };

  // STATISTIC CARDS
  const statisticCards = [
    {
      title: "Total Students",
      value: stats.total_students,
      icon: "♙",
      color: "blue",
      description: "Registered students",
    },
    {
      title: "Total Instructors",
      value: stats.total_instructors,
      icon: "♧",
      color: "purple",
      description: "Registered instructors",
    },
    {
      title: "Total Courses",
      value: stats.total_courses,
      icon: "▤",
      color: "orange",
      description: "Courses in platform",
    },
    {
      title: "Total Assessments",
      value: stats.total_assessments,
      icon: "▣",
      color: "green",
      description: "Created assessments",
    },
  ];

  // PAGE HEADINGS
  const pageTitles = {
    dashboard: "Dashboard Overview",
    users: "User Management",
    courses: "Course Management",
    enrollments: "Enrollment Management",
    performance: "Performance Reports",
    assessments: "Assessment Reports",
    settings: "Settings",
  };

  return (
    <div
      className={`admin-layout ${
        theme === "dark" ? "admin-dark" : ""
      }`}
    >

      {/* HIDDEN PROFILE IMAGE INPUT */}
      <input
        ref={profileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleProfileImageUpload}
        style={{ display: "none" }}
      />

      {/* SIDEBAR */}
      <aside className="admin-sidebar">

        <div className="admin-brand">
          <div className="admin-logo">SL</div>

          <div>
            <h2>Learning Platform</h2>
            <span>Administration</span>
          </div>
        </div>

        {/* ADMIN PROFILE */}
        <div className="admin-profile">
          {renderAvatar("admin-avatar")}

          <div>
            <h4>{user?.full_name || "Administrator"}</h4>
            <span>Administrator</span>
          </div>
        </div>

        {/* NAVIGATION */}
        <nav className="admin-navigation">

          <p className="nav-heading">MAIN MENU</p>

          <button
            className={`nav-item ${
              activePage === "dashboard" ? "active" : ""
            }`}
            onClick={() => setActivePage("dashboard")}
          >
            <span>▦</span>
            Dashboard
          </button>

          <p className="nav-heading">MANAGEMENT</p>

          <button
            className={`nav-item ${
              activePage === "users" ? "active" : ""
            }`}
            onClick={() => setActivePage("users")}
          >
            <span>♙</span>
            User Management
          </button>

          <button
            className={`nav-item ${
              activePage === "courses" ? "active" : ""
            }`}
            onClick={() => setActivePage("courses")}
          >
            <span>▤</span>
            Course Management
          </button>

          <button
            className={`nav-item ${
              activePage === "enrollments" ? "active" : ""
            }`}
            onClick={() => setActivePage("enrollments")}
          >
            <span>▣</span>
            Enrollments
          </button>

          <p className="nav-heading">ANALYTICS</p>

          <button
            className={`nav-item ${
              activePage === "performance" ? "active" : ""
            }`}
            onClick={() => setActivePage("performance")}
          >
            <span>▥</span>
            Performance Reports
          </button>

          <button
            className={`nav-item ${
              activePage === "assessments" ? "active" : ""
            }`}
            onClick={() => setActivePage("assessments")}
          >
            <span>◷</span>
            Assessment Reports
          </button>

          <p className="nav-heading">SYSTEM</p>

          <button
            className={`nav-item ${
              activePage === "settings" ? "active" : ""
            }`}
            onClick={() => setActivePage("settings")}
          >
            <span>⚙</span>
            Settings
          </button>

        </nav>

        {/* LOGOUT */}
        <button className="admin-logout" onClick={onLogout}>
          ↪ Logout
        </button>

      </aside>

      {/* MAIN CONTENT */}
      <main className="admin-main">

        {/* HEADER */}
        <header className="admin-header">

          <div>
            <h1>{pageTitles[activePage] || "Admin Dashboard"}</h1>

            <p>
              Welcome back, {user?.full_name || "Administrator"}!
            </p>
          </div>

          <div className="admin-header-right">

            <span className="admin-status">
              Administrator
            </span>

            {renderAvatar("admin-avatar small")}

          </div>

        </header>

        {/* DASHBOARD PAGE */}
        {activePage === "dashboard" && (
          <>

            <section className="admin-welcome">

              <div>
                <h2>Welcome to your Admin Dashboard</h2>

                <p>
                  Manage users, courses and learning activities
                  from one central platform.
                </p>
              </div>

              <div className="welcome-icon">▦</div>

            </section>

            {/* STATISTICS */}
            <section className="admin-stats">

              {statisticCards.map((card) => (
                <div className="stat-card" key={card.title}>

                  <div className={`stat-icon ${card.color}`}>
                    {card.icon}
                  </div>

                  <div>
                    <p>{card.title}</p>

                    <h2>
                      {loading ? "..." : card.value}
                    </h2>

                    <span>{card.description}</span>
                  </div>

                </div>
              ))}

            </section>

            {error && (
              <div className="dashboard-error">
                {error}
              </div>
            )}

            {/* COURSE STATUS OVERVIEW */}
            <section className="admin-section">

              <h2>Course Status Overview</h2>

              <p className="section-description">
                Current distribution of courses across the platform.
              </p>

              {courseStatusError && (
                <div className="dashboard-error">
                  Unable to load course status: {courseStatusError}
                </div>
              )}

              <div className="admin-stats">

                <div className="stat-card">
                  <div className="stat-icon blue">▤</div>

                  <div>
                    <p>Draft Courses</p>
                    <h2>
                      {courseStatusLoading
                        ? "..."
                        : actualCourseStatusCounts.draft}
                    </h2>
                    <span>Courses being prepared</span>
                  </div>
                </div>

                <div className="stat-card">
                  <div className="stat-icon green">✓</div>

                  <div>
                    <p>Published Courses</p>
                    <h2>
                      {courseStatusLoading
                        ? "..."
                        : actualCourseStatusCounts.published}
                    </h2>
                    <span>Published courses</span>
                  </div>
                </div>

                <div className="stat-card">
                  <div className="stat-icon orange">◷</div>

                  <div>
                    <p>Archived Courses</p>
                    <h2>
                      {courseStatusLoading
                        ? "..."
                        : actualCourseStatusCounts.archived}
                    </h2>
                    <span>Archived courses</span>
                  </div>
                </div>

              </div>

            </section>

            {/* PLATFORM MANAGEMENT */}
            <section className="admin-section">

              <h2>Platform Management</h2>

              <p className="section-description">
                Quickly access the major platform management modules.
              </p>

              <div className="management-grid">

                <div
                  className="management-card clickable-card"
                  onClick={() => setActivePage("users")}
                >
                  <div className="management-icon">♙</div>
                  <h3>User Management</h3>
                  <p>Manage student and instructor accounts.</p>
                  <span>Open User Management →</span>
                </div>

                <div
                  className="management-card clickable-card"
                  onClick={() => setActivePage("courses")}
                >
                  <div className="management-icon">▤</div>
                  <h3>Course Management</h3>
                  <p>
                    Create courses, assign instructors and manage course status.
                  </p>
                  <span>Open Course Management →</span>
                </div>

                <div
                  className="management-card clickable-card"
                  onClick={() => setActivePage("enrollments")}
                >
                  <div className="management-icon">▣</div>
                  <h3>Enrollment Management</h3>
                  <p>View and manage student course enrollments.</p>
                  <span>Open Enrollments →</span>
                </div>

                <div
                  className="management-card clickable-card"
                  onClick={() => setActivePage("assessments")}
                >
                  <div className="management-icon">◷</div>
                  <h3>Assessment Management</h3>
                  <p>
                    Monitor assessments and student participation.
                  </p>
                  <span>Open Assessments →</span>
                </div>

              </div>

            </section>

          </>
        )}

        {/* USER MANAGEMENT PAGE */}
        {activePage === "users" && (

          <section className="admin-section user-management-section">

            <div className="user-management-heading">
              <div>
                <h2>Registered Users</h2>

                <p className="section-description">
                  View, search, filter and manage student and instructor accounts.
                </p>
              </div>
            </div>

            {/* SEARCH AND FILTERS */}
            <div className="user-filter-panel">

              <div className="user-search">
                <label htmlFor="userSearch">
                  Search users
                </label>

                <input
                  id="userSearch"
                  type="text"
                  placeholder="Search name, email or roll number..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>

              <div className="user-filter">
                <label htmlFor="statusFilter">
                  Account Status
                </label>

                <select
                  id="statusFilter"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">All Status</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

            </div>

            {usersError && (
              <div className="dashboard-error">
                {usersError}
              </div>
            )}

            {/* STUDENT MANAGEMENT */}
            <div className="admin-section">

              <h2>Student Management</h2>

              <p className="section-description">
                View and manage registered student accounts.
              </p>

              <div className="user-table-container">

                <table className="user-management-table">

                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Student Details</th>
                      <th>Roll Number</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>

                  <tbody>

                    {usersLoading ? (
                      <tr>
                        <td colSpan="5" className="table-message">
                          Loading students...
                        </td>
                      </tr>
                    ) : users.filter(
                      (item) => item.role === "student"
                    ).length === 0 ? (
                      <tr>
                        <td colSpan="5" className="table-message">
                          No students found.
                        </td>
                      </tr>
                    ) : (
                      users
                        .filter((item) => item.role === "student")
                        .map((item) => (
                          <tr key={item.id}>

                            <td>{item.id}</td>

                            <td>
                              <div className="user-details-cell">
                                <strong>{item.full_name}</strong>
                                <span>{item.email}</span>
                              </div>
                            </td>

                            <td>{item.roll_number || "—"}</td>

                            <td>
                              <span
                                className={`user-status ${
                                  item.is_active ? "active" : "inactive"
                                }`}
                              >
                                {item.is_active ? "Active" : "Inactive"}
                              </span>
                            </td>

                            <td>
                              <button
                                className={`user-action-btn ${
                                  item.is_active ? "deactivate" : "activate"
                                }`}
                                onClick={() => handleStatusChange(item)}
                                disabled={updatingUserId === item.id}
                              >
                                {updatingUserId === item.id
                                  ? "Updating..."
                                  : item.is_active
                                  ? "Deactivate"
                                  : "Activate"}
                              </button>
                            </td>

                          </tr>
                        ))
                    )}

                  </tbody>

                </table>

              </div>

              <div className="user-table-footer">
                Students: {
                  users.filter((item) => item.role === "student").length
                }
              </div>

            </div>

            {/* INSTRUCTOR MANAGEMENT */}
            <div className="admin-section">

              <h2>Instructor Management</h2>

              <p className="section-description">
                View and manage registered instructor accounts.
              </p>

              <div className="user-table-container">

                <table className="user-management-table">

                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Instructor Details</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>

                  <tbody>

                    {usersLoading ? (
                      <tr>
                        <td colSpan="4" className="table-message">
                          Loading instructors...
                        </td>
                      </tr>
                    ) : users.filter(
                      (item) => item.role === "instructor"
                    ).length === 0 ? (
                      <tr>
                        <td colSpan="4" className="table-message">
                          No instructors found.
                        </td>
                      </tr>
                    ) : (
                      users
                        .filter((item) => item.role === "instructor")
                        .map((item) => (
                          <tr key={item.id}>

                            <td>{item.id}</td>

                            <td>
                              <div className="user-details-cell">
                                <strong>{item.full_name}</strong>
                                <span>{item.email}</span>
                              </div>
                            </td>

                            <td>
                              <span
                                className={`user-status ${
                                  item.is_active ? "active" : "inactive"
                                }`}
                              >
                                {item.is_active ? "Active" : "Inactive"}
                              </span>
                            </td>

                            <td>
                              <button
                                className={`user-action-btn ${
                                  item.is_active ? "deactivate" : "activate"
                                }`}
                                onClick={() => handleStatusChange(item)}
                                disabled={updatingUserId === item.id}
                              >
                                {updatingUserId === item.id
                                  ? "Updating..."
                                  : item.is_active
                                  ? "Deactivate"
                                  : "Activate"}
                              </button>
                            </td>

                          </tr>
                        ))
                    )}

                  </tbody>

                </table>

              </div>

              <div className="user-table-footer">
                Instructors: {
                  users.filter((item) => item.role === "instructor").length
                }
              </div>

            </div>

          </section>
        )}

        {/* COURSE MANAGEMENT */}
        {activePage === "courses" && (
          <CourseManagement />
        )}

        {/* ENROLLMENT MANAGEMENT */}
        {activePage === "enrollments" && (
          <EnrollmentManagement />
        )}

        {/* PERFORMANCE REPORTS */}
        {activePage === "performance" && (
          <PerformanceReports />
        )}

        {/* SETTINGS */}
        {activePage === "settings" && (
          <AdminSettings
            user={user}
            onAppearanceChange={handleAppearanceChange}
          />
        )}

        {/* ASSESSMENT REPORTS */}
        {activePage === "assessments" && (
          <AdminAssessmentReports />
        )}

      </main>

    </div>
  );
}

export default AdminDashboard;
