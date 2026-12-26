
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

const handleCourseRoutes = async (req, res, pathname) => {
    console.log("[COURSE ROUTE CHECK]", req.method, pathname);

    // ADMIN AUTHENTICATION FOR ALL COURSE ROUTES
    const isAdminCourseRoute =
    pathname === "/api/admin/courses" ||
    pathname.startsWith("/api/admin/courses/") ||
    pathname === "/api/admin/course-categories";

const isInstructorCourseRoute =
    pathname === "/api/instructor/courses";
    console.log("[INSTRUCTOR ROUTE MATCH]", isInstructorCourseRoute);

if (!isAdminCourseRoute && !isInstructorCourseRoute) {
    return false;
}

// INSTRUCTOR AUTHENTICATION
if (isInstructorCourseRoute) {

    const authenticated = await runMiddleware(
        req, res, authenticateUser
    );

    if (!authenticated) return true;

    const authorized = await runMiddleware(
        req, res, authorizeRoles("instructor")
    );

    if (!authorized) return true;

    if (req.method === "GET") {
        try {
            const instructorId = req.user.id;

            const url = new URL(
                req.url,
                "http://localhost:5000"
            );

            const search = (
                url.searchParams.get("search") || ""
            ).trim();

            const result = await pool.query(`
                SELECT
                    c.id,
                    c.title,
                    c.description,
                    c.category_id,
                    cc.name AS category_name,
                    c.status,
                    c.created_at,
                    COUNT(DISTINCT ce.student_id) FILTER (
                        WHERE ce.status = 'active'
                    ) AS total_students
                FROM courses c

                LEFT JOIN course_categories cc
                    ON cc.id = c.category_id

                LEFT JOIN course_enrollments ce
                    ON ce.course_id = c.id

                WHERE c.instructor_id = $1
                  AND (
                      c.title ILIKE $2
                      OR COALESCE(c.description, '') ILIKE $2
                  )

                GROUP BY
                    c.id,
                    cc.name

                ORDER BY c.created_at DESC
            `, [
                instructorId,
                `%${search}%`
            ]);

            return sendResponse(res, 200, {
                success: true,
                message: "Instructor courses retrieved successfully",
                total: result.rows.length,
                courses: result.rows.map(course => ({
                    ...course,
                    total_students: Number(course.total_students)
                }))
            });

        } catch (error) {
            console.error(
                "Instructor courses error:",
                error.message
            );

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to retrieve instructor courses"
            });
        }
    }

    return sendResponse(res, 405, {
        success: false,
        message: "Method not allowed"
    });
}

    const authenticated = await runMiddleware(
        req, res, authenticateUser
    );
    if (!authenticated) return true;

    const authorized = await runMiddleware(
        req, res, authorizeRoles("admin")
    );
    if (!authorized) return true;

    try {

        // 1. GET COURSE CATEGORIES
        if (
            req.method === "GET" &&
            pathname === "/api/admin/course-categories"
        ) {
            const result = await pool.query(`
                SELECT id, name, description
                FROM course_categories
                ORDER BY name ASC
            `);

            return sendResponse(res, 200, {
                success: true,
                categories: result.rows
            });
        }

        // 2. ADD COURSE CATEGORY
        if (
            req.method === "POST" &&
            pathname === "/api/admin/course-categories"
        ) {
            const { name, description } = req.body;

            if (!name || !name.trim()) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Category name is required"
                });
            }

            const result = await pool.query(`
                INSERT INTO course_categories (name, description)
                VALUES ($1, $2)
                RETURNING *
            `, [name.trim(), description || null]);

            return sendResponse(res, 201, {
                success: true,
                message: "Course category created successfully",
                category: result.rows[0]
            });
        }

        // 3. VIEW, SEARCH AND FILTER COURSES
        if (
            req.method === "GET" &&
            pathname === "/api/admin/courses"
        ) {
            const url = new URL(req.url, "http://localhost:5000");

            const search = (url.searchParams.get("search") || "").trim();
            const status = (url.searchParams.get("status") || "all").toLowerCase();
            const categoryId = url.searchParams.get("category_id");

            if (!["all", "draft", "published", "archived"].includes(status)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Invalid course status filter"
                });
            }

            const conditions = [];
            const values = [];

            if (status !== "all") {
                values.push(status);
                conditions.push(`c.status = $${values.length}`);
            }

            if (categoryId) {
                if (!/^\d+$/.test(categoryId)) {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Invalid category ID"
                    });
                }

                values.push(Number(categoryId));
                conditions.push(`c.category_id = $${values.length}`);
            }

            if (search) {
                values.push(`%${search}%`);
                conditions.push(`
                    (
                        c.title ILIKE $${values.length}
                        OR COALESCE(c.description, '') ILIKE $${values.length}
                        OR COALESCE(cc.name, '') ILIKE $${values.length}
                        OR COALESCE(u.full_name, '') ILIKE $${values.length}
                    )
                `);
            }

            const whereClause = conditions.length
                ? `WHERE ${conditions.join(" AND ")}`
                : "";

            const result = await pool.query(`
                SELECT
                    c.id,
                    c.title,
                    c.description,
                    c.category_id,
                    cc.name AS category_name,
                    c.instructor_id,
                    u.full_name AS instructor_name,
                    c.status,
                    c.created_at
                FROM courses c
                LEFT JOIN course_categories cc
                    ON c.category_id = cc.id
                LEFT JOIN users u
                    ON c.instructor_id = u.id
                ${whereClause}
                ORDER BY c.id ASC
            `, values);

            return sendResponse(res, 200, {
                success: true,
                message: "Courses retrieved successfully",
                total: result.rows.length,
                courses: result.rows
            });
        }

        // 4. ADD NEW COURSE
        if (
            req.method === "POST" &&
            pathname === "/api/admin/courses"
        ) {
            const {
                title,
                description,
                category_id,
                instructor_id,
                status = "draft"
            } = req.body;

            if (!title || !title.trim()) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Course title is required"
                });
            }

            if (!["draft", "published", "archived"].includes(status)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Invalid course status"
                });
            }

            if (category_id !== null && category_id !== undefined && category_id !== "") {
                const category = await pool.query(
                    "SELECT id FROM course_categories WHERE id = $1",
                    [category_id]
                );

                if (category.rowCount === 0) {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Selected category does not exist"
                    });
                }
            }

            if (instructor_id !== null && instructor_id !== undefined && instructor_id !== "") {
                const instructor = await pool.query(`
                    SELECT id
                    FROM users
                    WHERE id = $1
                    AND role = 'instructor'
                    AND is_active = TRUE
                `, [instructor_id]);

                if (instructor.rowCount === 0) {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Selected active instructor does not exist"
                    });
                }
            }

            const result = await pool.query(`
                INSERT INTO courses (
                    title,
                    description,
                    category_id,
                    instructor_id,
                    status
                )
                VALUES ($1, $2, $3, $4, $5)
                RETURNING *
            `, [
                title.trim(),
                description || null,
                category_id || null,
                instructor_id || null,
                status
            ]);

            return sendResponse(res, 201, {
                success: true,
                message: "Course created successfully",
                course: result.rows[0]
            });
        }

        // 5. EDIT COURSE
        const courseMatch = pathname.match(
            /^\/api\/admin\/courses\/(\d+)$/
        );

        if (req.method === "PUT" && courseMatch) {

            const courseId = Number(courseMatch[1]);

            const {
                title,
                description,
                category_id,
                instructor_id,
                status
            } = req.body;

            if (!title || !title.trim()) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Course title is required"
                });
            }

            if (!["draft", "published", "archived"].includes(status)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Invalid course status"
                });
            }

            if (category_id) {
                const category = await pool.query(
                    "SELECT id FROM course_categories WHERE id = $1",
                    [category_id]
                );

                if (category.rowCount === 0) {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Selected category does not exist"
                    });
                }
            }

            if (instructor_id) {
                const instructor = await pool.query(`
                    SELECT id FROM users
                    WHERE id = $1
                    AND role = 'instructor'
                    AND is_active = TRUE
                `, [instructor_id]);

                if (instructor.rowCount === 0) {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Selected active instructor does not exist"
                    });
                }
            }

            const result = await pool.query(`
                UPDATE courses
                SET
                    title = $1,
                    description = $2,
                    category_id = $3,
                    instructor_id = $4,
                    status = $5
                WHERE id = $6
                RETURNING *
            `, [
                title.trim(),
                description || null,
                category_id || null,
                instructor_id || null,
                status,
                courseId
            ]);

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Course not found"
                });
            }

            return sendResponse(res, 200, {
                success: true,
                message: "Course updated successfully",
                course: result.rows[0]
            });
        }

        // 6. PUBLISH OR ARCHIVE COURSE
        const statusMatch = pathname.match(
            /^\/api\/admin\/courses\/(\d+)\/status$/
        );

        if (req.method === "PATCH" && statusMatch) {

            const courseId = Number(statusMatch[1]);
            const { status } = req.body;

            if (!["draft", "published", "archived"].includes(status)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Invalid course status"
                });
            }

            const result = await pool.query(`
                UPDATE courses
                SET status = $1
                WHERE id = $2
                RETURNING *
            `, [status, courseId]);

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Course not found"
                });
            }

            return sendResponse(res, 200, {
                success: true,
                message: "Course status updated successfully",
                course: result.rows[0]
            });
        }

        // 7. DELETE COURSE
        if (req.method === "DELETE" && courseMatch) {

            const courseId = Number(courseMatch[1]);

            const enrollmentCheck = await pool.query(`
                SELECT COUNT(*) AS total
                FROM course_enrollments
                WHERE course_id = $1
            `, [courseId]);

            if (Number(enrollmentCheck.rows[0].total) > 0) {
                return sendResponse(res, 409, {
                    success: false,
                    message: "Cannot delete a course with student enrollments. Archive it instead."
                });
            }

            const result = await pool.query(
                "DELETE FROM courses WHERE id = $1 RETURNING id",
                [courseId]
            );

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Course not found"
                });
            }

            return sendResponse(res, 200, {
                success: true,
                message: "Course deleted successfully"
            });
        }

        return sendResponse(res, 404, {
            success: false,
            message: "Course API route not found"
        });

    } catch (error) {

        console.error("Course management error:", error.message);

        if (error.code === "23505") {
            return sendResponse(res, 409, {
                success: false,
                message: "A record with these details already exists"
            });
        }

        if (error.code === "23503") {
            return sendResponse(res, 409, {
                success: false,
                message: "This course is linked to other records and cannot be deleted or changed"
            });
        }

        return sendResponse(res, 500, {
            success: false,
            message: "Unable to process course management request"
        });
    }
};

module.exports = {
    handleCourseRoutes
};

