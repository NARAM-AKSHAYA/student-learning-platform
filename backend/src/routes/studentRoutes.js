
const { pool } = require("../config/database");

const {
    authenticateUser,
    authorizeRoles
} = require("../middleware/authMiddleware");

const runMiddleware = require("../utils/runMiddleware");

// Send JSON response
const sendJson = (res, statusCode, data) => {
    if (res.writableEnded || res.destroyed) return;

    res.writeHead(statusCode, {
        "Content-Type": "application/json"
    });

    res.end(JSON.stringify(data));
};

// Authenticate and authorize student
const authorizeStudent = async (req, res) => {
    const authenticated = await runMiddleware(
        req,
        res,
        authenticateUser
    );

    if (!authenticated) return false;

    const authorized = await runMiddleware(
        req,
        res,
        authorizeRoles("student")
    );

    if (!authorized) return false;

    return !res.writableEnded;
};

const handleStudentRoutes = async (req, res, pathname) => {

    const studentPaths = [
        "/api/student/courses",
        "/api/student/available-courses",
        "/api/student/enrollments"
    ];

    if (!studentPaths.includes(pathname)) {
        return false;
    }

    console.log("[STUDENT ROUTE] Reached:", req.method, pathname);

    try {
        const authorized = await authorizeStudent(req, res);

        if (!authorized) {
            console.log("[STUDENT ROUTE] Authorization failed");
            return true;
        }

        const studentId = req.user.id;

        console.log("[STUDENT ROUTE] Authenticated student:", studentId);

        // -----------------------------------------------
        // GET /api/student/courses
        // -----------------------------------------------

        if (
            req.method === "GET" &&
            pathname === "/api/student/courses"
        ) {
            const url = new URL(
                req.url,
                `http://${req.headers.host || "localhost"}`
            );

            const search = url.searchParams.get("search") || "";

            const result = await pool.query(
                `
                    SELECT
                        c.id AS course_id,
                        c.title,
                        c.description,
                        c.status AS course_status,
                        cc.name AS category_name,
                        u.id AS instructor_id,
                        u.full_name AS instructor_name,
                        u.email AS instructor_email,
                        ce.enrolled_at,
                        ce.status AS enrollment_status
                    FROM course_enrollments ce
                    INNER JOIN courses c
                        ON ce.course_id = c.id
                    LEFT JOIN course_categories cc
                        ON c.category_id = cc.id
                    LEFT JOIN users u
                        ON c.instructor_id = u.id
                    WHERE
                        ce.student_id = $1
                        AND ce.status = 'active'
                        AND c.status IN ('active', 'published')
                        AND (
                            c.title ILIKE $2
                            OR COALESCE(c.description, '') ILIKE $2
                            OR COALESCE(cc.name, '') ILIKE $2
                        )
                    ORDER BY ce.enrolled_at DESC
                `,
                [studentId, `%${search}%`]
            );

            sendJson(res, 200, {
                success: true,
                message: "Student courses retrieved successfully.",
                total: result.rows.length,
                courses: result.rows
            });

            return true;
        }

        // -----------------------------------------------
        // GET /api/student/available-courses
        // -----------------------------------------------

        if (
            req.method === "GET" &&
            pathname === "/api/student/available-courses"
        ) {
            const url = new URL(
                req.url,
                `http://${req.headers.host || "localhost"}`
            );

            const search = url.searchParams.get("search") || "";

            const result = await pool.query(
                `
                    SELECT
                        c.id AS course_id,
                        c.title,
                        c.description,
                        c.status AS course_status,
                        cc.name AS category_name,
                        u.id AS instructor_id,
                        u.full_name AS instructor_name,
                        u.email AS instructor_email
                    FROM courses c
                    LEFT JOIN course_categories cc
                        ON c.category_id = cc.id
                    LEFT JOIN users u
                        ON c.instructor_id = u.id
                    WHERE
                        c.status IN ('active', 'published')
                        AND NOT EXISTS (
                            SELECT 1
                            FROM course_enrollments ce
                            WHERE
                                ce.course_id = c.id
                                AND ce.student_id = $1
                                AND ce.status = 'active'
                        )
                        AND (
                            c.title ILIKE $2
                            OR COALESCE(c.description, '') ILIKE $2
                            OR COALESCE(cc.name, '') ILIKE $2
                            OR COALESCE(u.full_name, '') ILIKE $2
                        )
                    ORDER BY c.created_at DESC
                `,
                [studentId, `%${search}%`]
            );

            sendJson(res, 200, {
                success: true,
                message: "Available courses retrieved successfully.",
                total: result.rows.length,
                courses: result.rows
            });

            return true;
        }

        // -----------------------------------------------
        // POST /api/student/enrollments
        // -----------------------------------------------

        if (
            req.method === "POST" &&
            pathname === "/api/student/enrollments"
        ) {
            console.log("[ENROLLMENT] POST handler reached");
            console.log("[ENROLLMENT] Student ID:", studentId);

            // IMPORTANT:
            // server.js has already parsed the request body.
            // Do not read the request stream again.
            const body = req.body || {};

            console.log("[ENROLLMENT] Request body:", body);

            const courseId = Number(body.course_id);

            console.log("[ENROLLMENT] Course ID:", courseId);

            if (
                !Number.isInteger(courseId) ||
                courseId <= 0
            ) {
                sendJson(res, 400, {
                    success: false,
                    message: "Please provide a valid course ID."
                });

                return true;
            }

            // Check whether the course exists and is published
            console.log("[ENROLLMENT] Checking course");

            const courseResult = await pool.query(
                `
                    SELECT id, title
                    FROM courses
                    WHERE id = $1
                    AND status IN ('active', 'published')
                `,
                [courseId]
            );

            console.log(
                "[ENROLLMENT] Course result:",
                courseResult.rows
            );

            if (courseResult.rows.length === 0) {
                sendJson(res, 404, {
                    success: false,
                    message: "This course is unavailable for enrollment."
                });

                return true;
            }

            // Check existing enrollment
            console.log("[ENROLLMENT] Checking existing enrollment");

            const enrollmentResult = await pool.query(
                `
                    SELECT id, status
                    FROM course_enrollments
                    WHERE student_id = $1
                    AND course_id = $2
                    LIMIT 1
                `,
                [studentId, courseId]
            );

            console.log(
                "[ENROLLMENT] Existing enrollment:",
                enrollmentResult.rows
            );

            if (enrollmentResult.rows.length > 0) {
                const existingEnrollment = enrollmentResult.rows[0];

                if (existingEnrollment.status === "active") {
                    sendJson(res, 409, {
                        success: false,
                        message: "You are already enrolled in this course."
                    });

                    return true;
                }

                // Reactivate an inactive enrollment
                console.log("[ENROLLMENT] Reactivating enrollment");

                await pool.query(
                    `
                        UPDATE course_enrollments
                        SET
                            status = 'active',
                            enrolled_at = CURRENT_TIMESTAMP
                        WHERE id = $1
                    `,
                    [existingEnrollment.id]
                );

            } else {
                // Create a new enrollment
                console.log("[ENROLLMENT] Creating enrollment");

                await pool.query(
                    `
                        INSERT INTO course_enrollments (
                            student_id,
                            course_id,
                            enrolled_at,
                            status
                        )
                        VALUES ($1, $2, CURRENT_TIMESTAMP, 'active')
                    `,
                    [studentId, courseId]
                );
            }

            console.log("[ENROLLMENT] Enrollment saved successfully");

            sendJson(res, 201, {
                success: true,
                message: "You have successfully enrolled in this course.",
                course: {
                    course_id: courseResult.rows[0].id,
                    title: courseResult.rows[0].title
                }
            });

            return true;
        }

        return false;

    } catch (error) {
        console.error("[STUDENT ROUTE ERROR]", error);

        if (error.code === "23505") {
            sendJson(res, 409, {
                success: false,
                message: "You are already enrolled in this course."
            });

            return true;
        }

        sendJson(res, 500, {
            success: false,
            message: "Failed to process student request.",
            error: error.message
        });

        return true;
    }
};

module.exports = { handleStudentRoutes };
