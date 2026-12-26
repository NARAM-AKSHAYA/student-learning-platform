
const { pool } = require("../config/database");

const {
    authenticateUser,
    authorizeRoles
} = require("../middleware/authMiddleware");

const runMiddleware = require("../utils/runMiddleware");

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PROFILE_IMAGE_DIR = path.join(
    __dirname,
    "../../uploads/profile-images"
);

const MAX_IMAGE_SIZE = 2 * 1024 * 1024; // 2 MB

// ==========================================
// DEFAULT INSTRUCTOR SETTINGS
// ==========================================

const DEFAULT_INSTRUCTOR_SETTINGS = {
    notification_preferences: {
        assessment: true,
        enrollment: true,
        submission: true,
        announcements: true
    },

    appearance_preferences: {
        theme: "light",
        compact_sidebar: false
    },

    teaching_preferences: {
        default_duration: 30,
        default_difficulty: "medium",
        preferred_question_types: ["mcq"],
        performance_alerts: true
    }
};

// ==========================================
// DEFAULT ADMIN SETTINGS
// ==========================================

const DEFAULT_ADMIN_SETTINGS = {
    notification_preferences: {
        new_user_registration: true,
        course_updates: true,
        assessment_updates: true,
        system_alerts: true
    },

    appearance_preferences: {
        theme: "light",
        compact_sidebar: false
    },

    platform_preferences: {
        platform_name: "Student Learning Platform",
        platform_description: "An online learning management platform",
        timezone: "Asia/Kolkata"
    },

    assessment_preferences: {
        default_duration: 30,
        default_difficulty: "medium",
        allow_retakes: true,
        show_results: true
    }
};

// ==========================================
// COMMON HELPERS
// ==========================================

const isPlainObject = (value) => {
    return (
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value)
    );
};

const sendResponse = (res, status, data) => {
    return res.writeHead(status, {
        "Content-Type": "application/json"
    }).end(JSON.stringify(data));
};

// ==========================================
// VALIDATE INSTRUCTOR SETTINGS
// ==========================================

const validateInstructorSettings = (body, existing) => {
    const allowedSections = [
        "notification_preferences",
        "appearance_preferences",
        "teaching_preferences"
    ];

    for (const key of Object.keys(body)) {
        if (!allowedSections.includes(key)) {
            throw new Error(`Invalid settings section: ${key}`);
        }
    }

    const result = {
        notification_preferences: {
            ...(existing.notification_preferences ||
                DEFAULT_INSTRUCTOR_SETTINGS.notification_preferences)
        },

        appearance_preferences: {
            ...(existing.appearance_preferences ||
                DEFAULT_INSTRUCTOR_SETTINGS.appearance_preferences)
        },

        teaching_preferences: {
            ...(existing.teaching_preferences ||
                DEFAULT_INSTRUCTOR_SETTINGS.teaching_preferences)
        }
    };

    // NOTIFICATION PREFERENCES
    if (body.notification_preferences !== undefined) {
        const preferences = body.notification_preferences;

        if (!isPlainObject(preferences)) {
            throw new Error("Invalid notification preferences");
        }

        const allowed = [
            "assessment",
            "enrollment",
            "submission",
            "announcements"
        ];

        for (const [key, value] of Object.entries(preferences)) {
            if (!allowed.includes(key) || typeof value !== "boolean") {
                throw new Error(`Invalid notification preference: ${key}`);
            }
        }

        result.notification_preferences = {
            ...result.notification_preferences,
            ...preferences
        };
    }

    // APPEARANCE PREFERENCES
    if (body.appearance_preferences !== undefined) {
        const preferences = body.appearance_preferences;

        if (!isPlainObject(preferences)) {
            throw new Error("Invalid appearance preferences");
        }

        for (const [key, value] of Object.entries(preferences)) {
            if (key === "theme") {
                if (!["light", "dark"].includes(value)) {
                    throw new Error("Theme must be light or dark");
                }
            } else if (key === "compact_sidebar") {
                if (typeof value !== "boolean") {
                    throw new Error("compact_sidebar must be true or false");
                }
            } else {
                throw new Error(`Invalid appearance preference: ${key}`);
            }
        }

        result.appearance_preferences = {
            ...result.appearance_preferences,
            ...preferences
        };
    }

    // TEACHING PREFERENCES
    if (body.teaching_preferences !== undefined) {
        const preferences = body.teaching_preferences;

        if (!isPlainObject(preferences)) {
            throw new Error("Invalid teaching preferences");
        }

        for (const [key, value] of Object.entries(preferences)) {
            if (key === "default_duration") {
                if (
                    !Number.isInteger(value) ||
                    value < 5 ||
                    value > 240
                ) {
                    throw new Error(
                        "Assessment duration must be between 5 and 240 minutes"
                    );
                }
            } else if (key === "default_difficulty") {
                if (!["easy", "medium", "hard"].includes(value)) {
                    throw new Error("Invalid default difficulty");
                }
            } else if (key === "preferred_question_types") {
                const allowedTypes = [
                    "mcq",
                    "true_false",
                    "short_answer"
                ];

                if (
                    !Array.isArray(value) ||
                    value.length === 0 ||
                    value.some(type => !allowedTypes.includes(type)) ||
                    new Set(value).size !== value.length
                ) {
                    throw new Error("Invalid preferred question types");
                }
            } else if (key === "performance_alerts") {
                if (typeof value !== "boolean") {
                    throw new Error(
                        "performance_alerts must be true or false"
                    );
                }
            } else {
                throw new Error(`Invalid teaching preference: ${key}`);
            }
        }

        result.teaching_preferences = {
            ...result.teaching_preferences,
            ...preferences
        };
    }

    return result;
};

// ==========================================
// VALIDATE ADMIN SETTINGS
// ==========================================

const validateAdminSettings = (body, existing) => {
    const allowedSections = Object.keys(DEFAULT_ADMIN_SETTINGS);

    for (const key of Object.keys(body)) {
        if (!allowedSections.includes(key)) {
            throw new Error(`Invalid settings section: ${key}`);
        }
    }

    const result = {};

    for (const section of allowedSections) {
        result[section] = {
            ...(existing[section] || DEFAULT_ADMIN_SETTINGS[section])
        };

        if (body[section] === undefined) {
            continue;
        }

        const submitted = body[section];

        if (!isPlainObject(submitted)) {
            throw new Error(`Invalid ${section}`);
        }

        const allowedKeys = Object.keys(
            DEFAULT_ADMIN_SETTINGS[section]
        );

        for (const [key, value] of Object.entries(submitted)) {
            if (!allowedKeys.includes(key)) {
                throw new Error(`Invalid setting: ${key}`);
            }

            // NOTIFICATION PREFERENCES
            if (section === "notification_preferences") {
                if (typeof value !== "boolean") {
                    throw new Error(`${key} must be true or false`);
                }
            }

            // APPEARANCE PREFERENCES
            if (section === "appearance_preferences") {
                if (
                    key === "theme" &&
                    !["light", "dark"].includes(value)
                ) {
                    throw new Error("Theme must be light or dark");
                }

                if (
                    key === "compact_sidebar" &&
                    typeof value !== "boolean"
                ) {
                    throw new Error(
                        "compact_sidebar must be true or false"
                    );
                }
            }

            // PLATFORM PREFERENCES
            if (section === "platform_preferences") {
                if (
                    typeof value !== "string" ||
                    !value.trim()
                ) {
                    throw new Error(
                        `${key} must be a non-empty string`
                    );
                }

                const limits = {
                    platform_name: 100,
                    platform_description: 500,
                    timezone: 100
                };

                if (value.trim().length > limits[key]) {
                    throw new Error(`${key} is too long`);
                }

                if (key === "timezone") {
                    try {
                        new Intl.DateTimeFormat("en-US", {
                            timeZone: value
                        });
                    } catch {
                        throw new Error("Invalid timezone");
                    }
                }
            }

            // ASSESSMENT PREFERENCES
            if (section === "assessment_preferences") {
                if (key === "default_duration") {
                    if (
                        !Number.isInteger(value) ||
                        value < 5 ||
                        value > 240
                    ) {
                        throw new Error(
                            "Assessment duration must be between 5 and 240 minutes"
                        );
                    }
                }

                if (
                    key === "default_difficulty" &&
                    !["easy", "medium", "hard"].includes(value)
                ) {
                    throw new Error("Invalid assessment difficulty");
                }

                if (
                    ["allow_retakes", "show_results"].includes(key) &&
                    typeof value !== "boolean"
                ) {
                    throw new Error(
                        `${key} must be true or false`
                    );
                }
            }
        }

        result[section] = {
            ...result[section],
            ...submitted
        };
    }

    return result;
};

// ==========================================
// ADMIN SETTINGS - GET
// ==========================================

const getAdminSettings = async (req, res) => {
    try {
        await pool.query(
            `INSERT INTO admin_preferences (admin_id)
             VALUES ($1)
             ON CONFLICT (admin_id) DO NOTHING`,
            [req.user.id]
        );

        const result = await pool.query(
            `SELECT
                notification_preferences,
                appearance_preferences,
                platform_preferences,
                assessment_preferences,
                updated_at
             FROM admin_preferences
             WHERE admin_id = $1`,
            [req.user.id]
        );

        return sendResponse(res, 200, {
            success: true,
            message: "Admin settings retrieved successfully",
            settings: result.rows[0]
        });

    } catch (error) {
        console.error(
            "Admin settings retrieval error:",
            error.message
        );

        return sendResponse(res, 500, {
            success: false,
            message: "Unable to retrieve admin settings"
        });
    }
};

// ==========================================
// ADMIN SETTINGS - UPDATE
// ==========================================

const updateAdminSettings = async (req, res) => {
    try {
        const body = req.body || {};

        if (!isPlainObject(body) || Object.keys(body).length === 0) {
            return sendResponse(res, 400, {
                success: false,
                message: "Please provide settings to update"
            });
        }

        await pool.query(
            `INSERT INTO admin_preferences (admin_id)
             VALUES ($1)
             ON CONFLICT (admin_id) DO NOTHING`,
            [req.user.id]
        );

        const existingResult = await pool.query(
            `SELECT
                notification_preferences,
                appearance_preferences,
                platform_preferences,
                assessment_preferences
             FROM admin_preferences
             WHERE admin_id = $1`,
            [req.user.id]
        );

        const settings = validateAdminSettings(
            body,
            existingResult.rows[0]
        );

        const result = await pool.query(
            `UPDATE admin_preferences
             SET
                notification_preferences = $1::jsonb,
                appearance_preferences = $2::jsonb,
                platform_preferences = $3::jsonb,
                assessment_preferences = $4::jsonb,
                updated_at = CURRENT_TIMESTAMP
             WHERE admin_id = $5
             RETURNING
                notification_preferences,
                appearance_preferences,
                platform_preferences,
                assessment_preferences,
                updated_at`,
            [
                JSON.stringify(settings.notification_preferences),
                JSON.stringify(settings.appearance_preferences),
                JSON.stringify(settings.platform_preferences),
                JSON.stringify(settings.assessment_preferences),
                req.user.id
            ]
        );

        return sendResponse(res, 200, {
            success: true,
            message: "Admin settings saved successfully",
            settings: result.rows[0]
        });

    } catch (error) {
        if (
            error.message.startsWith("Invalid ") ||
            error.message.includes("must be") ||
            error.message.includes("between") ||
            error.message.includes("too long")
        ) {
            return sendResponse(res, 400, {
                success: false,
                message: error.message
            });
        }

        console.error(
            "Admin settings update error:",
            error.message
        );

        return sendResponse(res, 500, {
            success: false,
            message: "Unable to save admin settings"
        });
    }
};

// ==========================================
// PROFILE IMAGE HELPERS
// ==========================================

const deleteProfileImage = async (imagePath) => {
    if (!imagePath) return;

    const filename = path.basename(imagePath);

    if (!/^[a-f0-9-]+\.(png|jpg|jpeg|webp)$/.test(filename)) {
        return;
    }

    try {
        await fs.promises.unlink(
            path.join(PROFILE_IMAGE_DIR, filename)
        );
    } catch (error) {
        if (error.code !== "ENOENT") {
            console.error("Image deletion error:", error.message);
        }
    }
};

const getImageExtension = (buffer) => {
    // PNG
    if (
        buffer.length >= 8 &&
        buffer.subarray(0, 8).equals(
            Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
        )
    ) {
        return "png";
    }

    // JPG / JPEG
    if (
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
    ) {
        return "jpg";
    }

    // WEBP
    if (
        buffer.length >= 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
    ) {
        return "webp";
    }

    return null;
};

// ==========================================
// MAIN USER ROUTES
// ==========================================

const handleUserRoutes = async (req, res, pathname) => {
    console.log("[USER ROUTE]", req.method, pathname);
    // 1. ADMIN SETTINGS - GET
    if (
        req.method === "GET" &&
        pathname === "/api/admin/settings"
    ) {
        const authenticated = await runMiddleware(
            req, res, authenticateUser
        );

        if (!authenticated) return true;

        const authorized = await runMiddleware(
            req, res, authorizeRoles("admin")
        );

        if (!authorized) return true;

        await getAdminSettings(req, res);
        return true;
    }

    // 2. ADMIN SETTINGS - UPDATE
    if (
        req.method === "PUT" &&
        pathname === "/api/admin/settings"
    ) {
        const authenticated = await runMiddleware(
            req, res, authenticateUser
        );

        if (!authenticated) return true;

        const authorized = await runMiddleware(
            req, res, authorizeRoles("admin")
        );

        if (!authorized) return true;

        await updateAdminSettings(req, res);
        return true;
    }

    // 3. UPDATE LOGGED-IN USER PROFILE
    if (
        req.method === "PATCH" &&
        pathname === "/api/users/profile"
    ) {
        const authenticated = await runMiddleware(
            req, res, authenticateUser
        );

        if (!authenticated) return true;

        try {
            const { full_name, email } = req.body || {};

            if (
                typeof full_name !== "string" ||
                typeof email !== "string" ||
                !full_name.trim() ||
                !email.trim()
            ) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Full name and email are required"
                });
            }

            const cleanName = full_name.trim();
            const cleanEmail = email.trim().toLowerCase();

            if (cleanName.length > 100) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Full name must not exceed 100 characters"
                });
            }

            if (
                cleanEmail.length > 254 ||
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
            ) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Please provide a valid email address"
                });
            }

            const result = await pool.query(
                `UPDATE users
                 SET full_name = $1,
                     email = $2
                 WHERE id = $3
                 RETURNING
                    id,
                    full_name,
                    email,
                    role,
                    roll_number,
                    profile_image`,
                [cleanName, cleanEmail, req.user.id]
            );

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "User account not found"
                });
            }

            return sendResponse(res, 200, {
                success: true,
                message: "Profile updated successfully",
                user: result.rows[0]
            });

        } catch (error) {
            if (error.code === "23505") {
                return sendResponse(res, 409, {
                    success: false,
                    message: "This email address is already registered"
                });
            }

            console.error("Profile update error:", error.message);

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to update profile"
            });
        }
    }

    // 4. GET INSTRUCTOR SETTINGS
    if (
        req.method === "GET" &&
        pathname === "/api/instructor/settings"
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
            await pool.query(
                `INSERT INTO instructor_preferences (instructor_id)
                 VALUES ($1)
                 ON CONFLICT (instructor_id) DO NOTHING`,
                [req.user.id]
            );

            const result = await pool.query(
                `SELECT
                    notification_preferences,
                    appearance_preferences,
                    teaching_preferences,
                    updated_at
                 FROM instructor_preferences
                 WHERE instructor_id = $1`,
                [req.user.id]
            );

            return sendResponse(res, 200, {
                success: true,
                message: "Instructor settings retrieved successfully",
                settings: result.rows[0]
            });

        } catch (error) {
            console.error(
                "Instructor settings retrieval error:",
                error.message
            );

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to retrieve instructor settings"
            });
        }
    }

    // 5. UPDATE INSTRUCTOR SETTINGS
    if (
        req.method === "PUT" &&
        pathname === "/api/instructor/settings"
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
            const body = req.body || {};

            if (!isPlainObject(body) || Object.keys(body).length === 0) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Please provide settings to update"
                });
            }

            await pool.query(
                `INSERT INTO instructor_preferences (instructor_id)
                 VALUES ($1)
                 ON CONFLICT (instructor_id) DO NOTHING`,
                [req.user.id]
            );

            const existingResult = await pool.query(
                `SELECT
                    notification_preferences,
                    appearance_preferences,
                    teaching_preferences
                 FROM instructor_preferences
                 WHERE instructor_id = $1`,
                [req.user.id]
            );

            const settings = validateInstructorSettings(
                body,
                existingResult.rows[0]
            );

            const result = await pool.query(
                `UPDATE instructor_preferences
                 SET
                    notification_preferences = $1::jsonb,
                    appearance_preferences = $2::jsonb,
                    teaching_preferences = $3::jsonb,
                    updated_at = CURRENT_TIMESTAMP
                 WHERE instructor_id = $4
                 RETURNING
                    notification_preferences,
                    appearance_preferences,
                    teaching_preferences,
                    updated_at`,
                [
                    JSON.stringify(settings.notification_preferences),
                    JSON.stringify(settings.appearance_preferences),
                    JSON.stringify(settings.teaching_preferences),
                    req.user.id
                ]
            );

            return sendResponse(res, 200, {
                success: true,
                message: "Instructor settings saved successfully",
                settings: result.rows[0]
            });

        } catch (error) {
            if (
                error.message.startsWith("Invalid ") ||
                error.message.includes("must be") ||
                error.message.includes("between") ||
                error.message.includes("minutes")
            ) {
                return sendResponse(res, 400, {
                    success: false,
                    message: error.message
                });
            }

            console.error(
                "Instructor settings update error:",
                error.message
            );

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to save instructor settings"
            });
        }
    }

    // 6. GET LOGGED-IN USER PROFILE
    if (
        req.method === "GET" &&
        pathname === "/api/users/profile"
    ) {
        const authenticated = await runMiddleware(
            req, res, authenticateUser
        );

        if (!authenticated) return true;

        try {
            const result = await pool.query(
                `SELECT
                    id,
                    full_name,
                    email,
                    role,
                    roll_number,
                    profile_image
                 FROM users
                 WHERE id = $1`,
                [req.user.id]
            );

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "User profile not found"
                });
            }

            return sendResponse(res, 200, {
                success: true,
                user: result.rows[0]
            });

        } catch (error) {
            console.error("Profile retrieval error:", error.message);

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to retrieve profile"
            });
        }
    }

    // 7. UPLOAD OR REPLACE PROFILE PICTURE
    if (
        req.method === "POST" &&
        pathname === "/api/users/profile-image"
    ) {
        const authenticated = await runMiddleware(
            req, res, authenticateUser
        );

        if (!authenticated) return true;

        let savedImagePath = null;

        try {
            const { image } = req.body || {};

            if (typeof image !== "string") {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Please select an image"
                });
            }

            const match = image.match(
                /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/]+={0,2})$/
            );

            if (!match) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Only PNG, JPG and WebP images are supported"
                });
            }

            const imageBuffer = Buffer.from(match[2], "base64");

            if (
                imageBuffer.length === 0 ||
                imageBuffer.length > MAX_IMAGE_SIZE
            ) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Image size must not exceed 2 MB"
                });
            }

            const extension = getImageExtension(imageBuffer);

            if (!extension) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Invalid image file"
                });
            }

            await fs.promises.mkdir(PROFILE_IMAGE_DIR, {
                recursive: true
            });

            const filename = `${crypto.randomUUID()}.${extension}`;

            savedImagePath = `/uploads/profile-images/${filename}`;

            await fs.promises.writeFile(
                path.join(PROFILE_IMAGE_DIR, filename),
                imageBuffer,
                { flag: "wx" }
            );

            const oldImageResult = await pool.query(
                `SELECT profile_image
                 FROM users
                 WHERE id = $1`,
                [req.user.id]
            );

            if (oldImageResult.rowCount === 0) {
                await deleteProfileImage(savedImagePath);
                savedImagePath = null;

                return sendResponse(res, 404, {
                    success: false,
                    message: "User account not found"
                });
            }

            const oldImage = oldImageResult.rows[0].profile_image;

            const result = await pool.query(
                `UPDATE users
                 SET profile_image = $1
                 WHERE id = $2
                 RETURNING
                    id,
                    full_name,
                    email,
                    role,
                    profile_image`,
                [savedImagePath, req.user.id]
            );

            await deleteProfileImage(oldImage);

            return sendResponse(res, 200, {
                success: true,
                message: "Profile picture uploaded successfully",
                user: result.rows[0]
            });

        } catch (error) {
            if (savedImagePath) {
                await deleteProfileImage(savedImagePath);
            }

            console.error(
                "Profile image upload error:",
                error.message
            );

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to upload profile picture"
            });
        }
    }

    // 8. REMOVE PROFILE PICTURE
    if (
        req.method === "DELETE" &&
        pathname === "/api/users/profile-image"
    ) {
        const authenticated = await runMiddleware(
            req, res, authenticateUser
        );

        if (!authenticated) return true;

        try {
            const oldImageResult = await pool.query(
                `SELECT profile_image
                 FROM users
                 WHERE id = $1`,
                [req.user.id]
            );

            if (oldImageResult.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "User account not found"
                });
            }

            const oldImage = oldImageResult.rows[0].profile_image;

            await pool.query(
                `UPDATE users
                 SET profile_image = NULL
                 WHERE id = $1`,
                [req.user.id]
            );

            await deleteProfileImage(oldImage);

            return sendResponse(res, 200, {
                success: true,
                message: "Profile picture removed successfully",
                user: {
                    profile_image: null
                }
            });

        } catch (error) {
            console.error(
                "Profile image removal error:",
                error.message
            );

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to remove profile picture"
            });
        }
    }

    // 9. ADMIN DASHBOARD
    if (
        req.method === "GET" &&
        pathname === "/api/admin/dashboard"
    ) {
        const authenticated = await runMiddleware(
            req, res, authenticateUser
        );

        if (!authenticated) return true;

        const authorized = await runMiddleware(
            req, res, authorizeRoles("admin")
        );

        if (!authorized) return true;

        return sendResponse(res, 200, {
            success: true,
            message: "Welcome to Admin Dashboard",
            user: req.user
        });
    }

    // 10. ADMIN DASHBOARD STATISTICS
    if (
        req.method === "GET" &&
        pathname === "/api/admin/stats"
    ) {
        const authenticated = await runMiddleware(
            req, res, authenticateUser
        );

        if (!authenticated) return true;

        const authorized = await runMiddleware(
            req, res, authorizeRoles("admin")
        );

        if (!authorized) return true;

        try {
            const result = await pool.query(`
                SELECT
                    (SELECT COUNT(*) FROM users
                     WHERE role = 'student'
                     AND is_active = TRUE) AS total_students,

                    (SELECT COUNT(*) FROM users
                     WHERE role = 'instructor'
                     AND is_active = TRUE) AS total_instructors,

                    (SELECT COUNT(*) FROM courses)
                    AS total_courses,

                    (SELECT COUNT(*) FROM assessments)
                    AS total_assessments
            `);

            const stats = result.rows[0];

            return sendResponse(res, 200, {
                success: true,
                message: "Admin statistics retrieved successfully",
                stats: {
                    total_students: Number(stats.total_students),
                    total_instructors: Number(stats.total_instructors),
                    total_courses: Number(stats.total_courses),
                    total_assessments: Number(stats.total_assessments)
                }
            });

        } catch (error) {
            console.error(
                "Admin statistics error:",
                error.message
            );

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to retrieve admin statistics"
            });
        }
    }

    // 11. ADMIN USER MANAGEMENT - SEARCH AND FILTER
    if (
        req.method === "GET" &&
        pathname === "/api/admin/users"
    ) {
        const authenticated = await runMiddleware(
            req, res, authenticateUser
        );

        if (!authenticated) return true;

        const authorized = await runMiddleware(
            req, res, authorizeRoles("admin")
        );

        if (!authorized) return true;

        try {
            const url = new URL(req.url, "http://localhost:5000");

            const search = (
                url.searchParams.get("search") || ""
            ).trim();

            const role = (
                url.searchParams.get("role") || "all"
            ).toLowerCase();

            const status = (
                url.searchParams.get("status") || "all"
            ).toLowerCase();

            if (!["all", "student", "instructor"].includes(role)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Invalid role filter"
                });
            }

            if (!["all", "active", "inactive"].includes(status)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Invalid status filter"
                });
            }

            const conditions = [
                "role IN ('student', 'instructor')"
            ];

            const values = [];

            if (role !== "all") {
                values.push(role);
                conditions.push(`role = $${values.length}`);
            }

            if (status !== "all") {
                values.push(status === "active");
                conditions.push(`is_active = $${values.length}`);
            }

            if (search) {
                values.push(`%${search}%`);

                conditions.push(`
                    (
                        full_name ILIKE $${values.length}
                        OR email ILIKE $${values.length}
                        OR COALESCE(roll_number, '') ILIKE $${values.length}
                    )
                `);
            }

            const result = await pool.query(`
                SELECT
                    id,
                    full_name,
                    email,
                    role,
                    roll_number,
                    is_active,
                    created_at
                FROM users
                WHERE ${conditions.join(" AND ")}
                ORDER BY id ASC
            `, values);

            return sendResponse(res, 200, {
                success: true,
                message: "Users retrieved successfully",
                total: result.rows.length,
                users: result.rows
            });

        } catch (error) {
            console.error(
                "Admin user management error:",
                error.message
            );

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to retrieve users"
            });
        }
    }

    // 12. INSTRUCTOR DASHBOARD
    if (
        req.method === "GET" &&
        pathname === "/api/instructor/dashboard"
    ) {
        const authenticated = await runMiddleware(
            req, res, authenticateUser
        );

        if (!authenticated) return true;

        const authorized = await runMiddleware(
            req, res, authorizeRoles("instructor")
        );

        if (!authorized) return true;

        return sendResponse(res, 200, {
            success: true,
            message: "Welcome to Instructor Dashboard",
            user: req.user
        });
    }

    // 13. INSTRUCTOR DASHBOARD STATISTICS
    if (
        req.method === "GET" &&
        pathname === "/api/instructor/stats"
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

            const result = await pool.query(`
                SELECT
                    (
                        SELECT COUNT(*)
                        FROM courses
                        WHERE instructor_id = $1
                    ) AS total_courses,

                    (
                        SELECT COUNT(DISTINCT ce.student_id)
                        FROM course_enrollments ce
                        JOIN courses c
                            ON c.id = ce.course_id
                        WHERE c.instructor_id = $1
                          AND ce.status = 'active'
                    ) AS total_students,

                    (
                        SELECT COUNT(*)
                        FROM assessments
                        WHERE instructor_id = $1
                    ) AS total_assessments,

                    (
                        SELECT COUNT(*)
                        FROM course_materials cm
                        JOIN courses c
                            ON c.id = cm.course_id
                        WHERE cm.uploaded_by = $1
                          AND c.instructor_id = $1
                    ) AS total_materials
            `, [instructorId]);

            const stats = result.rows[0];

            return sendResponse(res, 200, {
                success: true,
                message: "Instructor statistics retrieved successfully",
                stats: {
                    total_courses: Number(stats.total_courses),
                    total_students: Number(stats.total_students),
                    total_assessments: Number(stats.total_assessments),
                    total_materials: Number(stats.total_materials)
                }
            });

        } catch (error) {
            console.error(
                "Instructor statistics error:",
                error.message
            );

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to retrieve instructor statistics"
            });
        }
    }

    // 14. ADMIN USER MANAGEMENT - ACTIVATE / DEACTIVATE
    const statusMatch = pathname.match(
        /^\/api\/admin\/users\/(\d+)\/status$/
    );

    if (
        req.method === "PATCH" &&
        statusMatch
    ) {
        const authenticated = await runMiddleware(
            req, res, authenticateUser
        );

        if (!authenticated) return true;

        const authorized = await runMiddleware(
            req, res, authorizeRoles("admin")
        );

        if (!authorized) return true;

        const userId = Number(statusMatch[1]);
        const { is_active } = req.body || {};

        if (typeof is_active !== "boolean") {
            return sendResponse(res, 400, {
                success: false,
                message: "is_active must be true or false"
            });
        }

        try {
            const result = await pool.query(`
                UPDATE users
                SET is_active = $1
                WHERE id = $2
                  AND role IN ('student', 'instructor')
                RETURNING
                    id,
                    full_name,
                    email,
                    role,
                    is_active
            `, [is_active, userId]);

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Student or instructor account not found"
                });
            }

            return sendResponse(res, 200, {
                success: true,
                message: is_active
                    ? "User account activated successfully"
                    : "User account deactivated successfully",
                user: result.rows[0]
            });

        } catch (error) {
            console.error(
                "User status update error:",
                error.message
            );

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to update user account status"
            });
        }
    }

    return false;
};

module.exports = {
    handleUserRoutes
};
