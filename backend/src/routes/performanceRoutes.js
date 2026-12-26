const { pool } = require("../config/database");

const {
    authenticateUser,
    authorizeRoles
} = require("../middleware/authMiddleware");

const runMiddleware = require("../utils/runMiddleware");

const sendResponse = (res, status, data) => {
    return res.writeHead(status, {
        "Content-Type": "application/json"
    }).end(JSON.stringify(data));
};

const numberValue = (value) => Number(value || 0);

const handlePerformanceRoutes = async (req, res, pathname) => {
    const isAdminRoute =
        pathname === "/api/admin/performance" ||
        pathname.startsWith("/api/admin/performance/");

    const isInstructorRoute =
        pathname === "/api/instructor/performance" ||
        pathname.startsWith("/api/instructor/performance/");

    const isStudentRoute =
        pathname === "/api/student/performance" ||
        pathname.startsWith("/api/student/performance/");

    if (!isAdminRoute && !isInstructorRoute && !isStudentRoute) {
        return false;
    }

    const authenticated = await runMiddleware(
        req,
        res,
        authenticateUser
    );

    if (!authenticated) return true;

    const role = isAdminRoute
        ? "admin"
        : isInstructorRoute
            ? "instructor"
            : "student";

    const authorized = await runMiddleware(
        req,
        res,
        authorizeRoles(role)
    );

    if (!authorized) return true;

    try {
        // =====================================================
        // STUDENT PERFORMANCE
        // GET /api/student/performance
        // =====================================================

        if (
            isStudentRoute &&
            req.method === "GET" &&
            pathname === "/api/student/performance"
        ) {
            const studentId = req.user.id;

            // Get the student's active course enrollments.
            const coursesResult = await pool.query(
                `
                SELECT
                    c.id AS course_id,
                    c.title AS course_title,
                    COUNT(DISTINCT ar.attempt_id)
                        FILTER (
                            WHERE ar.attempt_id IS NOT NULL
                            AND ar.published_at IS NOT NULL
                        ) AS completed_assessments,
                    COALESCE(
                        ROUND(
                            AVG(ar.percentage)
                            FILTER (
                                WHERE ar.attempt_id IS NOT NULL
                                AND ar.published_at IS NOT NULL
                            ),
                            2
                        ),
                        0
                    ) AS average_percentage

                FROM course_enrollments ce

                INNER JOIN courses c
                    ON c.id = ce.course_id

                LEFT JOIN assessments a
                    ON a.course_id = c.id

                LEFT JOIN assessment_attempts aa
                    ON aa.assessment_id = a.id
                    AND aa.student_id = ce.student_id
                    AND aa.status IN ('submitted', 'auto_submitted')

                LEFT JOIN assessment_results ar
                    ON ar.attempt_id = aa.id
                    AND ar.published_at IS NOT NULL

                WHERE
                    ce.student_id = $1
                    AND ce.status = 'active'

                GROUP BY c.id, c.title

                ORDER BY c.title ASC
                `,
                [studentId]
            );

            // Get only released assessment results.
            const assessmentsResult = await pool.query(
                `
                SELECT
                    a.id AS assessment_id,
                    a.title AS assessment_title,
                    c.title AS course_title,
                    ar.obtained_marks,
                    ar.total_marks,
                    ar.percentage,
                    ar.result_status,
                    aa.status AS attempt_status,
                    ar.published_at

                FROM assessment_attempts aa

                INNER JOIN assessments a
                    ON a.id = aa.assessment_id

                INNER JOIN courses c
                    ON c.id = a.course_id

                INNER JOIN assessment_results ar
                    ON ar.attempt_id = aa.id

                INNER JOIN course_enrollments ce
                    ON ce.course_id = c.id
                    AND ce.student_id = aa.student_id
                    AND ce.status = 'active'

                WHERE
                    aa.student_id = $1
                    AND aa.status IN ('submitted', 'auto_submitted')
                    AND ar.published_at IS NOT NULL

                ORDER BY ar.published_at DESC
                `,
                [studentId]
            );

            // Calculate overview using released results only.
            const overviewResult = await pool.query(
                `
                SELECT
                    COUNT(DISTINCT ar.attempt_id) AS completed_assessments,

                    COALESCE(
                        ROUND(AVG(ar.percentage), 2),
                        0
                    ) AS average_percentage,

                    COUNT(DISTINCT ar.attempt_id)
                        FILTER (
                            WHERE LOWER(COALESCE(ar.result_status, '')) = 'passed'
                        ) AS passed_assessments

                FROM assessment_attempts aa

                INNER JOIN assessments a
                    ON a.id = aa.assessment_id

                INNER JOIN course_enrollments ce
                    ON ce.course_id = a.course_id
                    AND ce.student_id = aa.student_id
                    AND ce.status = 'active'

                INNER JOIN assessment_results ar
                    ON ar.attempt_id = aa.id

                WHERE
                    aa.student_id = $1
                    AND aa.status IN ('submitted', 'auto_submitted')
                    AND ar.published_at IS NOT NULL
                `,
                [studentId]
            );

            const overview = overviewResult.rows[0];

            return sendResponse(res, 200, {
                success: true,
                message: "Student performance retrieved successfully",

                overview: {
                    average_percentage: numberValue(
                        overview.average_percentage
                    ),
                    completed_assessments: numberValue(
                        overview.completed_assessments
                    ),
                    enrolled_courses: coursesResult.rows.length,
                    passed_assessments: numberValue(
                        overview.passed_assessments
                    )
                },

                assessments: assessmentsResult.rows.map(item => ({
                    ...item,
                    obtained_marks: numberValue(item.obtained_marks),
                    total_marks: numberValue(item.total_marks),
                    percentage: numberValue(item.percentage)
                })),

                courses: coursesResult.rows.map(course => ({
                    ...course,
                    course_id: numberValue(course.course_id),
                    completed_assessments: numberValue(
                        course.completed_assessments
                    ),
                    average_percentage: numberValue(
                        course.average_percentage
                    )
                }))
            });
        }

        // =====================================================
        // ADMIN PERFORMANCE ROUTES
        // =====================================================

        if (isAdminRoute) {
            if (
                req.method === "GET" &&
                pathname === "/api/admin/performance/overview"
            ) {
                const result = await pool.query(`
                    SELECT
                        (SELECT COUNT(*)
                         FROM users
                         WHERE role = 'student') AS total_students,

                        (SELECT COUNT(DISTINCT student_id)
                         FROM topic_performance) AS students_with_performance,

                        (SELECT COUNT(*)
                         FROM courses) AS total_courses,

                        (SELECT COUNT(*)
                         FROM course_enrollments
                         WHERE status = 'active') AS active_enrollments,

                        (SELECT COALESCE(
                            ROUND(AVG(score_percentage), 2), 0
                         )
                         FROM topic_performance) AS average_score,

                        (SELECT COUNT(*)
                         FROM student_activity) AS total_activities,

                        (SELECT COUNT(*)
                         FROM (
                             SELECT student_id
                             FROM topic_performance
                             GROUP BY student_id
                             HAVING AVG(score_percentage) < 50
                         ) low_students) AS students_needing_improvement,

                        (SELECT COUNT(*)
                         FROM (
                             SELECT student_id
                             FROM topic_performance
                             GROUP BY student_id
                             HAVING AVG(score_percentage) >= 80
                         ) high_students) AS high_performing_students
                `);

                const stats = result.rows[0];

                return sendResponse(res, 200, {
                    success: true,
                    message: "Performance overview retrieved successfully",
                    stats: {
                        total_students: numberValue(stats.total_students),
                        students_with_performance: numberValue(stats.students_with_performance),
                        total_courses: numberValue(stats.total_courses),
                        active_enrollments: numberValue(stats.active_enrollments),
                        average_score: numberValue(stats.average_score),
                        total_activities: numberValue(stats.total_activities),
                        students_needing_improvement: numberValue(stats.students_needing_improvement),
                        high_performing_students: numberValue(stats.high_performing_students)
                    }
                });
            }

            if (
                req.method === "GET" &&
                pathname === "/api/admin/performance/courses"
            ) {
                const result = await pool.query(`
                    SELECT
                        c.id AS course_id,
                        c.title AS course_title,
                        c.status AS course_status,

                        COUNT(DISTINCT ce.student_id)
                            FILTER (WHERE ce.status = 'active')
                            AS enrolled_students,

                        COUNT(DISTINCT ct.id) AS total_topics,

                        COALESCE(p.average_score, 0) AS average_score,
                        COALESCE(p.total_questions, 0) AS total_questions,
                        COALESCE(p.correct_answers, 0) AS correct_answers

                    FROM courses c

                    LEFT JOIN course_enrollments ce
                        ON ce.course_id = c.id

                    LEFT JOIN course_topics ct
                        ON ct.course_id = c.id

                    LEFT JOIN (
                        SELECT
                            course_id,
                            ROUND(AVG(score_percentage), 2) AS average_score,
                            SUM(total_questions) AS total_questions,
                            SUM(correct_answers) AS correct_answers
                        FROM topic_performance
                        GROUP BY course_id
                    ) p ON p.course_id = c.id

                    GROUP BY
                        c.id, c.title, c.status,
                        p.average_score, p.total_questions,
                        p.correct_answers

                    ORDER BY c.id ASC
                `);

                return sendResponse(res, 200, {
                    success: true,
                    message: "Course performance reports retrieved successfully",
                    total: result.rows.length,
                    courses: result.rows.map(course => ({
                        ...course,
                        enrolled_students: numberValue(course.enrolled_students),
                        total_topics: numberValue(course.total_topics),
                        average_score: numberValue(course.average_score),
                        total_questions: numberValue(course.total_questions),
                        correct_answers: numberValue(course.correct_answers)
                    }))
                });
            }

            if (
                req.method === "GET" &&
                pathname === "/api/admin/performance/topics"
            ) {
                const result = await pool.query(`
                    SELECT
                        ct.id AS topic_id,
                        ct.topic_name,
                        ct.course_id,
                        c.title AS course_title,
                        COUNT(DISTINCT tp.student_id) AS students_attempted,
                        COALESCE(ROUND(AVG(tp.score_percentage), 2), 0) AS average_score,
                        COALESCE(SUM(tp.total_questions), 0) AS total_questions,
                        COALESCE(SUM(tp.correct_answers), 0) AS correct_answers

                    FROM course_topics ct

                    INNER JOIN courses c
                        ON c.id = ct.course_id

                    LEFT JOIN topic_performance tp
                        ON tp.topic_id = ct.id
                        AND tp.course_id = ct.course_id

                    GROUP BY
                        ct.id, ct.topic_name, ct.course_id, c.title

                    ORDER BY c.title ASC, ct.topic_name ASC
                `);

                return sendResponse(res, 200, {
                    success: true,
                    message: "Topic performance reports retrieved successfully",
                    total: result.rows.length,
                    topics: result.rows.map(topic => ({
                        ...topic,
                        students_attempted: numberValue(topic.students_attempted),
                        average_score: numberValue(topic.average_score),
                        total_questions: numberValue(topic.total_questions),
                        correct_answers: numberValue(topic.correct_answers)
                    }))
                });
            }

            if (
                pathname === "/api/admin/performance/students" ||
                pathname.startsWith("/api/admin/performance/students/")
            ) {
                return sendResponse(res, 403, {
                    success: false,
                    message: "Individual student performance is available only to the assigned instructor."
                });
            }

            return sendResponse(res, 404, {
                success: false,
                message: "Admin performance API route not found"
            });
        }

        // =====================================================
        // INSTRUCTOR PERFORMANCE ROUTES
        // =====================================================

        if (isInstructorRoute) {
            if (
                req.method === "GET" &&
                pathname === "/api/instructor/performance/overview"
            ) {
                const result = await pool.query(`
                    SELECT
                        COUNT(DISTINCT ce.student_id)
                            FILTER (WHERE ce.status = 'active') AS total_students,

                        COUNT(DISTINCT c.id) AS total_courses,
                        COUNT(DISTINCT a.id) AS total_assessments,

                        COUNT(DISTINCT aa.id)
                            FILTER (WHERE aa.submitted_at IS NOT NULL)
                            AS completed_attempts,

                        COUNT(DISTINCT ar.attempt_id) AS evaluated_attempts,

                        COALESCE(ROUND(AVG(ar.percentage), 2), 0) AS average_score,

                        COUNT(DISTINCT ar.attempt_id)
                            FILTER (WHERE ar.percentage < 50)
                            AS low_performance_attempts,

                        COUNT(DISTINCT ar.attempt_id)
                            FILTER (WHERE ar.percentage >= 80)
                            AS high_performance_attempts

                    FROM courses c

                    LEFT JOIN course_enrollments ce
                        ON ce.course_id = c.id

                    LEFT JOIN assessments a
                        ON a.course_id = c.id
                        AND a.instructor_id = $1

                    LEFT JOIN assessment_attempts aa
                        ON aa.assessment_id = a.id

                    LEFT JOIN assessment_results ar
                        ON ar.attempt_id = aa.id

                    WHERE c.instructor_id = $1
                `, [req.user.id]);

                const stats = result.rows[0];

                return sendResponse(res, 200, {
                    success: true,
                    message: "Instructor performance overview retrieved successfully",
                    stats: {
                        total_students: numberValue(stats.total_students),
                        total_courses: numberValue(stats.total_courses),
                        total_assessments: numberValue(stats.total_assessments),
                        completed_attempts: numberValue(stats.completed_attempts),
                        evaluated_attempts: numberValue(stats.evaluated_attempts),
                        average_score: numberValue(stats.average_score),
                        low_performance_attempts: numberValue(stats.low_performance_attempts),
                        high_performance_attempts: numberValue(stats.high_performance_attempts)
                    }
                });
            }

            if (
                req.method === "GET" &&
                pathname === "/api/instructor/performance/courses"
            ) {
                const result = await pool.query(`
                    SELECT
                        c.id AS course_id,
                        c.title AS course_title,
                        c.status AS course_status,

                        COUNT(DISTINCT ce.student_id)
                            FILTER (WHERE ce.status = 'active') AS enrolled_students,

                        COUNT(DISTINCT ct.id) AS total_topics,
                        COUNT(DISTINCT a.id) AS total_assessments,

                        COUNT(DISTINCT aa.id)
                            FILTER (WHERE aa.submitted_at IS NOT NULL) AS completed_attempts,

                        COALESCE(ROUND(AVG(ar.percentage), 2), 0) AS average_score,

                        COUNT(DISTINCT ar.attempt_id)
                            FILTER (WHERE ar.percentage < 50) AS low_performance_attempts

                    FROM courses c

                    LEFT JOIN course_enrollments ce
                        ON ce.course_id = c.id

                    LEFT JOIN course_topics ct
                        ON ct.course_id = c.id

                    LEFT JOIN assessments a
                        ON a.course_id = c.id
                        AND a.instructor_id = $1

                    LEFT JOIN assessment_attempts aa
                        ON aa.assessment_id = a.id

                    LEFT JOIN assessment_results ar
                        ON ar.attempt_id = aa.id

                    WHERE c.instructor_id = $1

                    GROUP BY c.id, c.title, c.status
                    ORDER BY c.title ASC
                `, [req.user.id]);

                return sendResponse(res, 200, {
                    success: true,
                    message: "Instructor course performance retrieved successfully",
                    total: result.rows.length,
                    courses: result.rows.map(course => ({
                        ...course,
                        enrolled_students: numberValue(course.enrolled_students),
                        total_topics: numberValue(course.total_topics),
                        total_assessments: numberValue(course.total_assessments),
                        completed_attempts: numberValue(course.completed_attempts),
                        average_score: numberValue(course.average_score),
                        low_performance_attempts: numberValue(course.low_performance_attempts)
                    }))
                });
            }

            if (
                req.method === "GET" &&
                pathname === "/api/instructor/performance/students"
            ) {
                const url = new URL(req.url, "http://localhost:5000");
                const search = (url.searchParams.get("search") || "").trim();

                const result = await pool.query(`
                    SELECT
                        u.id AS student_id,
                        u.full_name AS student_name,
                        u.email AS student_email,
                        u.roll_number,

                        COUNT(DISTINCT c.id) AS enrolled_courses,
                        COUNT(DISTINCT ar.attempt_id) AS evaluated_attempts,

                        COALESCE(ROUND(AVG(ar.percentage), 2), 0) AS average_score,

                        COUNT(DISTINCT ar.attempt_id)
                            FILTER (WHERE ar.percentage < 50) AS low_performance_attempts,

                        MAX(ar.published_at) AS last_result_date

                    FROM users u

                    INNER JOIN course_enrollments ce
                        ON ce.student_id = u.id
                        AND ce.status = 'active'

                    INNER JOIN courses c
                        ON c.id = ce.course_id
                        AND c.instructor_id = $1

                    LEFT JOIN assessments a
                        ON a.course_id = c.id
                        AND a.instructor_id = $1

                    LEFT JOIN assessment_attempts aa
                        ON aa.assessment_id = a.id
                        AND aa.student_id = u.id

                    LEFT JOIN assessment_results ar
                        ON ar.attempt_id = aa.id

                    WHERE
                        u.role = 'student'
                        AND (
                            $2 = ''
                            OR u.full_name ILIKE $3
                            OR u.email ILIKE $3
                            OR COALESCE(u.roll_number, '') ILIKE $3
                        )

                    GROUP BY u.id, u.full_name, u.email, u.roll_number
                    ORDER BY u.full_name ASC
                `, [req.user.id, search, `%${search}%`]);

                return sendResponse(res, 200, {
                    success: true,
                    message: "Instructor student performance retrieved successfully",
                    total: result.rows.length,
                    students: result.rows.map(student => ({
                        ...student,
                        enrolled_courses: numberValue(student.enrolled_courses),
                        evaluated_attempts: numberValue(student.evaluated_attempts),
                        average_score: numberValue(student.average_score),
                        low_performance_attempts: numberValue(student.low_performance_attempts)
                    }))
                });
            }

            // Individual student performance route.
            const studentMatch = pathname.match(
                /^\/api\/instructor\/performance\/students\/(\d+)$/
            );

            if (req.method === "GET" && studentMatch) {
                const studentId = Number(studentMatch[1]);

                const studentResult = await pool.query(`
                    SELECT DISTINCT
                        u.id AS student_id,
                        u.full_name AS student_name,
                        u.email AS student_email,
                        u.roll_number,
                        u.created_at

                    FROM users u

                    INNER JOIN course_enrollments ce
                        ON ce.student_id = u.id

                    INNER JOIN courses c
                        ON c.id = ce.course_id

                    WHERE
                        u.id = $1
                        AND u.role = 'student'
                        AND c.instructor_id = $2

                    LIMIT 1
                `, [studentId, req.user.id]);

                if (studentResult.rowCount === 0) {
                    return sendResponse(res, 404, {
                        success: false,
                        message: "Student not found in your assigned courses."
                    });
                }

                const enrollmentResult = await pool.query(`
                    SELECT
                        ce.id AS enrollment_id,
                        ce.course_id,
                        c.title AS course_title,
                        ce.status AS enrollment_status,
                        ce.enrolled_at

                    FROM course_enrollments ce

                    INNER JOIN courses c
                        ON c.id = ce.course_id

                    WHERE
                        ce.student_id = $1
                        AND c.instructor_id = $2

                    ORDER BY ce.enrolled_at DESC
                `, [studentId, req.user.id]);

                const assessmentResult = await pool.query(`
                    SELECT
                        aa.id AS attempt_id,
                        a.id AS assessment_id,
                        a.title AS assessment_title,
                        c.id AS course_id,
                        c.title AS course_title,
                        aa.started_at,
                        aa.expires_at,
                        aa.submitted_at,
                        aa.status AS attempt_status,
                        ar.total_marks,
                        ar.obtained_marks,
                        ar.percentage,
                        ar.result_status,
                        ar.published_at

                    FROM assessment_attempts aa

                    INNER JOIN assessments a
                        ON a.id = aa.assessment_id

                    INNER JOIN courses c
                        ON c.id = a.course_id

                    LEFT JOIN assessment_results ar
                        ON ar.attempt_id = aa.id

                    WHERE
                        aa.student_id = $1
                        AND a.instructor_id = $2
                        AND c.instructor_id = $2

                    ORDER BY aa.started_at DESC
                `, [studentId, req.user.id]);

                const topicResult = await pool.query(`
                    SELECT
                        tp.id AS performance_id,
                        tp.course_id,
                        c.title AS course_title,
                        tp.topic_id,
                        ct.topic_name,
                        tp.total_questions,
                        tp.correct_answers,
                        tp.score_percentage,
                        tp.last_updated

                    FROM topic_performance tp

                    INNER JOIN courses c
                        ON c.id = tp.course_id

                    LEFT JOIN course_topics ct
                        ON ct.id = tp.topic_id
                        AND ct.course_id = tp.course_id

                    WHERE
                        tp.student_id = $1
                        AND c.instructor_id = $2

                    ORDER BY c.title ASC, ct.topic_name ASC
                `, [studentId, req.user.id]);

                const answerResult = await pool.query(`
                    SELECT
                        aa.id AS attempt_id,
                        a.title AS assessment_title,
                        q.id AS question_id,
                        q.question_text,
                        q.question_type,
                        q.option_a,
                        q.option_b,
                        q.option_c,
                        q.option_d,
                        sa.selected_option,
                        sa.is_correct,
                        sa.marks_awarded,
                        q.correct_option,
                        q.correct_answer,
                        q.explanation,
                        sa.answered_at

                    FROM student_answers sa

                    INNER JOIN assessment_attempts aa
                        ON aa.id = sa.attempt_id

                    INNER JOIN assessments a
                        ON a.id = aa.assessment_id

                    INNER JOIN courses c
                        ON c.id = a.course_id

                    INNER JOIN questions q
                        ON q.id = sa.question_id

                    WHERE
                        aa.student_id = $1
                        AND a.instructor_id = $2
                        AND c.instructor_id = $2

                    ORDER BY sa.answered_at DESC
                    LIMIT 100
                `, [studentId, req.user.id]);

                const activityResult = await pool.query(`
                    SELECT
                        sa.id,
                        sa.course_id,
                        c.title AS course_title,
                        sa.activity_type,
                        sa.activity_details,
                        sa.created_at

                    FROM student_activity sa

                    INNER JOIN courses c
                        ON c.id = sa.course_id

                    WHERE
                        sa.student_id = $1
                        AND c.instructor_id = $2

                    ORDER BY sa.created_at DESC
                    LIMIT 20
                `, [studentId, req.user.id]);

                const summaryResult = await pool.query(`
                    SELECT
                        COUNT(DISTINCT aa.id) AS total_attempts,
                        COUNT(DISTINCT ar.attempt_id) AS evaluated_attempts,
                        COALESCE(SUM(ar.total_marks), 0) AS total_marks,
                        COALESCE(SUM(ar.obtained_marks), 0) AS obtained_marks,
                        COALESCE(ROUND(AVG(ar.percentage), 2), 0) AS average_score,

                        COUNT(DISTINCT ar.attempt_id)
                            FILTER (WHERE ar.percentage < 50) AS low_performance_attempts

                    FROM assessment_attempts aa

                    INNER JOIN assessments a
                        ON a.id = aa.assessment_id

                    INNER JOIN courses c
                        ON c.id = a.course_id

                    LEFT JOIN assessment_results ar
                        ON ar.attempt_id = aa.id

                    WHERE
                        aa.student_id = $1
                        AND a.instructor_id = $2
                        AND c.instructor_id = $2
                `, [studentId, req.user.id]);

                const summary = summaryResult.rows[0];

                return sendResponse(res, 200, {
                    success: true,
                    message: "Individual student performance retrieved successfully",
                    student: studentResult.rows[0],

                    summary: {
                        total_attempts: numberValue(summary.total_attempts),
                        evaluated_attempts: numberValue(summary.evaluated_attempts),
                        total_marks: numberValue(summary.total_marks),
                        obtained_marks: numberValue(summary.obtained_marks),
                        average_score: numberValue(summary.average_score),
                        low_performance_attempts: numberValue(summary.low_performance_attempts)
                    },

                    enrollments: enrollmentResult.rows,

                    assessment_performance: assessmentResult.rows.map(item => ({
                        ...item,
                        total_marks: item.total_marks === null
                            ? null
                            : numberValue(item.total_marks),
                        obtained_marks: item.obtained_marks === null
                            ? null
                            : numberValue(item.obtained_marks),
                        percentage: item.percentage === null
                            ? null
                            : numberValue(item.percentage)
                    })),

                    topic_performance: topicResult.rows.map(topic => ({
                        ...topic,
                        total_questions: numberValue(topic.total_questions),
                        correct_answers: numberValue(topic.correct_answers),
                        score_percentage: numberValue(topic.score_percentage)
                    })),

                    answers: answerResult.rows.map(answer => ({
                        ...answer,
                        marks_awarded: answer.marks_awarded === null
                            ? null
                            : numberValue(answer.marks_awarded)
                    })),

                    recent_activities: activityResult.rows
                });
            }

            return sendResponse(res, 404, {
                success: false,
                message: "Instructor performance API route not found"
            });
        }

        return sendResponse(res, 404, {
            success: false,
            message: "Student performance API route not found"
        });

    } catch (error) {
        console.error("Performance reports error:", error);

        return sendResponse(res, 500, {
            success: false,
            message: "Unable to process performance report request",
            error: process.env.NODE_ENV === "development"
                ? error.message
                : undefined
        });
    }
};

module.exports = {
    handlePerformanceRoutes
};