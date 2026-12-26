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

const isValidId = (value) => {
    return /^\d+$/.test(String(value)) &&
        Number(value) > 0;
};

const handleSupportRoutes = async (req, res, pathname) => {
    console.log("[SUPPORT ROUTE CHECK]", req.method, pathname);

    const isStudentRoute =
        pathname === "/api/student/support/courses" ||
        pathname === "/api/student/support/conversations" ||
        /^\/api\/student\/support\/conversations\/\d+$/.test(pathname) ||
        /^\/api\/student\/support\/conversations\/\d+\/messages$/.test(pathname);

    const isInstructorRoute =
        pathname === "/api/instructor/support/conversations" ||
        /^\/api\/instructor\/support\/conversations\/\d+$/.test(pathname) ||
        /^\/api\/instructor\/support\/conversations\/\d+\/messages$/.test(pathname) ||
        /^\/api\/instructor\/support\/conversations\/\d+\/status$/.test(pathname);

    if (!isStudentRoute && !isInstructorRoute) {
        return false;
    }

    // AUTHENTICATION
    const authenticated = await runMiddleware(
        req,
        res,
        authenticateUser
    );

    if (!authenticated) return true;

    // ROLE AUTHORIZATION
    const authorized = await runMiddleware(
        req,
        res,
        authorizeRoles(
            isStudentRoute ? "student" : "instructor"
        )
    );

    if (!authorized) return true;

    const userId = Number(req.user.id);

    try {

        // --------------------------------------------------
        // 1. STUDENT: GET COURSES AVAILABLE FOR SUPPORT
        // --------------------------------------------------

        if (
            req.method === "GET" &&
            pathname === "/api/student/support/courses"
        ) {
            const result = await pool.query(`
                SELECT
                    c.id,
                    c.title,
                    u.full_name AS instructor_name
                FROM course_enrollments ce
                INNER JOIN courses c
                    ON c.id = ce.course_id
                INNER JOIN users u
                    ON u.id = c.instructor_id
                WHERE ce.student_id = $1
                  AND ce.status = 'active'
                  AND c.instructor_id IS NOT NULL
                ORDER BY c.title ASC
            `, [userId]);

            return sendResponse(res, 200, {
                success: true,
                message: "Support courses retrieved successfully",
                total: result.rows.length,
                courses: result.rows
            });
        }

        // --------------------------------------------------
        // 2. STUDENT: CREATE SUPPORT CONVERSATION
        // --------------------------------------------------

        if (
            req.method === "POST" &&
            pathname === "/api/student/support/conversations"
        ) {
            const {
                course_id,
                subject,
                message
            } = req.body || {};

            if (!isValidId(course_id)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "A valid course is required"
                });
            }

            if (
                typeof subject !== "string" ||
                !subject.trim()
            ) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Support subject is required"
                });
            }

            if (
                subject.trim().length > 200
            ) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Subject cannot exceed 200 characters"
                });
            }

            if (
                typeof message !== "string" ||
                !message.trim()
            ) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Support message is required"
                });
            }

            const client = await pool.connect();

            try {
                await client.query("BEGIN");

                // Verify active enrollment and get assigned instructor.
                const courseResult = await client.query(`
                    SELECT
                        c.id,
                        c.title,
                        c.instructor_id
                    FROM course_enrollments ce
                    INNER JOIN courses c
                        ON c.id = ce.course_id
                    WHERE ce.student_id = $1
                      AND ce.course_id = $2
                      AND ce.status = 'active'
                      AND c.instructor_id IS NOT NULL
                    FOR UPDATE OF ce
                `, [userId, Number(course_id)]);

                if (courseResult.rowCount === 0) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 403, {
                        success: false,
                        message: "You must have an active enrollment in this course to contact its instructor"
                    });
                }

                const instructorId =
                    courseResult.rows[0].instructor_id;

                // Create conversation.
                const conversationResult = await client.query(`
                    INSERT INTO support_conversations (
                        student_id,
                        instructor_id,
                        course_id,
                        subject
                    )
                    VALUES ($1, $2, $3, $4)
                    RETURNING *
                `, [
                    userId,
                    instructorId,
                    Number(course_id),
                    subject.trim()
                ]);

                const conversation =
                    conversationResult.rows[0];

                // Save the student's first message.
                await client.query(`
                    INSERT INTO support_messages (
                        conversation_id,
                        sender_id,
                        message
                    )
                    VALUES ($1, $2, $3)
                `, [
                    conversation.id,
                    userId,
                    message.trim()
                ]);

                await client.query("COMMIT");

                return sendResponse(res, 201, {
                    success: true,
                    message: "Support request submitted successfully",
                    conversation
                });

            } catch (error) {
                await client.query("ROLLBACK");
                throw error;

            } finally {
                client.release();
            }
        }

        // --------------------------------------------------
        // 3. STUDENT / INSTRUCTOR: GET CONVERSATION LIST
        // --------------------------------------------------

        if (
            req.method === "GET" &&
            (
                pathname === "/api/student/support/conversations" ||
                pathname === "/api/instructor/support/conversations"
            )
        ) {
            const url = new URL(
                req.url,
                "http://localhost:5000"
            );

            const status = (
                url.searchParams.get("status") || "all"
            ).toLowerCase();

            if (
                !["all", "open", "resolved", "closed"].includes(status)
            ) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Invalid conversation status filter"
                });
            }

            const isStudent = isStudentRoute;

            const conditions = [
                isStudent
                    ? "sc.student_id = $1"
                    : "sc.instructor_id = $1"
            ];

            const values = [userId];

            if (status !== "all") {
                values.push(status);
                conditions.push(
                    `sc.status = $${values.length}`
                );
            }

            const result = await pool.query(`
                SELECT
                    sc.id,
                    sc.subject,
                    sc.status,
                    sc.created_at,
                    sc.updated_at,
                    sc.course_id,
                    c.title AS course_title,
                    student.id AS student_id,
                    student.full_name AS student_name,
                    instructor.id AS instructor_id,
                    instructor.full_name AS instructor_name,

                    (
                        SELECT sm.message
                        FROM support_messages sm
                        WHERE sm.conversation_id = sc.id
                        ORDER BY sm.created_at DESC, sm.id DESC
                        LIMIT 1
                    ) AS last_message,

                    (
                        SELECT COUNT(*)
                        FROM support_messages sm
                        WHERE sm.conversation_id = sc.id
                          AND sm.sender_id <> $1
                          AND sm.is_read = FALSE
                    ) AS unread_count

                FROM support_conversations sc

                INNER JOIN courses c
                    ON c.id = sc.course_id

                INNER JOIN users student
                    ON student.id = sc.student_id

                INNER JOIN users instructor
                    ON instructor.id = sc.instructor_id

                WHERE ${conditions.join(" AND ")}

                ORDER BY sc.updated_at DESC, sc.id DESC
            `, values);

            return sendResponse(res, 200, {
                success: true,
                message: "Support conversations retrieved successfully",
                total: result.rows.length,
                conversations: result.rows.map(item => ({
                    ...item,
                    unread_count: Number(item.unread_count)
                }))
            });
        }

        // --------------------------------------------------
        // 4. STUDENT / INSTRUCTOR: GET CONVERSATION MESSAGES
        // --------------------------------------------------

        const conversationMatch = pathname.match(
            /^\/api\/(student|instructor)\/support\/conversations\/(\d+)$/
        );

        if (
            req.method === "GET" &&
            conversationMatch
        ) {
            const conversationId = Number(
                conversationMatch[2]
            );

            const isStudent = conversationMatch[1] === "student";

            // Verify that the logged-in user belongs to this conversation.
            const conversationResult = await pool.query(`
                SELECT
                    sc.id,
                    sc.student_id,
                    sc.instructor_id,
                    sc.course_id,
                    sc.subject,
                    sc.status,
                    sc.created_at,
                    sc.updated_at,
                    c.title AS course_title,
                    student.full_name AS student_name,
                    instructor.full_name AS instructor_name

                FROM support_conversations sc

                INNER JOIN courses c
                    ON c.id = sc.course_id

                INNER JOIN users student
                    ON student.id = sc.student_id

                INNER JOIN users instructor
                    ON instructor.id = sc.instructor_id

                WHERE sc.id = $1
                  AND ${
                      isStudent
                          ? "sc.student_id = $2"
                          : "sc.instructor_id = $2"
                  }
            `, [conversationId, userId]);

            if (conversationResult.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Support conversation not found"
                });
            }

            // Mark messages from the other participant as read.
            await pool.query(`
                UPDATE support_messages
                SET is_read = TRUE
                WHERE conversation_id = $1
                  AND sender_id <> $2
                  AND is_read = FALSE
            `, [conversationId, userId]);

            const messagesResult = await pool.query(`
                SELECT
                    sm.id,
                    sm.conversation_id,
                    sm.sender_id,
                    u.full_name AS sender_name,
                    u.role AS sender_role,
                    sm.message,
                    sm.is_read,
                    sm.created_at
                FROM support_messages sm
                INNER JOIN users u
                    ON u.id = sm.sender_id
                WHERE sm.conversation_id = $1
                ORDER BY sm.created_at ASC, sm.id ASC
            `, [conversationId]);

            return sendResponse(res, 200, {
                success: true,
                message: "Support conversation retrieved successfully",
                conversation: conversationResult.rows[0],
                messages: messagesResult.rows
            });
        }

        // --------------------------------------------------
        // 5. STUDENT / INSTRUCTOR: SEND MESSAGE
        // --------------------------------------------------

        const messageMatch = pathname.match(
            /^\/api\/(student|instructor)\/support\/conversations\/(\d+)\/messages$/
        );

        if (
            req.method === "POST" &&
            messageMatch
        ) {
            const conversationId = Number(
                messageMatch[2]
            );

            const { message } = req.body || {};

            if (
                typeof message !== "string" ||
                !message.trim()
            ) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Message cannot be empty"
                });
            }

            const client = await pool.connect();

            try {
                await client.query("BEGIN");

                const isStudent = messageMatch[1] === "student";

                const conversationResult = await client.query(`
                    SELECT id, status
                    FROM support_conversations
                    WHERE id = $1
                      AND ${
                          isStudent
                              ? "student_id = $2"
                              : "instructor_id = $2"
                      }
                    FOR UPDATE
                `, [conversationId, userId]);

                if (conversationResult.rowCount === 0) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 404, {
                        success: false,
                        message: "Support conversation not found"
                    });
                }

                const conversation =
                    conversationResult.rows[0];

                if (conversation.status === "closed") {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 409, {
                        success: false,
                        message: "This conversation is closed and cannot receive new messages"
                    });
                }

                const messageResult = await client.query(`
                    INSERT INTO support_messages (
                        conversation_id,
                        sender_id,
                        message
                    )
                    VALUES ($1, $2, $3)
                    RETURNING *
                `, [
                    conversationId,
                    userId,
                    message.trim()
                ]);

                // A new reply reopens a resolved conversation.
                await client.query(`
                    UPDATE support_conversations
                    SET
                        status = 'open',
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = $1
                `, [conversationId]);

                await client.query("COMMIT");

                return sendResponse(res, 201, {
                    success: true,
                    message: "Message sent successfully",
                    support_message: messageResult.rows[0]
                });

            } catch (error) {
                await client.query("ROLLBACK");
                throw error;

            } finally {
                client.release();
            }
        }

        // --------------------------------------------------
        // 6. INSTRUCTOR: RESOLVE / REOPEN / CLOSE CONVERSATION
        // --------------------------------------------------

        const statusMatch = pathname.match(
            /^\/api\/instructor\/support\/conversations\/(\d+)\/status$/
        );

        if (
            req.method === "PATCH" &&
            statusMatch
        ) {
            const conversationId = Number(
                statusMatch[1]
            );

            const { status } = req.body || {};

            if (
                !["open", "resolved", "closed"].includes(status)
            ) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Status must be open, resolved or closed"
                });
            }

            const result = await pool.query(`
                UPDATE support_conversations
                SET
                    status = $1,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = $2
                  AND instructor_id = $3
                RETURNING *
            `, [
                status,
                conversationId,
                userId
            ]);

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Support conversation not found"
                });
            }

            return sendResponse(res, 200, {
                success: true,
                message: `Conversation ${status} successfully`,
                conversation: result.rows[0]
            });
        }

        return sendResponse(res, 405, {
            success: false,
            message: "Method not allowed"
        });

    } catch (error) {
        console.error(
            "Support route error:",
            error.message
        );

        return sendResponse(res, 500, {
            success: false,
            message: "Unable to process support request"
        });
    }
};

module.exports = {
    handleSupportRoutes
};