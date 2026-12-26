import { API_BASE_URL } from "../config";

import { useEffect, useState } from "react";
import "./StudentBrowseCourses.css";

const API_URL = API_BASE_URL;

function StudentBrowseCourses({ onEnrollmentSuccess }) {
    const [courses, setCourses] = useState([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [enrollingId, setEnrollingId] = useState(null);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const fetchCourses = async (searchValue = "") => {
        try {
            setLoading(true);
            setError("");

            const token = localStorage.getItem("token");

            const response = await fetch(
                `${API_URL}/student/available-courses?search=${encodeURIComponent(searchValue)}`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to load courses.");
            }

            setCourses(data.courses || []);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchCourses();
    }, []);

    const handleEnroll = async (courseId) => {
        try {
            setEnrollingId(courseId);
            setError("");
            setMessage("");

            const token = localStorage.getItem("token");

            const response = await fetch(
                `${API_URL}/student/enrollments`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        course_id: courseId
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Enrollment failed.");
            }

            setMessage(data.message);

            // Refresh the available course list
            await fetchCourses(search);

            // Refresh dashboard and My Courses data
            if (onEnrollmentSuccess) {
                onEnrollmentSuccess();
            }

        } catch (err) {
            setError(err.message);
        } finally {
            setEnrollingId(null);
        }
    };

    const handleSearch = (event) => {
        const value = event.target.value;
        setSearch(value);
        fetchCourses(value);
    };

    return (
        <div className="student-browse-page">

            <div className="browse-heading">
                <div>
                    <h2>Browse Courses</h2>
                    <p>
                        Explore available courses and enroll to start learning.
                    </p>
                </div>

                <span className="browse-count">
                    {courses.length} Available Courses
                </span>
            </div>

            <div className="browse-search">
                <span>⌕</span>
                <input
                    type="text"
                    placeholder="Search courses, categories or instructors..."
                    value={search}
                    onChange={handleSearch}
                />
            </div>

            {message && (
                <div className="browse-success">
                    {message}
                </div>
            )}

            {error && (
                <div className="browse-error">
                    {error}
                </div>
            )}

            {loading ? (
                <div className="browse-empty">
                    Loading available courses...
                </div>
            ) : courses.length === 0 ? (
                <div className="browse-empty">
                    <div className="browse-empty-icon">▤</div>
                    <h3>No courses available</h3>
                    <p>
                        There are no new courses matching your search.
                    </p>
                </div>
            ) : (
                <div className="browse-course-grid">

                    {courses.map((course) => (
                        <div
                            className="browse-course-card"
                            key={course.course_id}
                        >
                            <div className="browse-course-banner">
                                <span>COURSE</span>
                                <span className="browse-course-icon">▤</span>
                            </div>

                            <div className="browse-course-body">

                                <span className="browse-category">
                                    {course.category_name || "General"}
                                </span>

                                <h3>{course.title}</h3>

                                <p className="browse-description">
                                    {course.description ||
                                        "Explore this course and develop new skills."}
                                </p>

                                <div className="browse-instructor">
                                    <span className="instructor-avatar">
                                        {course.instructor_name
                                            ? course.instructor_name.charAt(0).toUpperCase()
                                            : "I"}
                                    </span>

                                    <div>
                                        <small>Instructor</small>
                                        <strong>
                                            {course.instructor_name || "Not assigned"}
                                        </strong>
                                    </div>
                                </div>

                                <div className="browse-course-footer">
                                    <span className="published-label">
                                        Published
                                    </span>

                                    <button
                                        type="button"
                                        onClick={() => handleEnroll(course.course_id)}
                                        disabled={enrollingId !== null}
                                    >
                                        {enrollingId === course.course_id
                                            ? "Enrolling..."
                                            : "Enroll Now →"}
                                    </button>
                                </div>

                            </div>
                        </div>
                    ))}

                </div>
            )}

        </div>
    );
}

export default StudentBrowseCourses;
