
const { handleCourseRoutes } = require("./routes/courseRoutes");
const { handleEnrollmentRoutes } = require("./routes/enrollmentRoutes");
const { handleStudentRoutes } = require("./routes/studentRoutes");
const { handlePerformanceRoutes } = require("./routes/performanceRoutes");
const { handleAIQuestionRoutes } = require("./routes/aiQuestionRoutes");
const {
    handleStudentAIAssistantRoutes
} = require("./routes/studentAIAssistantRoutes");
const {
    handleStudentNotificationsRoutes
} = require("./routes/studentNotificationsRoutes");
const {
    handleStudentSettingsRoutes
} = require("./routes/studentSettingsRoutes");
const { handleAssessmentRoutes } = require("./routes/assessmentRoutes");
const { handleSupportRoutes } = require("./routes/supportRoutes");

require("dotenv").config();

const http = require("http");
const { URL } = require("url");
const fs = require("fs");
const path = require("path");

const { connectDatabase, pool } = require("./config/database");
const { handleAuthRoutes } = require("./routes/authRoutes");
const { handleUserRoutes } = require("./routes/userRoutes");
const { handleMaterialRoutes } = require("./routes/materialRoutes");
const {
    handleAdminAssessmentReportRoutes
} = require("./routes/adminAssessmentReportRoutes");

const PORT = process.env.PORT || 5000;
const MAX_REQUEST_SIZE = 5 * 1024 * 1024;
const allowedOrigins = [
    "http://localhost:5173",
    process.env.FRONTEND_URL
].filter(Boolean);

const PROFILE_IMAGE_DIR = path.join(
    __dirname,
    "../uploads/profile-images"
);

fs.mkdirSync(PROFILE_IMAGE_DIR, { recursive: true });

const sendJson = (res, statusCode, data) => {
    if (res.headersSent || res.destroyed) return;

    res.writeHead(statusCode, {
        "Content-Type": "application/json"
    });

    res.end(JSON.stringify(data));
};

const parseRequestBody = (req) => {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let totalSize = 0;
        let finished = false;

        req.on("data", (chunk) => {
            if (finished) return;

            totalSize += chunk.length;

            if (totalSize > MAX_REQUEST_SIZE) {
                finished = true;
                reject(new Error("Request body too large"));
                req.resume();
                return;
            }

            chunks.push(chunk);
        });

        req.on("end", () => {
            if (finished) return;

            try {
                const body = Buffer.concat(chunks).toString("utf8");
                resolve(body ? JSON.parse(body) : {});
            } catch {
                reject(new Error("Invalid JSON"));
            }
        });

        req.on("error", (error) => {
            if (!finished) {
                finished = true;
                reject(error);
            }
        });
    });
};

// Serve uploaded profile pictures
const serveProfileImage = async (res, pathname) => {
    const filename = pathname.replace(
        "/uploads/profile-images/",
        ""
    );

    if (!/^[a-f0-9-]+\.(png|jpg|jpeg|webp)$/i.test(filename)) {
        sendJson(res, 400, {
            success: false,
            message: "Invalid image path"
        });
        return true;
    }

    const imagePath = path.join(PROFILE_IMAGE_DIR, filename);

    try {
        const imageBuffer = await fs.promises.readFile(imagePath);
        const extension = path.extname(filename).toLowerCase();

        const contentTypes = {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp"
        };

        res.writeHead(200, {
            "Content-Type": contentTypes[extension],
            "Content-Length": imageBuffer.length,
            "Cache-Control": "public, max-age=3600",
            "X-Content-Type-Options": "nosniff"
        });

        res.end(imageBuffer);
    } catch (error) {
        if (error.code === "ENOENT") {
            sendJson(res, 404, {
                success: false,
                message: "Profile picture not found"
            });
            return true;
        }

        throw error;
    }

    return true;
};

// Create HTTP server
const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;

if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
}

res.setHeader("Vary", "Origin");

    res.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, PATCH, DELETE, OPTIONS"
    );

    res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization"
    );

    if (req.method === "OPTIONS") {
        return res.writeHead(204).end();
    }

    const parsedUrl = new URL(
        req.url,
        `http://${req.headers.host || "localhost"}`
    );

    const pathname = parsedUrl.pathname;

    try {
        // 1. API HEALTH CHECK
        if (req.method === "GET" && pathname === "/api/health") {
            return sendJson(res, 200, {
                success: true,
                message: "Student Learning Platform API is running"
            });
        }

        // 2. DATABASE HEALTH CHECK
        if (
            req.method === "GET" &&
            pathname === "/api/health/database"
        ) {
            await pool.query("SELECT 1");

            return sendJson(res, 200, {
                success: true,
                message: "PostgreSQL connection is working"
            });
        }

        // 3. SERVE PROFILE PICTURES
        if (
            req.method === "GET" &&
            pathname.startsWith("/uploads/profile-images/")
        ) {
            return await serveProfileImage(res, pathname);
        }

        // 4. PARSE REQUEST BODY
        if (["POST", "PUT", "PATCH"].includes(req.method)) {
            const contentType = req.headers["content-type"] || "";

            if (
                contentType.toLowerCase().startsWith("multipart/form-data")
            ) {
                req.body = {};
            } else {
                req.body = await parseRequestBody(req);
            }
        } else {
            req.body = {};
        }

        // 5. AUTHENTICATION ROUTES
        const authHandled = await handleAuthRoutes(req, res, pathname);
        if (authHandled) return;

        // 6. USER AND PROFILE ROUTES
        const userHandled = await handleUserRoutes(req, res, pathname);
        if (userHandled) return;

        // 7. LEARNING MATERIALS ROUTES
        const materialHandled = await handleMaterialRoutes(req, res, pathname);
        if (materialHandled) return;

        // 8. COURSE MANAGEMENT ROUTES
        const courseHandled = await handleCourseRoutes(req, res, pathname);
        if (courseHandled) return;

        // 9. ENROLLMENT MANAGEMENT ROUTES
        const enrollmentHandled = await handleEnrollmentRoutes(req, res, pathname);
        if (enrollmentHandled) return;

        // 10. STUDENT MODULE ROUTES
        const studentHandled = await handleStudentRoutes(req, res, pathname);
        if (studentHandled) return;

        // 11. STUDENT AI LEARNING ASSISTANT
        const studentAIHandled =
            await handleStudentAIAssistantRoutes(req, res, pathname);
        if (studentAIHandled) return;

        // 12. STUDENT NOTIFICATIONS
        const studentNotificationsHandled =
            await handleStudentNotificationsRoutes(req, res, pathname);
        if (studentNotificationsHandled) return;

        // 13. STUDENT SETTINGS
        const studentSettingsHandled =
            await handleStudentSettingsRoutes(req, res, pathname);
        if (studentSettingsHandled) return;

        // 14. PERFORMANCE REPORTS
        const performanceHandled =
            await handlePerformanceRoutes(req, res, pathname);
        if (performanceHandled) return;

        // 15. AI QUESTION GENERATOR
        const aiQuestionHandled =
            await handleAIQuestionRoutes(req, res, pathname);
        if (aiQuestionHandled) return;

        // 16. ASSESSMENT MANAGEMENT
        const assessmentHandled =
            await handleAssessmentRoutes(req, res, pathname);
        if (assessmentHandled) return;

        // 17. ADMIN ASSESSMENT REPORTS
        const adminAssessmentReportHandled =
            await handleAdminAssessmentReportRoutes(req, res, pathname);
        if (adminAssessmentReportHandled) return;

        // 18. STUDENT AND INSTRUCTOR SUPPORT
        const supportHandled =
            await handleSupportRoutes(req, res, pathname);
        if (supportHandled) return;

        // UNKNOWN API ROUTE
        console.warn(
            `[404] API route not found: ${req.method} ${pathname}`
        );

        return sendJson(res, 404, {
            success: false,
            message: "API route not found"
        });

    } catch (error) {
        console.error("Request error:", error.message);

        if (!res.headersSent && !res.destroyed) {
            const statusCode =
                error.message === "Invalid JSON" ? 400 :
                error.message === "Request body too large" ? 413 : 500;

            return sendJson(res, statusCode, {
                success: false,
                message: statusCode === 500
                    ? "Internal server error"
                    : error.message
            });
        }
    }
});

// Start backend server
const startServer = async () => {
    try {
        if (!process.env.JWT_SECRET) {
            throw new Error("JWT_SECRET is missing from .env");
        }

        await connectDatabase();

        server.listen(PORT, () => {
            console.log("------------------------------------");
            console.log("Student Learning Platform Backend");
            console.log(`Backend running at http://localhost:${PORT}`);
            console.log(
                `Maximum request size: ${MAX_REQUEST_SIZE / (1024 * 1024)} MB`
            );
            console.log("------------------------------------");
        });
    } catch (error) {
        console.error("Server startup failed:", error.message);
        process.exit(1);
    }
};

startServer();
