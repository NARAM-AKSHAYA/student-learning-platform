
const { pool } = require("../config/database");

const {
    authenticateUser,
    authorizeRoles
} = require("../middleware/authMiddleware");

const runMiddleware = require("../utils/runMiddleware");

const BASE_PATH = "/api/student/settings";

const sendResponse = (res, status, data) => {
    if (res.writableEnded) return;

    res.writeHead(status, {
        "Content-Type": "application/json"
    });

    res.end(JSON.stringify(data));
};

const DEFAULT_NOTIFICATIONS = {
    assessment: true,
    results: true,
    courses: true,
    announcements: true
};

const handleStudentSettingsRoutes = async (req, res, pathname) => {
    if (!pathname.startsWith(BASE_PATH)) {
        return false;
    }

    try {
        await runMiddleware(req, res, authenticateUser);
        if (res.writableEnded) return true;

        await runMiddleware(req, res, authorizeRoles("student"));
        if (res.writableEnded) return true;

        if (req.method === "GET" && pathname === BASE_PATH) {
            const result = await pool.query(
                `SELECT notification_preferences, appearance_preferences
                 FROM student_preferences
                 WHERE user_id = $1`,
                [req.user.id]
            );

            if (result.rows.length === 0) {
                return sendResponse(res, 200, {
                    notification_preferences: DEFAULT_NOTIFICATIONS,
                    appearance_preferences: {
                        theme: "light"
                    }
                });
            }

            return sendResponse(res, 200, result.rows[0]);
        }

        if (req.method === "PUT" && pathname === BASE_PATH) {
            const data = req.body || {};

            const notificationPreferences =
                data.notification_preferences;

            const appearancePreferences =
                data.appearance_preferences;

            const validNotifications =
                notificationPreferences &&
                typeof notificationPreferences === "object" &&
                !Array.isArray(notificationPreferences) &&
                Object.keys(DEFAULT_NOTIFICATIONS).every(
                    key =>
                        typeof notificationPreferences[key] === "boolean"
                );

            const validAppearance =
                appearancePreferences &&
                typeof appearancePreferences === "object" &&
                !Array.isArray(appearancePreferences) &&
                ["light", "dark"].includes(appearancePreferences.theme);

            if (!validNotifications || !validAppearance) {
                return sendResponse(res, 400, {
                    message: "Invalid student settings."
                });
            }

            const result = await pool.query(
                `INSERT INTO student_preferences (
                    user_id,
                    notification_preferences,
                    appearance_preferences,
                    updated_at
                )
                VALUES ($1, $2::jsonb, $3::jsonb, CURRENT_TIMESTAMP)
                ON CONFLICT (user_id)
                DO UPDATE SET
                    notification_preferences = EXCLUDED.notification_preferences,
                    appearance_preferences = EXCLUDED.appearance_preferences,
                    updated_at = CURRENT_TIMESTAMP
                RETURNING notification_preferences, appearance_preferences`,
                [
                    req.user.id,
                    JSON.stringify(notificationPreferences),
                    JSON.stringify(appearancePreferences)
                ]
            );

            return sendResponse(res, 200, {
                message: "Student settings saved successfully.",
                ...result.rows[0]
            });
        }

        return sendResponse(res, 404, {
            message: "Student settings route not found."
        });

    } catch (error) {
        console.error("Student settings route error:", error);

        return sendResponse(res, error.status || 500, {
            message: error.message || "Server error."
        });
    }
};

module.exports = {
    handleStudentSettingsRoutes
};
