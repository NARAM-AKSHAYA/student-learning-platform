const { pool } = require("../config/database");

const {
    authenticateUser,
    authorizeRoles
} = require("../middleware/authMiddleware");

const runMiddleware = require("../utils/runMiddleware");

const Busboy = require("busboy");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const MATERIAL_DIR = path.join(
    __dirname,
    "../../uploads/learning-materials"
);

const MAX_FILE_SIZE = 50 * 1024 * 1024;

fs.mkdirSync(MATERIAL_DIR, { recursive: true });

const ALLOWED_TYPES = {
    ".pdf": ["application/pdf"],
    ".doc": ["application/msword"],
    ".docx": [
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ],
    ".ppt": ["application/vnd.ms-powerpoint"],
    ".pptx": [
        "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    ],
    ".txt": ["text/plain"],
    ".png": ["image/png"],
    ".jpg": ["image/jpeg"],
    ".jpeg": ["image/jpeg"],
    ".webp": ["image/webp"],
    ".mp4": ["video/mp4"]
};

// ============================================
// COMMON RESPONSE
// ============================================

const sendResponse = (res, status, data) => {
    if (res.headersSent || res.destroyed) return;

    res.writeHead(status, {
        "Content-Type": "application/json"
    });

    res.end(JSON.stringify(data));
};

// ============================================
// PARSE FILE UPLOAD
// ============================================

const parseUpload = (req) => {
    return new Promise((resolve, reject) => {
        let busboy;

        try {
            busboy = Busboy({
                headers: req.headers,
                limits: {
                    fileSize: MAX_FILE_SIZE,
                    files: 1,
                    fields: 5
                }
            });
        } catch (error) {
            return reject(new Error("Invalid multipart upload"));
        }

        const fields = {};
        let uploadedFile = null;
        let writePromise = Promise.resolve();
        let uploadError = null;

        busboy.on("field", (name, value) => {
            fields[name] = value;
        });

        busboy.on("file", (fieldName, file, info) => {
            if (fieldName !== "file") {
                uploadError = new Error(
                    "File field must be named file"
                );

                file.resume();
                return;
            }

            const originalName = path.basename(info.filename || "");
            const extension = path.extname(originalName).toLowerCase();
            const mimeType = info.mimeType || "";

            if (!ALLOWED_TYPES[extension]) {
                uploadError = new Error("Unsupported file format");
                file.resume();
                return;
            }

            if (
                mimeType &&
                !ALLOWED_TYPES[extension].includes(mimeType)
            ) {
                uploadError = new Error(
                    "File type does not match its extension"
                );

                file.resume();
                return;
            }

            const filename = `${crypto.randomUUID()}${extension}`;

            const filePath = path.join(
                MATERIAL_DIR,
                filename
            );

            const writeStream = fs.createWriteStream(filePath, {
                flags: "wx"
            });

            uploadedFile = {
                filename,
                originalName,
                extension,
                mimeType,
                filePath,
                truncated: false
            };

            file.on("limit", () => {
                uploadedFile.truncated = true;

                uploadError = new Error(
                    "File exceeds the 50 MB limit"
                );
            });

            file.on("error", (error) => {
                uploadError = error;
            });

            writeStream.on("error", (error) => {
                uploadError = error;
            });

            file.pipe(writeStream);

            writePromise = new Promise((resolveWrite, rejectWrite) => {
                writeStream.on("finish", resolveWrite);
                writeStream.on("error", rejectWrite);
            });
        });

        busboy.on("filesLimit", () => {
            uploadError = new Error(
                "Only one file can be uploaded"
            );
        });

        busboy.on("fieldsLimit", () => {
            uploadError = new Error("Too many form fields");
        });

        busboy.on("error", (error) => {
            reject(error);
        });

        busboy.on("close", async () => {
            try {
                await writePromise;

                if (uploadError) {
                    throw uploadError;
                }

                if (!uploadedFile) {
                    throw new Error("Please select a file");
                }

                if (uploadedFile.truncated) {
                    throw new Error(
                        "File exceeds the 50 MB limit"
                    );
                }

                resolve({
                    fields,
                    file: uploadedFile
                });

            } catch (error) {
                if (uploadedFile?.filePath) {
                    await fs.promises.unlink(
                        uploadedFile.filePath
                    ).catch(() => {});
                }

                reject(error);
            }
        });

        req.pipe(busboy);
    });
};

// ============================================
// REMOVE STORED FILE
// ============================================

const removeStoredFile = async (fileUrl) => {
    if (!fileUrl) return;

    const filename = path.basename(fileUrl);

    if (filename !== fileUrl) return;

    const filePath = path.join(MATERIAL_DIR, filename);

    await fs.promises.unlink(filePath).catch((error) => {
        if (error.code !== "ENOENT") {
            console.error(
                "File deletion error:",
                error.message
            );
        }
    });
};

// ============================================
// HANDLE MATERIAL ROUTES
// ============================================

const handleMaterialRoutes = async (req, res, pathname) => {

    // ============================================
    // STUDENT: VIEW LEARNING MATERIALS
    // ============================================

    const isStudentMaterialRoute =
        pathname === "/api/student/materials" ||
        /^\/api\/student\/materials\/\d+\/download$/.test(pathname);

    if (isStudentMaterialRoute) {

        if (req.method !== "GET") {
            return sendResponse(res, 405, {
                success: false,
                message: "Method not allowed"
            });
        }

        // STUDENT AUTHENTICATION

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

        const studentId = req.user.id;

        try {

            // ============================================
            // 1. STUDENT MATERIAL LIST
            // ============================================

            if (pathname === "/api/student/materials") {

                const url = new URL(
                    req.url,
                    "http://localhost:5000"
                );

                const search = (
                    url.searchParams.get("search") || ""
                ).trim();

                const result = await pool.query(`
                    SELECT
                        cm.id,
                        cm.course_id,
                        cm.title,
                        cm.material_type,
                        cm.file_url,
                        cm.content_text,
                        cm.created_at,
                        c.title AS course_title
                    FROM course_materials cm
                    INNER JOIN courses c
                        ON c.id = cm.course_id
                    INNER JOIN course_enrollments ce
                        ON ce.course_id = c.id
                    WHERE
                        ce.student_id = $1
                        AND ce.status = 'active'
                        AND c.status IN ('active', 'published')
                        AND (
                            cm.title ILIKE $2
                            OR c.title ILIKE $2
                        )
                    ORDER BY cm.created_at DESC
                `, [
                    studentId,
                    `%${search}%`
                ]);

                const materials = result.rows.map((material) => ({
                    ...material,

                    download_url: material.file_url
                        ? `/api/student/materials/${material.id}/download`
                        : null
                }));

                return sendResponse(res, 200, {
                    success: true,
                    message: "Student learning materials retrieved successfully",
                    total: materials.length,
                    materials
                });
            }

            // ============================================
            // 2. STUDENT DOWNLOAD MATERIAL
            // ============================================

            const downloadMatch = pathname.match(
                /^\/api\/student\/materials\/(\d+)\/download$/
            );

            if (downloadMatch) {

                const materialId = Number(downloadMatch[1]);

                const result = await pool.query(`
                    SELECT
                        cm.id,
                        cm.title,
                        cm.file_url,
                        cm.material_type
                    FROM course_materials cm
                    INNER JOIN courses c
                        ON c.id = cm.course_id
                    INNER JOIN course_enrollments ce
                        ON ce.course_id = c.id
                    WHERE
                        cm.id = $1
                        AND ce.student_id = $2
                        AND ce.status = 'active'
                        AND c.status IN ('active', 'published')
                `, [
                    materialId,
                    studentId
                ]);

                if (result.rowCount === 0) {
                    return sendResponse(res, 404, {
                        success: false,
                        message: "Material not found or you are not enrolled in this course"
                    });
                }

                const material = result.rows[0];

                const filename = path.basename(
                    material.file_url || ""
                );

                if (
                    !filename ||
                    filename !== material.file_url.split("/").pop()
                ) {
                    return sendResponse(res, 404, {
                        success: false,
                        message: "Material file not found"
                    });
                }

                const filePath = path.join(
                    MATERIAL_DIR,
                    filename
                );

                try {
                    const stat = await fs.promises.stat(filePath);

                    res.writeHead(200, {
                        "Content-Type": "application/octet-stream",
                        "Content-Length": stat.size,
                        "Content-Disposition":
                            `attachment; filename="${encodeURIComponent(material.title)}${path.extname(filename)}"`,
                        "X-Content-Type-Options": "nosniff"
                    });

                    const stream = fs.createReadStream(filePath);

                    stream.on("error", (error) => {
                        console.error(
                            "Student material download error:",
                            error.message
                        );

                        if (!res.headersSent) {
                            sendResponse(res, 500, {
                                success: false,
                                message: "Unable to download material"
                            });
                        } else {
                            res.destroy();
                        }
                    });

                    stream.pipe(res);
                    return true;

                } catch (error) {

                    if (error.code === "ENOENT") {
                        return sendResponse(res, 404, {
                            success: false,
                            message: "Material file is missing from storage"
                        });
                    }

                    throw error;
                }
            }

        } catch (error) {

            console.error(
                "Student materials error:",
                error
            );

            return sendResponse(res, 500, {
                success: false,
                message: "Unable to retrieve student learning materials"
            });
        }
    }

    // ============================================
    // INSTRUCTOR: LEARNING MATERIALS
    // ============================================

    const isMaterialRoute =
        pathname === "/api/instructor/materials" ||
        pathname.startsWith("/api/instructor/materials/");

    if (!isMaterialRoute) return false;

    // INSTRUCTOR AUTHENTICATION

    const authenticated = await runMiddleware(
        req,
        res,
        authenticateUser
    );

    if (!authenticated) return true;

    const authorized = await runMiddleware(
        req,
        res,
        authorizeRoles("instructor")
    );

    if (!authorized) return true;

    const instructorId = req.user.id;

    try {

        // ============================================
        // 1. LIST INSTRUCTOR MATERIALS
        // ============================================

        if (
            req.method === "GET" &&
            pathname === "/api/instructor/materials"
        ) {

            const url = new URL(
                req.url,
                "http://localhost:5000"
            );

            const search = (
                url.searchParams.get("search") || ""
            ).trim();

            const courseId = url.searchParams.get("course_id");

            const values = [
                instructorId,
                `%${search}%`
            ];

            let courseCondition = "";

            if (courseId) {

                if (!/^\d+$/.test(courseId)) {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Invalid course ID"
                    });
                }

                values.push(Number(courseId));

                courseCondition =
                    `AND cm.course_id = $${values.length}`;
            }

            const result = await pool.query(`
                SELECT
                    cm.id,
                    cm.course_id,
                    cm.uploaded_by,
                    cm.title,
                    cm.material_type,
                    cm.file_url,
                    cm.content_text,
                    cm.created_at,
                    c.title AS course_title
                FROM course_materials cm
                JOIN courses c
                    ON c.id = cm.course_id
                WHERE c.instructor_id = $1
                  AND cm.title ILIKE $2
                  ${courseCondition}
                ORDER BY cm.created_at DESC
            `, values);

            return sendResponse(res, 200, {
                success: true,
                message: "Learning materials retrieved successfully",
                total: result.rows.length,
                materials: result.rows
            });
        }

        // ============================================
        // 2. UPLOAD LEARNING MATERIAL
        // ============================================

        if (
            req.method === "POST" &&
            pathname === "/api/instructor/materials"
        ) {

            const contentType = req.headers["content-type"] || "";

            if (
                !contentType
                    .toLowerCase()
                    .startsWith("multipart/form-data")
            ) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Upload must use multipart/form-data"
                });
            }

            const { fields, file } = await parseUpload(req);

            const courseId = Number(fields.course_id);
            const title = (fields.title || "").trim();
            const contentText = (fields.content_text || "").trim();

            if (!Number.isInteger(courseId) || courseId <= 0) {

                await removeStoredFile(file.filename);

                return sendResponse(res, 400, {
                    success: false,
                    message: "Please select a valid course"
                });
            }

            if (!title || title.length > 200) {

                await removeStoredFile(file.filename);

                return sendResponse(res, 400, {
                    success: false,
                    message: "Title is required and must be under 200 characters"
                });
            }

            const course = await pool.query(`
                SELECT id
                FROM courses
                WHERE id = $1
                  AND instructor_id = $2
            `, [
                courseId,
                instructorId
            ]);

            if (course.rowCount === 0) {

                await removeStoredFile(file.filename);

                return sendResponse(res, 403, {
                    success: false,
                    message: "You cannot upload materials to this course"
                });
            }

            const materialType = file.extension.substring(1);

            const fileUrl =
                `/uploads/learning-materials/${file.filename}`;

            const result = await pool.query(`
                INSERT INTO course_materials (
                    course_id,
                    uploaded_by,
                    title,
                    material_type,
                    file_url,
                    content_text
                )
                VALUES ($1, $2, $3, $4, $5, $6)
                RETURNING *
            `, [
                courseId,
                instructorId,
                title,
                materialType,
                fileUrl,
                contentText || null
            ]);

            return sendResponse(res, 201, {
                success: true,
                message: "Learning material uploaded successfully",
                material: result.rows[0]
            });
        }

        // ============================================
        // 3. DOWNLOAD INSTRUCTOR MATERIAL
        // ============================================

        const downloadMatch = pathname.match(
            /^\/api\/instructor\/materials\/(\d+)\/download$/
        );

        if (req.method === "GET" && downloadMatch) {

            const materialId = Number(downloadMatch[1]);

            const result = await pool.query(`
                SELECT
                    cm.id,
                    cm.title,
                    cm.file_url,
                    cm.material_type
                FROM course_materials cm
                JOIN courses c
                    ON c.id = cm.course_id
                WHERE cm.id = $1
                  AND c.instructor_id = $2
            `, [
                materialId,
                instructorId
            ]);

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Material not found"
                });
            }

            const material = result.rows[0];

            const filename = path.basename(
                material.file_url || ""
            );

            if (
                !filename ||
                filename !== path.basename(material.file_url)
            ) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Material file not found"
                });
            }

            const filePath = path.join(
                MATERIAL_DIR,
                filename
            );

            try {
                const stat = await fs.promises.stat(filePath);

                res.writeHead(200, {
                    "Content-Type": "application/octet-stream",
                    "Content-Length": stat.size,
                    "Content-Disposition":
                        `attachment; filename="${encodeURIComponent(material.title)}${path.extname(filename)}"`,
                    "X-Content-Type-Options": "nosniff"
                });

                const stream = fs.createReadStream(filePath);

                stream.on("error", (error) => {
                    console.error(
                        "Download error:",
                        error.message
                    );

                    if (!res.headersSent) {
                        sendResponse(res, 500, {
                            success: false,
                            message: "Unable to download material"
                        });
                    } else {
                        res.destroy();
                    }
                });

                stream.pipe(res);
                return true;

            } catch (error) {

                if (error.code === "ENOENT") {
                    return sendResponse(res, 404, {
                        success: false,
                        message: "Material file is missing from storage"
                    });
                }

                throw error;
            }
        }

        // ============================================
        // 4. DELETE INSTRUCTOR MATERIAL
        // ============================================

        const deleteMatch = pathname.match(
            /^\/api\/instructor\/materials\/(\d+)$/
        );

        if (req.method === "DELETE" && deleteMatch) {

            const materialId = Number(deleteMatch[1]);

            const result = await pool.query(`
                SELECT
                    cm.id,
                    cm.file_url
                FROM course_materials cm
                JOIN courses c
                    ON c.id = cm.course_id
                WHERE cm.id = $1
                  AND cm.uploaded_by = $2
                  AND c.instructor_id = $2
            `, [
                materialId,
                instructorId
            ]);

            if (result.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Material not found or you cannot delete it"
                });
            }

            await pool.query(
                "DELETE FROM course_materials WHERE id = $1",
                [materialId]
            );

            await removeStoredFile(
                result.rows[0].file_url
            );

            return sendResponse(res, 200, {
                success: true,
                message: "Learning material deleted successfully"
            });
        }

        return sendResponse(res, 405, {
            success: false,
            message: "Method not allowed"
        });

    } catch (error) {

        console.error(
            "Learning materials error:",
            error
        );

        if (error.code === "23503") {
            return sendResponse(res, 400, {
                success: false,
                message: "Invalid course or instructor reference"
            });
        }

        if (
            error.message === "File exceeds the 50 MB limit"
        ) {
            return sendResponse(res, 413, {
                success: false,
                message: error.message
            });
        }

        if (
            error.message === "Unsupported file format" ||
            error.message === "File type does not match its extension" ||
            error.message === "Please select a file" ||
            error.message === "Only one file can be uploaded" ||
            error.message === "Too many form fields" ||
            error.message === "File field must be named file"
        ) {
            return sendResponse(res, 400, {
                success: false,
                message: error.message
            });
        }

        return sendResponse(res, 500, {
            success: false,
            message: "Unable to process learning materials request"
        });
    }
};

module.exports = {
    handleMaterialRoutes
};