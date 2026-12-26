import { API_ORIGIN } from "../config";

import { useEffect, useRef, useState } from "react";
import "./InstructorDashboard.css";
import LearningMaterials from "./LearningMaterials";
import AIQuestionGenerator from "./AIQuestionGenerator";
import InstructorAssessments from "./InstructorAssessments";
import InstructorPerformance from "./InstructorPerformance";
import InstructorSettings from "./InstructorSettings";

const API_URL = API_ORIGIN;

function InstructorDashboard({ user, onLogout }) {
  const [activeSection, setActiveSection] = useState("dashboard");

  // APPEARANCE PREFERENCES
  const [appearancePreferences, setAppearancePreferences] = useState({
    theme: "light"
  });

  // PROFILE IMAGE
  const [profileImage, setProfileImage] = useState(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [profileImageError, setProfileImageError] = useState("");

  // DASHBOARD STATISTICS
  const [stats, setStats] = useState({
    total_courses: 0,
    total_students: 0,
    total_assessments: 0,
    total_materials: 0
  });

  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState("");

  // MY COURSES
  const [courses, setCourses] = useState([]);
  const [coursesLoading, setCoursesLoading] = useState(false);
  const [coursesError, setCoursesError] = useState("");
  const [courseSearch, setCourseSearch] = useState("");

  // INSTRUCTOR STUDENTS
  const [students, setStudents] = useState([]);

  const [studentStats, setStudentStats] = useState({
    total_students: 0,
    active_students: 0,
    total_enrollments: 0
  });

  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentsError, setStudentsError] = useState("");
  const [studentSearch, setStudentSearch] = useState("");

  const profileInputRef = useRef(null);

  // SIDEBAR MENU
  const menuItems = [
    { id: "dashboard", label: "Dashboard", icon: "📊" },
    { id: "courses", label: "My Courses", icon: "📚" },
    { id: "students", label: "Students", icon: "👨‍🎓" },
    { id: "materials", label: "Learning Materials", icon: "📖" },
    { id: "ai-generator", label: "AI Question Generator", icon: "🤖" },
    { id: "assessments", label: "Assessments", icon: "📝" },
    { id: "performance", label: "Student Performance", icon: "📈" },
    { id: "settings", label: "Settings", icon: "⚙️" }
  ];

  // PAGE TITLES AND DESCRIPTIONS
  const pageInfo = {
    dashboard: {
      title: "Dashboard Overview",
      description: "Track your teaching activities and course statistics."
    },
    courses: {
      title: "My Courses",
      description: "View and manage the courses assigned to you."
    },
    students: {
      title: "Enrolled Students",
      description: "View and monitor students enrolled in your courses."
    },
    materials: {
      title: "Learning Materials",
      description: "Upload and manage your course learning resources."
    },
    "ai-generator": {
      title: "AI Question Generator",
      description: "Generate questions to support your teaching activities."
    },
    assessments: {
      title: "Manage Assessments",
      description: "Create and manage assessments for your courses."
    },
    performance: {
      title: "Student Performance Overview",
      description: "Monitor student progress and academic performance."
    },
    settings: {
      title: "Account Settings",
      description: "Manage your instructor account and preferences."
    }
  };

  const currentPage = pageInfo[activeSection] || pageInfo.dashboard;

  // AUTHORIZATION TOKEN
  const getAuthHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem("token")}`
  });

  // UPDATE APPEARANCE PREFERENCES
  const handleAppearanceChange = (preferences) => {
    setAppearancePreferences({
      theme: preferences?.theme === "dark" ? "dark" : "light"
    });
  };

  // LOAD SAVED APPEARANCE PREFERENCES
  useEffect(() => {
    const loadAppearancePreferences = async () => {
      try {
        const response = await fetch(
          `${API_URL}/api/instructor/settings`,
          {
            headers: getAuthHeaders()
          }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to load appearance preferences."
          );
        }

        handleAppearanceChange(
          data.settings?.appearance_preferences || {}
        );

      } catch (error) {
        console.error("Appearance preferences error:", error);
      }
    };

    loadAppearancePreferences();
  }, []);

  // LOAD INSTRUCTOR PROFILE
  const fetchInstructorProfile = async () => {
    try {
      const response = await fetch(
        `${API_URL}/api/users/profile`,
        {
          headers: getAuthHeaders()
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Unable to load profile."
        );
      }

      setProfileImage(data.user.profile_image || null);

    } catch (error) {
      console.error("Profile loading error:", error.message);
    }
  };

  useEffect(() => {
    fetchInstructorProfile();
  }, []);

  // LOAD DASHBOARD STATISTICS
  useEffect(() => {
    const fetchInstructorStats = async () => {
      try {
        const response = await fetch(
          `${API_URL}/api/instructor/stats`,
          {
            headers: getAuthHeaders()
          }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Failed to load instructor statistics."
          );
        }

        setStats(data.stats);

      } catch (error) {
        console.error("Instructor stats error:", error);
        setStatsError(error.message);

      } finally {
        setStatsLoading(false);
      }
    };

    fetchInstructorStats();
  }, []);

  // LOAD INSTRUCTOR COURSES
  // Courses are loaded for Dashboard graphs and My Courses page.
  useEffect(() => {
    if (
      activeSection !== "courses" &&
      activeSection !== "dashboard"
    ) {
      return;
    }

    const controller = new AbortController();

    const fetchInstructorCourses = async () => {
      try {
        setCoursesLoading(true);
        setCoursesError("");

        const response = await fetch(
          `${API_URL}/api/instructor/courses?search=${encodeURIComponent(courseSearch)}`,
          {
            headers: getAuthHeaders(),
            signal: controller.signal
          }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to retrieve courses."
          );
        }

        setCourses(data.courses || []);

      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Instructor courses error:", error);
          setCoursesError(error.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setCoursesLoading(false);
        }
      }
    };

    fetchInstructorCourses();

    return () => controller.abort();
  }, [activeSection, courseSearch]);

  // LOAD INSTRUCTOR STUDENTS
  useEffect(() => {
    if (activeSection !== "students") return;

    const controller = new AbortController();

    const fetchInstructorStudents = async () => {
      try {
        setStudentsLoading(true);
        setStudentsError("");

        const response = await fetch(
          `${API_URL}/api/instructor/students?search=${encodeURIComponent(studentSearch)}`,
          {
            headers: getAuthHeaders(),
            signal: controller.signal
          }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to retrieve students."
          );
        }

        setStudents(data.students || []);

        setStudentStats(data.stats || {
          total_students: 0,
          active_students: 0,
          total_enrollments: 0
        });

      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Instructor students error:", error);
          setStudentsError(error.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setStudentsLoading(false);
        }
      }
    };

    fetchInstructorStudents();

    return () => controller.abort();
  }, [activeSection, studentSearch]);

  // OPEN FILE PICKER
  const handleAvatarClick = () => {
    if (!imageUploading) {
      profileInputRef.current?.click();
    }
  };

  // UPLOAD PROFILE IMAGE
  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];

    if (!file) return;

    setProfileImageError("");

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
      setProfileImageError(
        "Please select a JPG, PNG or WebP image."
      );
      e.target.value = "";
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setProfileImageError(
        "Image size must not exceed 2 MB."
      );
      e.target.value = "";
      return;
    }

    const reader = new FileReader();

    reader.onload = async () => {
      try {
        setImageUploading(true);

        const response = await fetch(
          `${API_URL}/api/users/profile-image`,
          {
            method: "POST",
            headers: {
              ...getAuthHeaders(),
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              image: reader.result
            })
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message || "Image upload failed."
          );
        }

        setProfileImage(data.user.profile_image);

      } catch (error) {
        setProfileImageError(error.message);

      } finally {
        setImageUploading(false);
        e.target.value = "";
      }
    };

    reader.onerror = () => {
      setProfileImageError("Unable to read selected image.");
      setImageUploading(false);
      e.target.value = "";
    };

    reader.readAsDataURL(file);
  };

  // REMOVE PROFILE IMAGE
  const handleRemoveImage = async () => {
    if (!profileImage || imageUploading) return;

    try {
      setImageUploading(true);
      setProfileImageError("");

      const response = await fetch(
        `${API_URL}/api/users/profile-image`,
        {
          method: "DELETE",
          headers: getAuthHeaders()
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Unable to remove image."
        );
      }

      setProfileImage(null);

    } catch (error) {
      setProfileImageError(error.message);

    } finally {
      setImageUploading(false);
    }
  };

  // PROFILE IMAGE URL
  const profileImageUrl = profileImage
    ? `${API_URL}${profileImage}`
    : null;

  // RENDER
  return (
    <div
      className="instructor-layout"
      data-theme={appearancePreferences.theme}
    >

      {/* SIDEBAR */}
      <aside className="instructor-sidebar">

        <div className="instructor-brand">
          <h2>SLP</h2>
          <span>Instructor Portal</span>
        </div>

        {/* SIDEBAR PROFILE */}
        <div className="instructor-sidebar-profile">

          <button
            type="button"
            className="instructor-avatar instructor-sidebar-avatar"
            onClick={handleAvatarClick}
            disabled={imageUploading}
            title="Change profile picture"
          >
            {profileImageUrl ? (
              <img
                src={profileImageUrl}
                alt="Instructor profile"
                className="instructor-profile-image"
              />
            ) : (
              user?.full_name?.charAt(0).toUpperCase()
            )}
          </button>

          <div className="instructor-sidebar-user">
            <strong>{user?.full_name}</strong>
            <span>Instructor</span>
          </div>

        </div>

        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          ref={profileInputRef}
          onChange={handleImageUpload}
          hidden
        />

        <p className="instructor-image-hint">
          Click your avatar to change photo
        </p>

        {/* NAVIGATION */}
        <nav className="instructor-nav">

          {menuItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={
                activeSection === item.id
                  ? "instructor-nav-item active"
                  : "instructor-nav-item"
              }
              onClick={() => setActiveSection(item.id)}
              title={item.label}
            >
              <span className="instructor-nav-icon">
                {item.icon}
              </span>

              <span className="instructor-nav-label">
                {item.label}
              </span>
            </button>
          ))}

        </nav>

        {/* LOGOUT */}
        <button
          type="button"
          className="instructor-logout"
          onClick={onLogout}
          title="Logout"
        >
          <span className="instructor-logout-icon">↪</span>
          <span className="instructor-logout-label">Logout</span>
        </button>

      </aside>

      {/* MAIN CONTENT */}
      <main className="instructor-main">

        {/* COMMON HEADER */}
        <header className="instructor-header">

          <div>
            <h2>Instructor Workspace</h2>
            <p>Welcome back! Manage your teaching activities.</p>
          </div>

          <div className="instructor-user">

            <div className="instructor-user-details">
              <strong>{user?.full_name}</strong>
              <span>Instructor</span>
            </div>

            <button
              type="button"
              className="instructor-avatar instructor-header-avatar"
              onClick={handleAvatarClick}
              disabled={imageUploading}
              title="Change profile picture"
            >
              {profileImageUrl ? (
                <img
                  src={profileImageUrl}
                  alt="Instructor profile"
                  className="instructor-profile-image"
                />
              ) : (
                user?.full_name?.charAt(0).toUpperCase()
              )}
            </button>

          </div>

        </header>

        {/* PAGE CONTENT */}
        <section className="instructor-content">

          {profileImageError && (
            <div className="instructor-image-error">
              {profileImageError}
            </div>
          )}

          {imageUploading && (
            <p className="instructor-upload-status">
              Uploading profile picture...
            </p>
          )}

          {/* DASHBOARD OVERVIEW */}
          {activeSection === "dashboard" && (
            <div>

              <h1>{currentPage.title}</h1>
              <p>{currentPage.description}</p>

              {/* DASHBOARD STATISTICS */}
              <div className="instructor-stat-grid">

                <div className="instructor-stat-card">
                  <span>Total Courses</span>
                  <h2>
                    {statsLoading ? "..." : stats.total_courses}
                  </h2>
                </div>

                <div className="instructor-stat-card">
                  <span>Total Students</span>
                  <h2>
                    {statsLoading ? "..." : stats.total_students}
                  </h2>
                </div>

                <div className="instructor-stat-card">
                  <span>Assessments</span>
                  <h2>
                    {statsLoading ? "..." : stats.total_assessments}
                  </h2>
                </div>

                <div className="instructor-stat-card">
                  <span>Learning Materials</span>
                  <h2>
                    {statsLoading ? "..." : stats.total_materials}
                  </h2>
                </div>

              </div>

              {statsError && (
                <p className="instructor-image-error">
                  {statsError}
                </p>
              )}

              {/* COURSE-WISE ENROLLMENT GRAPH */}
              <div className="instructor-dashboard-charts">

                <div className="instructor-chart-card">
                  <h2>Course-wise Student Enrollment</h2>
                  <p>Number of students enrolled in each course.</p>

                  {statsLoading || coursesLoading ? (
                    <p>Loading chart...</p>
                  ) : coursesError ? (
                    <p className="instructor-image-error">
                      {coursesError}
                    </p>
                  ) : courses.length === 0 ? (
                    <p>No course data available.</p>
                  ) : (
                    <div className="instructor-bar-chart">
                      {courses.map((course) => {
                        const count =
                          Number(course.total_students) || 0;

                        const maxCount = Math.max(
                          ...courses.map(
                            (item) =>
                              Number(item.total_students) || 0
                          ),
                          1
                        );

                        return (
                          <div
                            className="instructor-bar-row"
                            key={course.id}
                          >
                            <span className="instructor-bar-label">
                              {course.title}
                            </span>

                            <div className="instructor-bar-track">
                              <div
                                className="instructor-bar-fill"
                                style={{
                                  width: `${(count / maxCount) * 100}%`
                                }}
                              />
                            </div>

                            <strong>{count}</strong>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* TEACHING ACTIVITY GRAPH */}
                <div className="instructor-chart-card">
                  <h2>Teaching Activity Overview</h2>
                  <p>
                    Summary of your teaching resources and activities.
                  </p>

                  {statsLoading ? (
                    <p>Loading chart...</p>
                  ) : (
                    <div className="instructor-activity-chart">
                      {[
                        {
                          label: "Courses",
                          value: Number(stats.total_courses) || 0
                        },
                        {
                          label: "Students",
                          value: Number(stats.total_students) || 0
                        },
                        {
                          label: "Assessments",
                          value: Number(stats.total_assessments) || 0
                        },
                        {
                          label: "Learning Materials",
                          value: Number(stats.total_materials) || 0
                        }
                      ].map((item) => {
                        const maximum = Math.max(
                          Number(stats.total_courses) || 0,
                          Number(stats.total_students) || 0,
                          Number(stats.total_assessments) || 0,
                          Number(stats.total_materials) || 0,
                          1
                        );

                        return (
                          <div
                            className="instructor-activity-item"
                            key={item.label}
                          >
                            <div className="instructor-activity-info">
                              <span>{item.label}</span>
                              <strong>{item.value}</strong>
                            </div>

                            <div className="instructor-activity-track">
                              <div
                                className="instructor-activity-fill"
                                style={{
                                  width: `${(item.value / maximum) * 100}%`
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

              </div>

              {/* REMOVE PROFILE IMAGE */}
              {profileImage && (
                <button
                  type="button"
                  className="instructor-remove-image"
                  onClick={handleRemoveImage}
                  disabled={imageUploading}
                >
                  Remove Profile Picture
                </button>
              )}

            </div>
          )}

          {/* MY COURSES */}
          {activeSection === "courses" && (
            <div className="instructor-courses">

              <div className="instructor-courses-heading">
                <div>
                  <h1>{currentPage.title}</h1>
                  <p>{currentPage.description}</p>
                </div>

                <span className="instructor-course-count">
                  {courses.length} Courses
                </span>
              </div>

              <div className="instructor-course-search">
                <input
                  type="text"
                  placeholder="Search courses by title or description..."
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                />
              </div>

              {coursesLoading && (
                <div className="instructor-course-message">
                  Loading your courses...
                </div>
              )}

              {!coursesLoading && coursesError && (
                <div className="instructor-course-error">
                  {coursesError}
                </div>
              )}

              {!coursesLoading &&
                !coursesError &&
                courses.length === 0 && (
                  <div className="instructor-course-empty">
                    <h2>No Courses Found</h2>
                    <p>
                      {courseSearch
                        ? "Try searching with a different keyword."
                        : "You have not been assigned any courses yet."}
                    </p>
                  </div>
                )}

              {!coursesLoading &&
                !coursesError &&
                courses.length > 0 && (
                  <div className="instructor-course-grid">

                    {courses.map((course) => (
                      <div
                        className="instructor-course-card"
                        key={course.id}
                      >

                        <div className="instructor-course-card-top">
                          <span className="instructor-course-icon">
                            📚
                          </span>

                          <span
                            className={`instructor-course-status ${course.status}`}
                          >
                            {course.status}
                          </span>
                        </div>

                        <h2>{course.title}</h2>

                        <p className="instructor-course-description">
                          {course.description ||
                            "No course description available."}
                        </p>

                        <div className="instructor-course-category">
                          <span>Category</span>
                          <strong>
                            {course.category_name || "Uncategorized"}
                          </strong>
                        </div>

                        <div className="instructor-course-footer">

                          <div>
                            <strong>{course.total_students}</strong>
                            <span>Active Students</span>
                          </div>

                          <div>
                            <strong>
                              {course.created_at
                                ? new Date(
                                    course.created_at
                                  ).toLocaleDateString()
                                : "Not available"}
                            </strong>
                            <span>Created On</span>
                          </div>

                        </div>

                      </div>
                    ))}

                  </div>
                )}

            </div>
          )}

          {/* STUDENTS */}
          {activeSection === "students" && (
            <div className="instructor-students">

              <div className="instructor-students-heading">
                <div>
                  <h1>{currentPage.title}</h1>
                  <p>{currentPage.description}</p>
                </div>
              </div>

              <div className="instructor-student-stats">

                <div className="instructor-student-stat-card">
                  <span>Total Students</span>
                  <h2>
                    {studentsLoading
                      ? "..."
                      : studentStats.total_students}
                  </h2>
                </div>

                <div className="instructor-student-stat-card">
                  <span>Active Students</span>
                  <h2>
                    {studentsLoading
                      ? "..."
                      : studentStats.active_students}
                  </h2>
                </div>

                <div className="instructor-student-stat-card">
                  <span>Total Enrollments</span>
                  <h2>
                    {studentsLoading
                      ? "..."
                      : studentStats.total_enrollments}
                  </h2>
                </div>

              </div>

              <div className="instructor-student-search">
                <input
                  type="text"
                  placeholder="Search by student name, email, roll number or course..."
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                />
              </div>

              {studentsLoading && (
                <div className="instructor-student-message">
                  Loading students...
                </div>
              )}

              {!studentsLoading && studentsError && (
                <div className="instructor-student-error">
                  {studentsError}
                </div>
              )}

              {!studentsLoading &&
                !studentsError &&
                students.length === 0 && (
                  <div className="instructor-student-empty">
                    <h2>No Students Found</h2>
                    <p>
                      {studentSearch
                        ? "Try searching with a different keyword."
                        : "No students are currently enrolled in your courses."}
                    </p>
                  </div>
                )}

              {!studentsLoading &&
                !studentsError &&
                students.length > 0 && (
                  <div className="instructor-student-table-container">

                    <table className="instructor-student-table">

                      <thead>
                        <tr>
                          <th>Student</th>
                          <th>Roll Number</th>
                          <th>Course</th>
                          <th>Enrollment Date</th>
                          <th>Status</th>
                        </tr>
                      </thead>

                      <tbody>
                        {students.map((student) => (
                          <tr key={student.enrollment_id}>

                            <td>
                              <div className="instructor-student-info">

                                <div className="instructor-student-avatar">
                                  {student.student_name
                                    ?.charAt(0).toUpperCase()}
                                </div>

                                <div>
                                  <strong>
                                    {student.student_name}
                                  </strong>
                                  <span>
                                    {student.student_email}
                                  </span>
                                </div>

                              </div>
                            </td>

                            <td>
                              {student.roll_number || "Not available"}
                            </td>

                            <td>{student.course_title}</td>

                            <td>
                              {student.enrolled_at
                                ? new Date(
                                    student.enrolled_at
                                  ).toLocaleDateString()
                                : "Not available"}
                            </td>

                            <td>
                              <span
                                className={`instructor-student-status ${student.enrollment_status}`}
                              >
                                {student.enrollment_status}
                              </span>
                            </td>

                          </tr>
                        ))}
                      </tbody>

                    </table>

                  </div>
                )}

            </div>
          )}

          {/* LEARNING MATERIALS */}
          {activeSection === "materials" && (
            <LearningMaterials />
          )}

          {/* AI QUESTION GENERATOR */}
          {activeSection === "ai-generator" && (
            <AIQuestionGenerator />
          )}

          {/* ASSESSMENT MANAGEMENT */}
          {activeSection === "assessments" && (
            <InstructorAssessments />
          )}

          {/* STUDENT PERFORMANCE */}
          {activeSection === "performance" && (
            <InstructorPerformance />
          )}

          {/* INSTRUCTOR SETTINGS */}
          {activeSection === "settings" && (
            <InstructorSettings
              user={user}
              onLogout={onLogout}
              onAppearanceChange={handleAppearanceChange}
            />
          )}

          {/* OTHER MODULES */}
          {activeSection !== "dashboard" &&
            activeSection !== "courses" &&
            activeSection !== "students" &&
            activeSection !== "materials" &&
            activeSection !== "ai-generator" &&
            activeSection !== "assessments" &&
            activeSection !== "performance" &&
            activeSection !== "settings" && (
              <div className="instructor-placeholder">
                <h1>{currentPage.title}</h1>
                <p>{currentPage.description}</p>
                <p>This module will be implemented in the next steps.</p>
              </div>
            )}

        </section>

      </main>

    </div>
  );
}

export default InstructorDashboard;
