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

const handleStudentNotificationsRoutes = async (
    req,
    res,
    pathname
) => {
    const BASE_PATH = "/api/student/notifications";

    if (
        pathname !== BASE_PATH &&
        pathname !== `${BASE_PATH}/read-all` &&
        !pathname.startsWith(`${BASE_PATH}/`)
    ) {
        return false;
    }

    const authenticated = await runMiddleware(
        req,
        res,
        authenticateUser
    );

    if (!authenticated) return true;

    const authorized = await runMiddleware(
        req,
        res,
        authorizeRoles("student")
    );

    if (!authorized) return true;

    const studentId = Number(req.user.id);

    try {
        // GET ALL STUDENT NOTIFICATIONS
        if (pathname === BASE_PATH && req.method === "GET") {
            const result = await pool.query(
                `SELECT
                    id,
                    title,
                    message,
                    notification_type,
                    is_read,
                    created_at
                 FROM notifications
                 WHERE user_id = $1
                 ORDER BY created_at DESC`,
                [studentId]
            );

            return sendResponse(res, 200, {
                success: true,
                notifications: result.rows,
                unread_count: result.rows.filter(
                    item => !item.is_read
                ).length
            });
        }

        // MARK ALL NOTIFICATIONS AS READ
        if (
            pathname === `${BASE_PATH}/read-all` &&
            req.method === "PUT"
        ) {
            await pool.query(
                `UPDATE notifications
                 SET is_read = true
                 WHERE user_id = $1
                   AND is_read = false`,
                [studentId]
            );

            return sendResponse(res, 200, {
                success: true,
                message: "All notifications marked as read"
            });
        }

        // MARK ONE NOTIFICATION AS READ
        const readMatch = pathname.match(
            /^\/api\/student\/notifications\/(\d+)\/read$/
        );

        if (readMatch && req.method === "PUT") {
            const notificationId = Number(readMatch[1]);

            const result = await pool.query(
                `UPDATE notifications
                 SET is_read = true
                 WHERE id = $1 AND user_id = $2
                 RETURNING id`,
                [notificationId, studentId]
            );

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Notification not found"
                });
            }

            return sendResponse(res, 200, {
                success: true,
                message: "Notification marked as read"
            });
        }

        // DELETE ONE NOTIFICATION
        const deleteMatch = pathname.match(
            /^\/api\/student\/notifications\/(\d+)$/
        );

        if (deleteMatch && req.method === "DELETE") {
            const notificationId = Number(deleteMatch[1]);

            const result = await pool.query(
                `DELETE FROM notifications
                 WHERE id = $1 AND user_id = $2
                 RETURNING id`,
                [notificationId, studentId]
            );

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Notification not found"
                });
            }

            return sendResponse(res, 200, {
                success: true,
                message: "Notification deleted successfully"
            });
        }

        return sendResponse(res, 405, {
            success: false,
            message: "Method not allowed"
        });

    } catch (error) {
        console.error("Student Notifications Error:", error);

        return sendResponse(res, 500, {
            success: false,
            message: "Unable to process notifications"
        });
    }
};

module.exports = {
    handleStudentNotificationsRoutes
};