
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

// Normalize question text for duplicate detection.
const normalizeQuestion = (text) => {
    return String(text || "")
        .toLowerCase()
        .replace(/<[^>]*>/g, " ")
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
};

// Compare question wording using word similarity.
const calculateSimilarity = (first, second) => {
    const a = normalizeQuestion(first);
    const b = normalizeQuestion(second);

    if (!a || !b) return 0;
    if (a === b) return 1;

    const wordsA = new Set(a.split(" "));
    const wordsB = new Set(b.split(" "));

    const intersection = [...wordsA].filter(
        word => wordsB.has(word)
    ).length;

    const union = new Set([...wordsA, ...wordsB]).size;

    return union ? intersection / union : 0;
};

// Detect duplicates in existing questions and current batch.
const findDuplicates = (questions, existingQuestions) => {
    const accepted = [];
    const duplicates = [];

    for (const question of questions) {
        const duplicateInDatabase = existingQuestions.some(existing =>
            calculateSimilarity(
                question.question_text,
                existing.question_text
            ) >= 0.80
        );

        const duplicateInBatch = accepted.some(existing =>
            calculateSimilarity(
                question.question_text,
                existing.question_text
            ) >= 0.80
        );

        if (duplicateInDatabase || duplicateInBatch) {
            duplicates.push(question.question_text);
        } else {
            accepted.push(question);
        }
    }

    return duplicates;
};

// Parse Gemini JSON safely.
const parseGeminiResponse = (text) => {
    if (!text) {
        throw new Error("Gemini returned an empty response");
    }

    const cleaned = text
        .replace(/```json/gi, "")
        .replace(/```/g, "")
        .trim();

    const start = cleaned.indexOf("[");
    const end = cleaned.lastIndexOf("]");

    if (start === -1 || end === -1 || end < start) {
        throw new Error("Gemini returned an invalid question format");
    }

    return JSON.parse(cleaned.substring(start, end + 1));
};

// Retry temporary Gemini failures.
const generateWithRetry = async (generateRequest, maxAttempts = 3) => {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await generateRequest();
        } catch (error) {
            const message = String(error.message || "");

            const status = Number(
                error.status || error.code || error.error?.code
            );

            const retryable =
                [429, 500, 502, 503, 504].includes(status) ||
                /"code"\s*:\s*(429|500|502|503|504)|UNAVAILABLE|RESOURCE_EXHAUSTED/i.test(message);

            if (!retryable || attempt === maxAttempts) {
                throw error;
            }

            const delay = 2000 * attempt;

            console.warn(
                `[GEMINI RETRY] Attempt ${attempt}. Retrying in ${delay / 1000}s`
            );

            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
};

// Validate generated questions.
const validateQuestions = (questions, type, expectedCount) => {
    if (!Array.isArray(questions) || questions.length !== expectedCount) {
        throw new Error(
            "AI did not generate the requested number of questions"
        );
    }

    return questions.map(q => {
        if (
            !q.question_text ||
            typeof q.question_text !== "string" ||
            !q.question_text.trim()
        ) {
            throw new Error("Generated question has missing question text");
        }

        const question = {
            question_text: q.question_text.trim(),
            option_a: null,
            option_b: null,
            option_c: null,
            option_d: null,
            correct_option: null,
            correct_answer: null,
            explanation: q.explanation || null
        };

        if (type === "mcq") {
            const options = q.options || {};

            const optionA = options.A || options.a;
            const optionB = options.B || options.b;
            const optionC = options.C || options.c;
            const optionD = options.D || options.d;

            const correctOption = String(
                q.correct_option || ""
            ).toUpperCase();

            if (
                !optionA || !optionB || !optionC || !optionD ||
                !["A", "B", "C", "D"].includes(correctOption)
            ) {
                throw new Error("AI generated an invalid MCQ");
            }

            question.option_a = String(optionA);
            question.option_b = String(optionB);
            question.option_c = String(optionC);
            question.option_d = String(optionD);
            question.correct_option = correctOption;

        } else if (type === "true_false") {
            const answer = String(
                q.correct_answer || ""
            ).trim();

            if (!["True", "False"].includes(answer)) {
                throw new Error("AI generated an invalid True/False answer");
            }

            question.correct_answer = answer;

        } else if (type === "short_answer") {
            if (
                !q.correct_answer ||
                !String(q.correct_answer).trim()
            ) {
                throw new Error("AI generated a missing short answer");
            }

            question.correct_answer = String(q.correct_answer).trim();
        }

        return question;
    });
};

// Construct an originality-focused Gemini prompt.
const buildPrompt = (
    courseTitle,
    topicName,
    type,
    level,
    count,
    existingQuestions,
    rejectedQuestions
) => {
    let formatInstructions = "";

    if (type === "mcq") {
        formatInstructions = `
Each question must contain:
"question_text": question,
"options": {
    "A": option,
    "B": option,
    "C": option,
    "D": option
},
"correct_option": "A, B, C or D",
"explanation": short explanation.
`;
    } else if (type === "true_false") {
        formatInstructions = `
Each question must contain:
"question_text": statement,
"correct_answer": "True" or "False",
"explanation": short explanation.
`;
    } else {
        formatInstructions = `
Each question must contain:
"question_text": question,
"correct_answer": expected answer,
"explanation": short explanation.
`;
    }

    const excluded = [
        ...existingQuestions.map(q => q.question_text),
        ...rejectedQuestions
    ];

    return `
Act as an experienced academic instructor and examination designer.

Generate exactly ${count} original questions.

COURSE: ${courseTitle}
TOPIC: ${topicName}
QUESTION TYPE: ${type}
DIFFICULTY: ${level}

ORIGINALITY REQUIREMENTS:

1. Generate genuinely different questions.
2. Do not copy or paraphrase any excluded question.
3. Do not change only names, numbers or wording to create a fake new question.
4. Test different concepts, applications and scenarios.
5. Use different question structures.
6. Avoid repeating the same learning objective.
7. Match the requested difficulty.
8. Ensure every answer is accurate.
9. Generate exactly ${count} questions.
10. Return only valid JSON.

QUESTIONS ALREADY USED OR REJECTED:
${JSON.stringify(excluded)}

${formatInstructions}

Return only a JSON array.
`;
};

const handleAIQuestionRoutes = async (req, res, pathname) => {

    const isAIQuestionRoute =
        pathname === "/api/instructor/ai-questions/topics" ||
        pathname === "/api/instructor/ai-questions/generate" ||
        pathname === "/api/instructor/ai-questions";

    if (!isAIQuestionRoute) return false;

    const authenticated = await runMiddleware(
        req, res, authenticateUser
    );

    if (!authenticated) return true;

    const authorized = await runMiddleware(
        req, res, authorizeRoles("instructor")
    );

    if (!authorized) return true;

    const instructorId = req.user.id;

    try {

        // 1. GET COURSE TOPICS.
        if (
            req.method === "GET" &&
            pathname === "/api/instructor/ai-questions/topics"
        ) {
            const url = new URL(req.url, "http://localhost:5000");
            const courseId = url.searchParams.get("course_id");

            if (!courseId || !/^\d+$/.test(courseId)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Valid course ID is required"
                });
            }

            const course = await pool.query(`
                SELECT id
                FROM courses
                WHERE id = $1
                AND instructor_id = $2
            `, [Number(courseId), instructorId]);

            if (course.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Course not found or not assigned to you"
                });
            }

            const result = await pool.query(`
                SELECT id, topic_name, description
                FROM course_topics
                WHERE course_id = $1
                ORDER BY id ASC
            `, [Number(courseId)]);

            return sendResponse(res, 200, {
                success: true,
                topics: result.rows
            });
        }

        // 2. GENERATE AI QUESTIONS.
        if (
            req.method === "POST" &&
            pathname === "/api/instructor/ai-questions/generate"
        ) {
            const {
                course_id,
                topic_id,
                topic,
                question_type,
                difficulty,
                number_of_questions
            } = req.body;

            const courseId = Number(course_id);
            const count = Number(number_of_questions);
            const type = String(question_type || "").toLowerCase();
            const level = String(difficulty || "").toLowerCase();

            if (!Number.isInteger(courseId) || courseId <= 0) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Valid course is required"
                });
            }

            if (!["mcq", "true_false", "short_answer"].includes(type)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Invalid question type"
                });
            }

            if (!["easy", "medium", "hard"].includes(level)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Invalid difficulty"
                });
            }

            if (!Number.isInteger(count) || count < 1 || count > 20) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Generate between 1 and 20 questions"
                });
            }

            const courseResult = await pool.query(`
                SELECT id, title
                FROM courses
                WHERE id = $1
                AND instructor_id = $2
            `, [courseId, instructorId]);

            if (courseResult.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Course not found or not assigned to you"
                });
            }

            let topicId = null;
            let topicName = String(topic || "").trim();

            if (
                topic_id !== null &&
                topic_id !== undefined &&
                topic_id !== ""
            ) {
                topicId = Number(topic_id);

                if (!Number.isInteger(topicId) || topicId <= 0) {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Invalid topic"
                    });
                }

                const topicResult = await pool.query(`
                    SELECT id, topic_name
                    FROM course_topics
                    WHERE id = $1
                    AND course_id = $2
                `, [topicId, courseId]);

                if (topicResult.rowCount === 0) {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Selected topic does not belong to this course"
                    });
                }

                topicName = topicResult.rows[0].topic_name;
            }

            if (!topicName) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Please select or enter a topic"
                });
            }

            if (!process.env.GEMINI_API_KEY) {
                return sendResponse(res, 500, {
                    success: false,
                    message: "Gemini API key is not configured"
                });
            }

            const historyResult = await pool.query(`
                INSERT INTO ai_generation_history (
                    instructor_id,
                    course_id,
                    topic_id,
                    difficulty,
                    number_of_questions,
                    generation_status,
                    question_type
                )
                VALUES ($1, $2, $3, $4, $5, 'pending', $6)
                RETURNING id
            `, [
                instructorId,
                courseId,
                topicId,
                level,
                count,
                type
            ]);

            const historyId = historyResult.rows[0].id;

            try {

                const { GoogleGenAI } = await import("@google/genai");

                const ai = new GoogleGenAI({
                    apiKey: process.env.GEMINI_API_KEY
                });

                // Fetch existing questions from this course.
                const existingResult = await pool.query(`
                    SELECT question_text
                    FROM questions
                    WHERE course_id = $1
                    ORDER BY created_at DESC
                    LIMIT 500
                `, [courseId]);

                const existingQuestions = existingResult.rows;

                let rejectedQuestions = [];
                let validQuestions = null;

                // Generate up to three batches.
                for (let attempt = 1; attempt <= 3; attempt++) {

                    console.log(
                        `[AI] Generating batch ${attempt} for course ${courseId}`
                    );

                    const prompt = buildPrompt(
                        courseResult.rows[0].title,
                        topicName,
                        type,
                        level,
                        count,
                        existingQuestions,
                        rejectedQuestions
                    );

                    const response = await generateWithRetry(() =>
                        ai.models.generateContent({
                            model: "gemini-3.5-flash-lite",
                            contents: prompt,
                            config: {
                                responseMimeType: "application/json"
                            }
                        })
                    );

                    const generated = parseGeminiResponse(response.text);

                    const questions = validateQuestions(
                        generated,
                        type,
                        count
                    );

                    const duplicates = findDuplicates(
                        questions,
                        existingQuestions
                    );

                    if (duplicates.length === 0) {
                        validQuestions = questions;
                        break;
                    }

                    console.warn(
                        `[AI] ${duplicates.length} duplicate questions detected`
                    );

                    rejectedQuestions.push(...duplicates);
                }

                if (!validQuestions) {
                    throw new Error(
                        "AI could not generate a sufficiently unique question set after three attempts. Try another topic or difficulty."
                    );
                }

                // Save questions only after passing duplicate checks.
                const client = await pool.connect();

                const savedQuestions = [];

                try {
                    await client.query("BEGIN");

                    // Prevent simultaneous generation saves for this course.
                    await client.query(
                        "SELECT pg_advisory_xact_lock($1::bigint)",
                        [courseId]
                    );

                    // Check again because another request may have saved
                    // questions while Gemini was generating.
                    const latestResult = await client.query(`
                        SELECT question_text
                        FROM questions
                        WHERE course_id = $1
                    `, [courseId]);

                    const finalDuplicates = findDuplicates(
                        validQuestions,
                        latestResult.rows
                    );

                    if (finalDuplicates.length > 0) {
                        throw new Error(
                            "Some generated questions were saved by another request. Please generate again."
                        );
                    }

                    for (const question of validQuestions) {
                        const result = await client.query(`
                            INSERT INTO questions (
    course_id,
    topic_id,
    material_id,
    created_by,
    question_text,
    option_a,
    option_b,
    option_c,
    option_d,
    correct_option,
    correct_answer,
    explanation,
    difficulty,
    generation_type,
    approval_status,
    question_type,
    generation_history_id
)
VALUES (
    $1, $2, NULL, $3, $4, $5, $6, $7, $8,
    $9, $10, $11, $12, 'ai', 'approved', $13, $14
)
                            RETURNING *
                        `, [
    courseId,
    topicId,
    instructorId,
    question.question_text,
    question.option_a,
    question.option_b,
    question.option_c,
    question.option_d,
    question.correct_option,
    question.correct_answer,
    question.explanation,
    level,
    type,
    historyId
]);

                        savedQuestions.push(result.rows[0]);
                    }

                    await client.query("COMMIT");

                } catch (error) {
                    await client.query("ROLLBACK");
                    throw error;
                } finally {
                    client.release();
                }

                await pool.query(`
                    UPDATE ai_generation_history
                    SET generation_status = 'completed'
                    WHERE id = $1
                `, [historyId]);

                return sendResponse(res, 201, {
                    success: true,
                    message: "Unique AI questions generated and saved successfully",
                    history_id: historyId,
                    total: savedQuestions.length,
                    questions: savedQuestions
                });

            } catch (error) {

                await pool.query(`
                    UPDATE ai_generation_history
                    SET generation_status = 'failed'
                    WHERE id = $1
                `, [historyId]);

                throw error;
            }
        }

        // 3. VIEW SAVED AI QUESTIONS.
        if (
            req.method === "GET" &&
            pathname === "/api/instructor/ai-questions"
        ) {
            const url = new URL(req.url, "http://localhost:5000");
            const courseId = url.searchParams.get("course_id");

            const values = [instructorId];
            let courseCondition = "";

            if (courseId) {
                if (!/^\d+$/.test(courseId)) {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Invalid course ID"
                    });
                }

                values.push(Number(courseId));
                courseCondition = `AND q.course_id = $${values.length}`;
            }

            const result = await pool.query(`
                SELECT
                    q.id,
                    q.course_id,
                    c.title AS course_title,
                    q.topic_id,
                    ct.topic_name,
                    q.question_text,
                    q.option_a,
                    q.option_b,
                    q.option_c,
                    q.option_d,
                    q.correct_option,
                    q.correct_answer,
                    q.explanation,
                    q.question_type,
                    q.difficulty,
                    q.created_at
                FROM questions q
                INNER JOIN courses c
                    ON c.id = q.course_id
                LEFT JOIN course_topics ct
                    ON ct.id = q.topic_id
                WHERE q.created_by = $1
                AND q.generation_type = 'ai'
                AND q.approval_status = 'approved'
                ${courseCondition}
                ORDER BY q.created_at DESC
            `, values);

            return sendResponse(res, 200, {
                success: true,
                total: result.rows.length,
                questions: result.rows
            });
        }

        return sendResponse(res, 405, {
            success: false,
            message: "Method not allowed"
        });

    } catch (error) {
        console.error(
            "AI Question Generator error:",
            error
        );

        return sendResponse(res, 500, {
            success: false,
            message: error.message ||
                "Unable to process AI question request"
        });
    }
};

module.exports = {
    handleAIQuestionRoutes
};
