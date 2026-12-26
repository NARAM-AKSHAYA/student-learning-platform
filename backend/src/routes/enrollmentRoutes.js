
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

const handleEnrollmentRoutes = async (req, res, pathname) => {

    // INSTRUCTOR: VIEW STUDENTS ENROLLED IN ASSIGNED COURSES
    if (
        req.method === "GET" &&
        pathname === "/api/instructor/students"
    ) {
        const authenticated = await runMiddleware(
            req, res, authenticateUser
        );
        if (!authenticated) return true;

        const authorized = await runMiddleware(
            req, res, authorizeRoles("instructor")
        );
        if (!authorized) return true;

        try {
            const instructorId = req.user.id;

            const url = new URL(req.url, "http://localhost:5000");
            const search = (url.searchParams.get("search") || "").trim();

            const values = [instructorId];
            let searchCondition = "";

            if (search) {
                values.push(`%${search}%`);

                searchCondition = `
                    AND (
                        u.full_name ILIKE $2
                        OR u.email ILIKE $2
                        OR COALESCE(u.roll_number, '') ILIKE $2
                        OR c.title ILIKE $2
                    )
                `;
            }

            // GET STUDENT ENROLLMENT DETAILS
            const studentsResult = await pool.query(`
                SELECT
                    ce.id AS enrollment_id,
                    ce.student_id,
                    u.full_name AS student_name,
                    u.email AS student_email,
                    u.roll_number,
                    ce.course_id,
                    c.title AS course_title,
                    ce.status AS enrollment_status,
                    ce.enrolled_at
                FROM course_enrollments ce
                INNER JOIN courses c
                    ON ce.course_id = c.id
                INNER JOIN users u
                    ON ce.student_id = u.id
                WHERE c.instructor_id = $1
                ${searchCondition}
                ORDER BY u.full_name ASC, c.title ASC
            `, values);

            // COUNT UNIQUE STUDENTS
            const countResult = await pool.query(`
                SELECT
                    COUNT(DISTINCT ce.student_id) AS total_students,
                    COUNT(*) AS total_enrollments,
                    COUNT(DISTINCT ce.student_id)
                        FILTER (WHERE ce.status = 'active')
                        AS active_students
                FROM course_enrollments ce
                INNER JOIN courses c
                    ON ce.course_id = c.id
                INNER JOIN users u
                    ON ce.student_id = u.id
                WHERE c.instructor_id = $1
                ${searchCondition}
            `, values);

            return sendResponse(res, 200, {
                success: true,
                message: "Instructor students retrieved successfully",
                stats: {
                    total_students: Number(
                        countResult.rows[0].total_students
                    ),
                    active_students: Number(
                        countResult.rows[0].active_students
                    ),
                    total_enrollments: Number(
                        countResult.rows[0].total_enrollments
                    )
                },
                students: studentsResult.rows
            });

        } catch (error) {
            console.error(
                "Instructor students error:",
                error.message
            );

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to retrieve instructor students"
            });
        }
    }


    // ADMIN AUTHENTICATION FOR ALL ENROLLMENT ROUTES
    const isEnrollmentRoute =
        pathname === "/api/admin/enrollments" ||
        pathname.startsWith("/api/admin/enrollments/");

    if (!isEnrollmentRoute) return false;

    const authenticated = await runMiddleware(
        req, res, authenticateUser
    );
    if (!authenticated) return true;

    const authorized = await runMiddleware(
        req, res, authorizeRoles("admin")
    );
    if (!authorized) return true;

    try {

        // 1. ENROLLMENT STATISTICS
        if (
            req.method === "GET" &&
            pathname === "/api/admin/enrollments/stats"
        ) {
            const result = await pool.query(`
                SELECT
                    COUNT(*) AS total_enrollments,
                    COUNT(*) FILTER (
                        WHERE status = 'active'
                    ) AS active_enrollments,
                    COUNT(*) FILTER (
                        WHERE status = 'inactive'
                    ) AS inactive_enrollments
                FROM course_enrollments
            `);

            return sendResponse(res, 200, {
                success: true,
                message: "Enrollment statistics retrieved successfully",
                stats: {
                    total_enrollments: Number(result.rows[0].total_enrollments),
                    active_enrollments: Number(result.rows[0].active_enrollments),
                    inactive_enrollments: Number(result.rows[0].inactive_enrollments)
                }
            });
        }

        // 2. VIEW, SEARCH AND FILTER ENROLLMENTS
        if (
            req.method === "GET" &&
            pathname === "/api/admin/enrollments"
        ) {
            const url = new URL(req.url, "http://localhost:5000");

            const search = (url.searchParams.get("search") || "").trim();
            const status = (url.searchParams.get("status") || "all").toLowerCase();

            if (!["all", "active", "inactive"].includes(status)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Invalid enrollment status filter"
                });
            }

            const conditions = [];
            const values = [];

            if (status !== "all") {
                values.push(status);
                conditions.push(`ce.status = $${values.length}`);
            }

            if (search) {
                values.push(`%${search}%`);
                conditions.push(`
                    (
                        u.full_name ILIKE $${values.length}
                        OR u.email ILIKE $${values.length}
                        OR COALESCE(u.roll_number, '') ILIKE $${values.length}
                        OR c.title ILIKE $${values.length}
                    )
                `);
            }

            const whereClause = conditions.length
                ? `WHERE ${conditions.join(" AND ")}`
                : "";

            const result = await pool.query(`
                SELECT
                    ce.id,
                    ce.student_id,
                    u.full_name AS student_name,
                    u.email AS student_email,
                    u.roll_number,
                    ce.course_id,
                    c.title AS course_title,
                    c.status AS course_status,
                    ce.status AS enrollment_status,
                    ce.enrolled_at
                FROM course_enrollments ce
                INNER JOIN users u
                    ON ce.student_id = u.id
                INNER JOIN courses c
                    ON ce.course_id = c.id
                ${whereClause}
                ORDER BY ce.id ASC
            `, values);

            return sendResponse(res, 200, {
                success: true,
                message: "Enrollments retrieved successfully",
                total: result.rows.length,
                enrollments: result.rows
            });
        }

        // 3. VIEW INDIVIDUAL ENROLLMENT DETAILS
        const enrollmentMatch = pathname.match(
            /^\/api\/admin\/enrollments\/(\d+)$/
        );

        if (req.method === "GET" && enrollmentMatch) {

            const enrollmentId = Number(enrollmentMatch[1]);

            const result = await pool.query(`
                SELECT
                    ce.id,
                    ce.student_id,
                    u.full_name AS student_name,
                    u.email AS student_email,
                    u.roll_number,
                    ce.course_id,
                    c.title AS course_title,
                    c.description AS course_description,
                    c.status AS course_status,
                    ce.status AS enrollment_status,
                    ce.enrolled_at
                FROM course_enrollments ce
                INNER JOIN users u
                    ON ce.student_id = u.id
                INNER JOIN courses c
                    ON ce.course_id = c.id
                WHERE ce.id = $1
            `, [enrollmentId]);

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Enrollment not found"
                });
            }

            return sendResponse(res, 200, {
                success: true,
                message: "Enrollment details retrieved successfully",
                enrollment: result.rows[0]
            });
        }

        // 4. ACTIVATE OR DEACTIVATE ENROLLMENT
        const statusMatch = pathname.match(
            /^\/api\/admin\/enrollments\/(\d+)\/status$/
        );

        if (req.method === "PATCH" && statusMatch) {

            const enrollmentId = Number(statusMatch[1]);
            const { status } = req.body;

            if (!["active", "inactive"].includes(status)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Enrollment status must be active or inactive"
                });
            }

            const result = await pool.query(`
                UPDATE course_enrollments
                SET status = $1
                WHERE id = $2
                RETURNING id, student_id, course_id, status, enrolled_at
            `, [status, enrollmentId]);

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Enrollment not found"
                });
            }

            return sendResponse(res, 200, {
                success: true,
                message: `Enrollment ${status === "active" ? "activated" : "deactivated"} successfully`,
                enrollment: result.rows[0]
            });
        }

        return sendResponse(res, 404, {
            success: false,
            message: "Enrollment API route not found"
        });

    } catch (error) {

        console.error("Enrollment management error:", error.message);

        return sendResponse(res, 500, {
            success: false,
            message: "Unable to process enrollment management request"
        });
    }
};

module.exports = {
    handleEnrollmentRoutes
};
