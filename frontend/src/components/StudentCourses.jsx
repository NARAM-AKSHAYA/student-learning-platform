
import "./StudentCourses.css";

function StudentCourses({ courses = [], loading = false, error = "" }) {
    if (loading) {
        return (
            <section className="student-courses-page">
                <div className="student-courses-heading">
                    <div>
                        <h2>My Courses</h2>
                        <p>View and continue learning in your enrolled courses.</p>
                    </div>
                </div>

                <div className="student-courses-message">
                    Loading your courses...
                </div>
            </section>
        );
    }

    if (error) {
        return (
            <section className="student-courses-page">
                <div className="student-courses-heading">
                    <div>
                        <h2>My Courses</h2>
                        <p>View and continue learning in your enrolled courses.</p>
                    </div>
                </div>

                <div className="student-courses-message student-courses-error">
                    {error}
                </div>
            </section>
        );
    }

    return (
        <section className="student-courses-page">
            <div className="student-courses-heading">
                <div>
                    <h2>My Courses</h2>
                    <p>View and continue learning in your enrolled courses.</p>
                </div>

                <div className="student-courses-count">
                    {courses.length} {courses.length === 1 ? "Course" : "Courses"}
                </div>
            </div>

            {courses.length === 0 ? (
                <div className="student-courses-empty">
                    <div className="student-courses-empty-icon">▤</div>
                    <h3>No courses enrolled yet</h3>
                    <p>
                        You are not enrolled in any active courses yet.
                        Once you are enrolled, your courses will appear here.
                    </p>
                </div>
            ) : (
                <div className="student-courses-grid">
                    {courses.map((course, index) => {
                        const courseId = course.course_id ?? course.id ?? index;
                        const title = course.title || course.course_title || "Untitled Course";
                        const description =
                            course.description || "No course description is available.";
                        const category =
                            course.category_name || course.category || "General";
                        const instructor =
                            course.instructor_name || course.instructor || "Not assigned";
                        const status = course.enrollment_status || course.status || "Active";

                        return (
                            <article className="student-course-card" key={courseId}>
                                <div className="student-course-card-top">
                                    <div className="student-course-icon">▤</div>
                                    <span className="student-course-status">
                                        {String(status).toLowerCase()}
                                    </span>
                                </div>

                                <div className="student-course-card-content">
                                    <span className="student-course-category">
                                        {category}
                                    </span>

                                    <h3>{title}</h3>

                                    <p className="student-course-description">
                                        {description}
                                    </p>

                                    <div className="student-course-instructor">
                                        <span className="student-course-instructor-icon">
                                            👤
                                        </span>
                                        <span>
                                            Instructor: <strong>{instructor}</strong>
                                        </span>
                                    </div>
                                </div>

                                <div className="student-course-card-footer">
                                    <span>Enrolled course</span>
                                    <span className="student-course-arrow">→</span>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}
        </section>
    );
}

export default StudentCourses;
