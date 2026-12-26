const { pool } = require("../config/database");

const {
    authenticateUser,
    authorizeRoles
} = require("../middleware/authMiddleware");

const runMiddleware = require("../utils/runMiddleware");

const BASE_PATH = "/api/instructor/assessments";
const STUDENT_BASE_PATH = "/api/student/assessments";

// ==================================================
// COMMON HELPERS
// ==================================================

const sendResponse = (res, status, data) => {
    return res.writeHead(status, {
        "Content-Type": "application/json"
    }).end(JSON.stringify(data));
};

const getStudentAssessment = async (assessmentId, studentId) => {
    const result = await pool.query(`
        SELECT a.*, c.title AS course_title
        FROM assessments a
        INNER JOIN courses c ON c.id = a.course_id
        INNER JOIN course_enrollments ce
            ON ce.course_id = a.course_id
           AND ce.student_id = $2
           AND ce.status = 'active'
        WHERE a.id = $1
          AND a.status IN ('published', 'closed')
    `, [assessmentId, studentId]);

    return result.rows[0] || null;
};

// ==================================================
// STUDENT ANSWER VALIDATION
// ==================================================

const validateStudentAnswers = (answers, questionIds) => {
    if (!Array.isArray(answers)) {
        return "Answers must be provided as an array.";
    }

    const seen = new Set();

    for (const answer of answers) {
        const questionId = Number(answer.question_id);
        const selectedOption = String(
            answer.selected_option || ""
        ).trim().toUpperCase();

        if (
            !Number.isInteger(questionId) ||
            !questionIds.has(questionId)
        ) {
            return "An answer contains an invalid question ID.";
        }

        if (!["A", "B", "C", "D"].includes(selectedOption)) {
            return "Select a valid option (A, B, C or D).";
        }

        if (seen.has(questionId)) {
            return "Duplicate answers for a question are not allowed.";
        }

        seen.add(questionId);
    }

    return null;
};

// ==================================================
// FINALIZE AND GRADE STUDENT ATTEMPT
// ==================================================

const finalizeStudentAttempt = async (
    client,
    assessment,
    attemptId,
    finalStatus = "auto_submitted"
) => {
    const questionsResult = await client.query(`
        SELECT
            aq.question_id,
            aq.marks,
            q.correct_option,
            latest_answer.id AS answer_id,
            latest_answer.selected_option
        FROM assessment_questions aq
        INNER JOIN questions q
            ON q.id = aq.question_id
        LEFT JOIN LATERAL (
            SELECT id, selected_option
            FROM student_answers
            WHERE attempt_id = $2
              AND question_id = aq.question_id
            ORDER BY id DESC
            LIMIT 1
        ) latest_answer ON true
        WHERE aq.assessment_id = $1
        ORDER BY aq.question_order ASC
    `, [assessment.id, attemptId]);

    let obtainedMarks = 0;

    for (const question of questionsResult.rows) {
        const selectedOption = question.selected_option
            ? String(question.selected_option).trim().toUpperCase()
            : null;

        const correctOption = String(
            question.correct_option || ""
        ).trim().toUpperCase();

        const isCorrect =
            selectedOption !== null &&
            selectedOption === correctOption;

        const marksAwarded = isCorrect
            ? Number(question.marks)
            : 0;

        obtainedMarks += marksAwarded;

        if (question.answer_id) {
            await client.query(`
                UPDATE student_answers
                SET is_correct = $1,
                    marks_awarded = $2
                WHERE id = $3
            `, [
                isCorrect,
                marksAwarded,
                question.answer_id
            ]);
        }
    }

    const totalMarks = Number(assessment.total_marks);

    const percentage = totalMarks > 0
        ? Number(
            ((obtainedMarks / totalMarks) * 100).toFixed(2)
        )
        : 0;

    const resultStatus = assessment.results_released
        ? (percentage >= 50 ? "passed" : "failed")
        : "pending";

    const existingResult = await client.query(`
        SELECT id
        FROM assessment_results
        WHERE attempt_id = $1
        LIMIT 1
    `, [attemptId]);

    if (existingResult.rowCount === 0) {
        await client.query(`
            INSERT INTO assessment_results (
                attempt_id,
                total_marks,
                obtained_marks,
                percentage,
                result_status,
                published_at
            )
            VALUES (
                $1, $2, $3, $4, $5,
                CASE WHEN $6 = true THEN NOW() ELSE NULL END
            )
        `, [
            attemptId,
            totalMarks,
            obtainedMarks,
            percentage,
            resultStatus,
            assessment.results_released
        ]);
    } else {
        await client.query(`
            UPDATE assessment_results
            SET total_marks = $1,
                obtained_marks = $2,
                percentage = $3,
                result_status = $4,
                published_at = CASE
                    WHEN $5 = true THEN COALESCE(published_at, NOW())
                    ELSE NULL
                END
            WHERE attempt_id = $6
        `, [
            totalMarks,
            obtainedMarks,
            percentage,
            resultStatus,
            assessment.results_released,
            attemptId
        ]);
    }

    await client.query(`
        UPDATE assessment_attempts
        SET status = $1,
            submitted_at = COALESCE(submitted_at, NOW())
        WHERE id = $2
    `, [finalStatus, attemptId]);

    return {
        attempt_id: attemptId,
        total_marks: totalMarks,
        obtained_marks: obtainedMarks,
        percentage,
        result_status: resultStatus
    };
};

// ==================================================
// STUDENT ROUTES
// ==================================================

const handleStudentAssessmentRoutes = async (req, res, pathname) => {
    if (!pathname.startsWith(STUDENT_BASE_PATH)) {
        return false;
    }

    const authenticated = await runMiddleware(
        req, res, authenticateUser
    );

    if (!authenticated) return true;

    const authorized = await runMiddleware(
        req, res, authorizeRoles("student")
    );

    if (!authorized) return true;

    const studentId = req.user.id;

    try {
        // ----------------------------------------------
        // 1. GET STUDENT ASSESSMENTS
        // ----------------------------------------------

        if (
            req.method === "GET" &&
            pathname === STUDENT_BASE_PATH
        ) {
            const result = await pool.query(`
                SELECT
                    a.id,
                    a.course_id,
                    a.title,
                    a.description,
                    a.duration_minutes,
                    a.total_marks,
                    a.start_time,
                    a.end_time,
                    a.status,
                    a.results_released,
                    a.created_at,
                    c.title AS course_title,

                    COALESCE(qc.question_count, 0)::INTEGER
                        AS question_count,

                    latest.id AS attempt_id,
                    latest.status AS attempt_status,
                    latest.started_at,
                    latest.expires_at,
                    latest.submitted_at,

                    CASE
                        WHEN a.results_released = true
                        THEN latest_result.percentage
                        ELSE NULL
                    END AS percentage,

                    CASE
                        WHEN a.results_released = true
                        THEN latest_result.obtained_marks
                        ELSE NULL
                    END AS obtained_marks,

                    CASE
                        WHEN a.results_released = true
                        THEN latest_result.result_status
                        WHEN latest_result.result_status IS NOT NULL
                        THEN 'pending'
                        ELSE NULL
                    END AS result_status

                FROM assessments a

                INNER JOIN courses c
                    ON c.id = a.course_id

                INNER JOIN course_enrollments ce
                    ON ce.course_id = a.course_id
                   AND ce.student_id = $1
                   AND ce.status = 'active'

                LEFT JOIN LATERAL (
                    SELECT COUNT(*)::INTEGER AS question_count
                    FROM assessment_questions
                    WHERE assessment_id = a.id
                ) qc ON true

                LEFT JOIN LATERAL (
                    SELECT *
                    FROM assessment_attempts
                    WHERE assessment_id = a.id
                      AND student_id = $1
                    ORDER BY id DESC
                    LIMIT 1
                ) latest ON true

                LEFT JOIN LATERAL (
                    SELECT
                        ar.percentage,
                        ar.obtained_marks,
                        ar.result_status
                    FROM assessment_results ar
                    INNER JOIN assessment_attempts aa
                        ON aa.id = ar.attempt_id
                    WHERE aa.assessment_id = a.id
                      AND aa.student_id = $1
                      AND aa.status IN ('submitted', 'auto_submitted')
                    ORDER BY aa.id DESC
                    LIMIT 1
                ) latest_result ON true

                WHERE a.status IN ('published', 'closed')
                ORDER BY a.created_at DESC
            `, [studentId]);

            return sendResponse(res, 200, {
                success: true,
                assessments: result.rows
            });
        }

        // ----------------------------------------------
        // 2. GET STUDENT RESULT
        // ----------------------------------------------

        const resultMatch = pathname.match(
            /^\/api\/student\/assessments\/(\d+)\/result$/
        );

        if (req.method === "GET" && resultMatch) {
            const assessmentId = Number(resultMatch[1]);

            const assessment = await getStudentAssessment(
                assessmentId,
                studentId
            );

            if (!assessment) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Assessment not found or you are not enrolled."
                });
            }

            // First check whether the student actually submitted.
            // Do this BEFORE checking whether results are released.
            const attemptResult = await pool.query(`
                SELECT
                    aa.id AS attempt_id,
                    aa.submitted_at,
                    ar.total_marks,
                    ar.obtained_marks,
                    ar.percentage,
                    ar.result_status,
                    ar.published_at
                FROM assessment_attempts aa
                INNER JOIN assessment_results ar
                    ON ar.attempt_id = aa.id
                WHERE aa.assessment_id = $1
                  AND aa.student_id = $2
                  AND aa.status IN ('submitted', 'auto_submitted')
                ORDER BY aa.id DESC
                LIMIT 1
            `, [assessmentId, studentId]);

            // No submitted attempt/result means no result exists.
            if (attemptResult.rowCount === 0) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "No submitted assessment result found."
                });
            }

            const attempt = attemptResult.rows[0];

            // Results are not released.
            // Return only safe information. Do not expose marks,
            // percentage, correct answers or explanations.
            if (!assessment.results_released) {
                return sendResponse(res, 200, {
                    success: true,
                    assessment: {
                        id: assessment.id,
                        title: assessment.title,
                        course_title: assessment.course_title
                    },
                    result: {
                        attempt_id: attempt.attempt_id,
                        submitted_at: attempt.submitted_at,
                        result_status: "pending"
                    },
                    answers: [],
                    results_released: false
                });
            }

            // Results have been released. Fetch the detailed review.
            const answers = await pool.query(`
                SELECT
                    q.id AS question_id,
                    q.question_text,
                    q.option_a,
                    q.option_b,
                    q.option_c,
                    q.option_d,
                    q.correct_option,
                    q.explanation,
                    latest_answer.selected_option,
                    latest_answer.is_correct,
                    latest_answer.marks_awarded,
                    aq.marks
                FROM assessment_questions aq
                INNER JOIN questions q
                    ON q.id = aq.question_id
                LEFT JOIN LATERAL (
                    SELECT
                        selected_option,
                        is_correct,
                        marks_awarded
                    FROM student_answers
                    WHERE attempt_id = $2
                      AND question_id = q.id
                    ORDER BY id DESC
                    LIMIT 1
                ) latest_answer ON true
                WHERE aq.assessment_id = $1
                ORDER BY aq.question_order ASC
            `, [assessmentId, attempt.attempt_id]);

            return sendResponse(res, 200, {
                success: true,
                assessment: {
                    id: assessment.id,
                    title: assessment.title,
                    course_title: assessment.course_title
                },
                result: attempt,
                answers: answers.rows,
                results_released: true
            });
        }

        // ----------------------------------------------
        // 3. GET ASSESSMENT DETAILS AND SAVED ANSWERS
        // ----------------------------------------------

        const detailMatch = pathname.match(
            /^\/api\/student\/assessments\/(\d+)$/
        );

        if (req.method === "GET" && detailMatch) {
            const assessmentId = Number(detailMatch[1]);

            const assessment = await getStudentAssessment(
                assessmentId,
                studentId
            );

            if (!assessment) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Assessment not found or you are not enrolled."
                });
            }

            const questions = await pool.query(`
                SELECT
                    q.id AS question_id,
                    aq.marks,
                    aq.question_order,
                    q.question_text,
                    q.question_type,
                    q.option_a,
                    q.option_b,
                    q.option_c,
                    q.option_d,
                    q.difficulty
                FROM assessment_questions aq
                INNER JOIN questions q
                    ON q.id = aq.question_id
                WHERE aq.assessment_id = $1
                ORDER BY aq.question_order ASC
            `, [assessmentId]);

            const latestAttempt = await pool.query(`
                SELECT
                    id,
                    started_at,
                    expires_at,
                    submitted_at,
                    status
                FROM assessment_attempts
                WHERE assessment_id = $1
                  AND student_id = $2
                ORDER BY id DESC
                LIMIT 1
            `, [assessmentId, studentId]);

            const attempt = latestAttempt.rows[0] || null;

            let savedAnswers = [];

            if (attempt) {
                const savedAnswersResult = await pool.query(`
                    SELECT DISTINCT ON (question_id)
                        question_id,
                        selected_option
                    FROM student_answers
                    WHERE attempt_id = $1
                    ORDER BY question_id, id DESC
                `, [attempt.id]);

                savedAnswers = savedAnswersResult.rows;
            }

            return sendResponse(res, 200, {
                success: true,
                assessment: {
                    id: assessment.id,
                    course_id: assessment.course_id,
                    course_title: assessment.course_title,
                    title: assessment.title,
                    description: assessment.description,
                    duration_minutes: assessment.duration_minutes,
                    total_marks: assessment.total_marks,
                    start_time: assessment.start_time,
                    end_time: assessment.end_time,
                    status: assessment.status,
                    results_released: assessment.results_released
                },
                questions: questions.rows,
                attempt,
                savedAnswers
            });
        }

        // ----------------------------------------------
        // 4. MATCH STUDENT ACTION ROUTES
        // ----------------------------------------------

        const actionMatch = pathname.match(
            /^\/api\/student\/assessments\/(\d+)\/(start|answers|submit)$/
        );

        if (!actionMatch) {
            return sendResponse(res, 404, {
                success: false,
                message: "Student assessment route not found."
            });
        }

        const assessmentId = Number(actionMatch[1]);
        const action = actionMatch[2];

        // ----------------------------------------------
        // 5. START OR RESUME ASSESSMENT
        // ----------------------------------------------

        if (req.method === "POST" && action === "start") {
            const client = await pool.connect();

            try {
                await client.query("BEGIN");

                await client.query(
                    `SELECT pg_advisory_xact_lock($1, $2)`,
                    [studentId, assessmentId]
                );

                const assessmentResult = await client.query(`
                    SELECT a.*
                    FROM assessments a
                    INNER JOIN course_enrollments ce
                        ON ce.course_id = a.course_id
                       AND ce.student_id = $2
                       AND ce.status = 'active'
                    WHERE a.id = $1
                      AND a.status = 'published'
                    FOR SHARE OF a
                `, [assessmentId, studentId]);

                if (assessmentResult.rowCount === 0) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 404, {
                        success: false,
                        message: "Assessment not found, not published, or you are not enrolled."
                    });
                }

                const assessment = assessmentResult.rows[0];

                const activeAttempt = await client.query(`
                    SELECT *
                    FROM assessment_attempts
                    WHERE assessment_id = $1
                      AND student_id = $2
                      AND status = 'in_progress'
                    ORDER BY id DESC
                    LIMIT 1
                    FOR UPDATE
                `, [assessmentId, studentId]);

                if (activeAttempt.rowCount > 0) {
                    const existingAttempt = activeAttempt.rows[0];

                    if (
                        new Date(existingAttempt.expires_at).getTime() <=
                        Date.now()
                    ) {
                        const finalResult = await finalizeStudentAttempt(
                            client,
                            assessment,
                            existingAttempt.id,
                            "auto_submitted"
                        );

                        await client.query("COMMIT");

                        return sendResponse(res, 409, {
                            success: false,
                            expired: true,
                            message: "Your previous attempt has expired and has been automatically submitted.",
                            result: finalResult
                        });
                    }

                    await client.query("COMMIT");

                    return sendResponse(res, 200, {
                        success: true,
                        message: "Resuming your existing assessment.",
                        attempt: existingAttempt
                    });
                }

                // Do not allow a second attempt after submission.
                const previousAttempt = await client.query(`
                    SELECT id, status
                    FROM assessment_attempts
                    WHERE assessment_id = $1
                      AND student_id = $2
                      AND status IN ('submitted', 'auto_submitted')
                    ORDER BY id DESC
                    LIMIT 1
                `, [assessmentId, studentId]);

                if (previousAttempt.rowCount > 0) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 409, {
                        success: false,
                        message: "You have already submitted this assessment."
                    });
                }

                const timing = await client.query(`
                    SELECT
                        CASE
                            WHEN $1::TIMESTAMP IS NULL THEN true
                            ELSE NOW() >= $1::TIMESTAMP
                        END AS start_allowed,
                        CASE
                            WHEN $2::TIMESTAMP IS NULL THEN true
                            ELSE NOW() <= $2::TIMESTAMP
                        END AS end_allowed
                `, [
                    assessment.start_time,
                    assessment.end_time
                ]);

                if (
                    !timing.rows[0].start_allowed ||
                    !timing.rows[0].end_allowed
                ) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 400, {
                        success: false,
                        message: "This assessment is not currently available."
                    });
                }

                const attemptResult = await client.query(`
                    INSERT INTO assessment_attempts (
                        assessment_id,
                        student_id,
                        started_at,
                        expires_at,
                        status
                    )
                    VALUES (
                        $1,
                        $2,
                        NOW(),
                        NOW() + ($3 * INTERVAL '1 minute'),
                        'in_progress'
                    )
                    RETURNING *
                `, [
                    assessmentId,
                    studentId,
                    assessment.duration_minutes
                ]);

                await client.query("COMMIT");

                return sendResponse(res, 201, {
                    success: true,
                    message: "Assessment started successfully.",
                    attempt: attemptResult.rows[0]
                });

            } catch (error) {
                await client.query("ROLLBACK");
                throw error;
            } finally {
                client.release();
            }
        }

        // ----------------------------------------------
        // 6. SAVE ANSWERS DURING THE ASSESSMENT
        // ----------------------------------------------

        if (req.method === "POST" && action === "answers") {
            const answers = (req.body || {}).answers;

            if (!Array.isArray(answers)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Answers must be provided as an array."
                });
            }

            const client = await pool.connect();

            try {
                await client.query("BEGIN");

                const assessmentResult = await client.query(`
                    SELECT a.*
                    FROM assessments a
                    INNER JOIN course_enrollments ce
                        ON ce.course_id = a.course_id
                       AND ce.student_id = $2
                       AND ce.status = 'active'
                    WHERE a.id = $1
                    FOR SHARE OF a
                `, [assessmentId, studentId]);

                if (assessmentResult.rowCount === 0) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 404, {
                        success: false,
                        message: "Assessment not found or you are not enrolled."
                    });
                }

                const assessment = assessmentResult.rows[0];

                const attemptResult = await client.query(`
                    SELECT *
                    FROM assessment_attempts
                    WHERE assessment_id = $1
                      AND student_id = $2
                      AND status = 'in_progress'
                    ORDER BY id DESC
                    LIMIT 1
                    FOR UPDATE
                `, [assessmentId, studentId]);

                if (attemptResult.rowCount === 0) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 400, {
                        success: false,
                        message: "No active assessment attempt was found."
                    });
                }

                const attempt = attemptResult.rows[0];

                if (
                    new Date(attempt.expires_at).getTime() <= Date.now()
                ) {
                    const finalResult = await finalizeStudentAttempt(
                        client,
                        assessment,
                        attempt.id,
                        "auto_submitted"
                    );

                    await client.query("COMMIT");

                    return sendResponse(res, 409, {
                        success: false,
                        expired: true,
                        message: "The assessment time has expired. Your saved answers have been automatically submitted.",
                        result: finalResult
                    });
                }

                const questionResult = await client.query(`
                    SELECT aq.question_id
                    FROM assessment_questions aq
                    WHERE aq.assessment_id = $1
                `, [assessmentId]);

                const questionIds = new Set(
                    questionResult.rows.map(row => Number(row.question_id))
                );

                const validationError = validateStudentAnswers(
                    answers,
                    questionIds
                );

                if (validationError) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 400, {
                        success: false,
                        message: validationError
                    });
                }

                for (const answer of answers) {
                    const questionId = Number(answer.question_id);
                    const selectedOption = String(
                        answer.selected_option
                    ).trim().toUpperCase();

                    await client.query(`
                        DELETE FROM student_answers
                        WHERE attempt_id = $1
                          AND question_id = $2
                    `, [attempt.id, questionId]);

                    await client.query(`
                        INSERT INTO student_answers (
                            attempt_id,
                            question_id,
                            selected_option,
                            is_correct,
                            marks_awarded,
                            answered_at
                        )
                        VALUES ($1, $2, $3, NULL, 0, NOW())
                    `, [
                        attempt.id,
                        questionId,
                        selectedOption
                    ]);
                }

                await client.query("COMMIT");

                return sendResponse(res, 200, {
                    success: true,
                    message: "Answers saved successfully.",
                    attempt_id: attempt.id,
                    saved_count: answers.length
                });

            } catch (error) {
                await client.query("ROLLBACK");
                throw error;
            } finally {
                client.release();
            }
        }

        // ----------------------------------------------
        // 7. SUBMIT AND GRADE ASSESSMENT
        // ----------------------------------------------

        if (req.method === "POST" && action === "submit") {
            const answers = (req.body || {}).answers;

            if (!Array.isArray(answers)) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Answers must be provided as an array."
                });
            }

            const client = await pool.connect();

            try {
                await client.query("BEGIN");

                const assessmentResult = await client.query(`
                    SELECT a.*
                    FROM assessments a
                    INNER JOIN course_enrollments ce
                        ON ce.course_id = a.course_id
                       AND ce.student_id = $2
                       AND ce.status = 'active'
                    WHERE a.id = $1
                    FOR SHARE OF a
                `, [assessmentId, studentId]);

                if (assessmentResult.rowCount === 0) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 404, {
                        success: false,
                        message: "Assessment not found or you are not enrolled."
                    });
                }

                const assessment = assessmentResult.rows[0];

                const attemptResult = await client.query(`
                    SELECT *
                    FROM assessment_attempts
                    WHERE assessment_id = $1
                      AND student_id = $2
                      AND status = 'in_progress'
                    ORDER BY id DESC
                    LIMIT 1
                    FOR UPDATE
                `, [assessmentId, studentId]);

                if (attemptResult.rowCount === 0) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 400, {
                        success: false,
                        message: "No active assessment attempt was found."
                    });
                }

                const attempt = attemptResult.rows[0];

                if (
                    new Date(attempt.expires_at).getTime() <= Date.now()
                ) {
                    const finalResult = await finalizeStudentAttempt(
                        client,
                        assessment,
                        attempt.id,
                        "auto_submitted"
                    );

                    await client.query("COMMIT");

                    return sendResponse(res, 200, {
                        success: true,
                        expired: true,
                        message: "Time expired. Your saved answers were automatically submitted.",
                        result: finalResult
                    });
                }

                const questionResult = await client.query(`
                    SELECT aq.question_id
                    FROM assessment_questions aq
                    WHERE aq.assessment_id = $1
                `, [assessmentId]);

                const questionIds = new Set(
                    questionResult.rows.map(row => Number(row.question_id))
                );

                const validationError = validateStudentAnswers(
                    answers,
                    questionIds
                );

                if (validationError) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 400, {
                        success: false,
                        message: validationError
                    });
                }

                await client.query(`
                    DELETE FROM student_answers
                    WHERE attempt_id = $1
                `, [attempt.id]);

                for (const answer of answers) {
                    await client.query(`
                        INSERT INTO student_answers (
                            attempt_id,
                            question_id,
                            selected_option,
                            is_correct,
                            marks_awarded,
                            answered_at
                        )
                        VALUES ($1, $2, $3, NULL, 0, NOW())
                    `, [
                        attempt.id,
                        Number(answer.question_id),
                        String(answer.selected_option).trim().toUpperCase()
                    ]);
                }

                const finalResult = await finalizeStudentAttempt(
                    client,
                    assessment,
                    attempt.id,
                    "submitted"
                );

                await client.query("COMMIT");

                return sendResponse(res, 200, {
                    success: true,
                    message: "Assessment submitted successfully.",
                    result: {
                        ...finalResult,
                        results_released: assessment.results_released
                    }
                });

            } catch (error) {
                await client.query("ROLLBACK");
                throw error;
            } finally {
                client.release();
            }
        }

        return sendResponse(res, 404, {
            success: false,
            message: "Student assessment route not found."
        });

    } catch (error) {
        console.error(
            "Student assessment route error:",
            error.message,
            error.stack
        );

        return sendResponse(res, 500, {
            success: false,
            message: "An error occurred while processing your assessment."
        });
    }
};

// ==================================================
// INSTRUCTOR HELPERS
// ==================================================

const getOwnedCourse = async (courseId, instructorId) => {
    const result = await pool.query(`
        SELECT id, title
        FROM courses
        WHERE id = $1
          AND instructor_id = $2
    `, [courseId, instructorId]);

    return result.rows[0] || null;
};

const getOwnedAssessment = async (assessmentId, instructorId) => {
    const result = await pool.query(`
        SELECT *
        FROM assessments
        WHERE id = $1
          AND instructor_id = $2
    `, [assessmentId, instructorId]);

    return result.rows[0] || null;
};

const updateTotalMarks = async (client, assessmentId) => {
    await client.query(`
        UPDATE assessments
        SET total_marks = (
            SELECT COALESCE(SUM(marks), 0)
            FROM assessment_questions
            WHERE assessment_id = $1
        )
        WHERE id = $1
    `, [assessmentId]);
};

const validateQuestionItems = (questions) => {
    if (!Array.isArray(questions) || questions.length === 0) {
        return "Select at least one question.";
    }

    const ids = questions.map(q => Number(q.question_id));

    if (
        ids.some(id => !Number.isInteger(id) || id <= 0) ||
        new Set(ids).size !== ids.length
    ) {
        return "Question IDs must be valid and unique.";
    }

    for (const question of questions) {
        const marks = Number(question.marks ?? 1);

        if (!Number.isInteger(marks) || marks <= 0) {
            return "Every question must have positive whole-number marks.";
        }
    }

    return null;
};

const validateDates = (startTime, endTime) => {
    if (startTime && Number.isNaN(Date.parse(startTime))) {
        return "Invalid assessment start time.";
    }

    if (endTime && Number.isNaN(Date.parse(endTime))) {
        return "Invalid assessment end time.";
    }

    if (
        startTime &&
        endTime &&
        new Date(startTime) >= new Date(endTime)
    ) {
        return "End time must be later than start time.";
    }

    return null;
};

// ==================================================
// MAIN INSTRUCTOR ASSESSMENT ROUTES
// ==================================================

const handleAssessmentRoutes = async (req, res, pathname) => {
    if (pathname.startsWith(STUDENT_BASE_PATH)) {
        return await handleStudentAssessmentRoutes(
            req,
            res,
            pathname
        );
    }

    if (!pathname.startsWith(BASE_PATH)) {
        return false;
    }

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
        // ----------------------------------------------
        // 1. GET AVAILABLE QUESTIONS FROM LATEST
        // COMPLETED AI GENERATION BATCH
        // ----------------------------------------------

        if (
            req.method === "GET" &&
            pathname === `${BASE_PATH}/available-questions`
        ) {
            const url = new URL(req.url, "http://localhost:5000");
            const courseId = Number(
                url.searchParams.get("course_id")
            );

            if (!Number.isInteger(courseId) || courseId <= 0) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Valid course ID is required."
                });
            }

            const course = await getOwnedCourse(
                courseId,
                instructorId
            );

            if (!course) {
                return sendResponse(res, 403, {
                    success: false,
                    message: "You do not have access to this course."
                });
            }

            const result = await pool.query(`
                SELECT
                    q.id,
                    q.course_id,
                    q.topic_id,
                    ct.topic_name,
                    q.question_text,
                    q.question_type,
                    q.option_a,
                    q.option_b,
                    q.option_c,
                    q.option_d,
                    q.correct_option,
                    q.correct_answer,
                    q.explanation,
                    q.difficulty,
                    q.generation_type,
                    q.generation_history_id,
                    q.created_at
                FROM questions q
                LEFT JOIN course_topics ct
                    ON ct.id = q.topic_id
                WHERE q.course_id = $1
                  AND q.approval_status = 'approved'
                  AND q.generation_type = 'ai'
                  AND q.created_by = $2
                  AND q.generation_history_id = (
                      SELECT h.id
                      FROM ai_generation_history h
                      WHERE h.instructor_id = $2
                        AND h.course_id = $1
                        AND h.generation_status = 'completed'
                      ORDER BY h.created_at DESC, h.id DESC
                      LIMIT 1
                  )
                ORDER BY q.created_at DESC, q.id DESC
            `, [courseId, instructorId]);

            return sendResponse(res, 200, {
                success: true,
                questions: result.rows
            });
        }

        // ----------------------------------------------
        // 2. GET ALL INSTRUCTOR ASSESSMENTS
        // ----------------------------------------------

        if (
            req.method === "GET" &&
            pathname === BASE_PATH
        ) {
            const url = new URL(req.url, "http://localhost:5000");
            const courseId = url.searchParams.get("course_id");

            const values = [instructorId];
            let courseCondition = "";

            if (courseId) {
                const id = Number(courseId);

                if (!Number.isInteger(id) || id <= 0) {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Invalid course ID."
                    });
                }

                values.push(id);
                courseCondition = `AND a.course_id = $${values.length}`;
            }

            const result = await pool.query(`
                SELECT
                    a.*,
                    c.title AS course_title,
                    COUNT(aq.id)::INTEGER AS question_count
                FROM assessments a
                INNER JOIN courses c
                    ON c.id = a.course_id
                LEFT JOIN assessment_questions aq
                    ON aq.assessment_id = a.id
                WHERE a.instructor_id = $1
                ${courseCondition}
                GROUP BY a.id, c.title
                ORDER BY a.created_at DESC
            `, values);

            return sendResponse(res, 200, {
                success: true,
                assessments: result.rows
            });
        }

        // ----------------------------------------------
        // 3. CREATE DRAFT ASSESSMENT
        // ONLY WITH QUESTIONS FROM LATEST AI BATCH
        // ----------------------------------------------

        if (
            req.method === "POST" &&
            pathname === BASE_PATH
        ) {
            const body = req.body || {};

            const {
                course_id,
                title,
                description,
                duration_minutes,
                start_time,
                end_time,
                questions
            } = body;

            const courseId = Number(course_id);
            const duration = Number(duration_minutes);

            if (!Number.isInteger(courseId) || courseId <= 0) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Select a valid course."
                });
            }

            if (!title || !String(title).trim()) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Assessment title is required."
                });
            }

            if (String(title).trim().length > 200) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Assessment title cannot exceed 200 characters."
                });
            }

            if (!Number.isInteger(duration) || duration <= 0) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Duration must be a positive whole number."
                });
            }

            const dateError = validateDates(start_time, end_time);

            if (dateError) {
                return sendResponse(res, 400, {
                    success: false,
                    message: dateError
                });
            }

            const questionError = validateQuestionItems(questions);

            if (questionError) {
                return sendResponse(res, 400, {
                    success: false,
                    message: questionError
                });
            }

            const course = await getOwnedCourse(
                courseId,
                instructorId
            );

            if (!course) {
                return sendResponse(res, 403, {
                    success: false,
                    message: "You do not have access to this course."
                });
            }

            const client = await pool.connect();

            try {
                await client.query("BEGIN");

                const questionIds = questions.map(
                    q => Number(q.question_id)
                );

                const availableQuestions = await client.query(`
                    SELECT q.id
                    FROM questions q
                    WHERE q.id = ANY($1::INTEGER[])
                      AND q.course_id = $2
                      AND q.created_by = $3
                      AND q.generation_type = 'ai'
                      AND q.approval_status = 'approved'
                      AND q.generation_history_id = (
                          SELECT h.id
                          FROM ai_generation_history h
                          WHERE h.instructor_id = $3
                            AND h.course_id = $2
                            AND h.generation_status = 'completed'
                          ORDER BY h.created_at DESC, h.id DESC
                          LIMIT 1
                      )
                    FOR SHARE
                `, [questionIds, courseId, instructorId]);

                if (availableQuestions.rowCount !== questionIds.length) {
                    throw new Error(
                        "One or more selected questions are not from the latest completed AI generation batch."
                    );
                }

                const totalMarks = questions.reduce(
                    (sum, question) =>
                        sum + Number(question.marks ?? 1),
                    0
                );

                const assessmentResult = await client.query(`
                    INSERT INTO assessments (
                        course_id,
                        instructor_id,
                        title,
                        description,
                        duration_minutes,
                        total_marks,
                        start_time,
                        end_time,
                        status,
                        results_released
                    )
                    VALUES (
                        $1, $2, $3, $4, $5, $6, $7, $8,
                        'draft', false
                    )
                    RETURNING *
                `, [
                    courseId,
                    instructorId,
                    String(title).trim(),
                    description || null,
                    duration,
                    totalMarks,
                    start_time || null,
                    end_time || null
                ]);

                const assessment = assessmentResult.rows[0];

                for (let i = 0; i < questions.length; i++) {
                    await client.query(`
                        INSERT INTO assessment_questions (
                            assessment_id,
                            question_id,
                            marks,
                            question_order
                        )
                        VALUES ($1, $2, $3, $4)
                    `, [
                        assessment.id,
                        questionIds[i],
                        Number(questions[i].marks ?? 1),
                        i + 1
                    ]);
                }

                await client.query("COMMIT");

                return sendResponse(res, 201, {
                    success: true,
                    message: "Assessment saved as draft successfully.",
                    assessment
                });

            } catch (error) {
                await client.query("ROLLBACK");
                throw error;
            } finally {
                client.release();
            }
        }

        // ----------------------------------------------
        // 4. GET ONE ASSESSMENT WITH QUESTIONS
        // ----------------------------------------------

        const detailMatch = pathname.match(
            new RegExp(`^${BASE_PATH}/(\\d+)$`)
        );

        if (req.method === "GET" && detailMatch) {
            const assessmentId = Number(detailMatch[1]);

            const assessment = await getOwnedAssessment(
                assessmentId,
                instructorId
            );

            if (!assessment) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Assessment not found."
                });
            }

            const questions = await pool.query(`
                SELECT
                    aq.id AS assessment_question_id,
                    aq.question_id,
                    aq.marks,
                    aq.question_order,
                    q.question_text,
                    q.question_type,
                    q.option_a,
                    q.option_b,
                    q.option_c,
                    q.option_d,
                    q.correct_option,
                    q.correct_answer,
                    q.explanation,
                    q.difficulty
                FROM assessment_questions aq
                INNER JOIN questions q
                    ON q.id = aq.question_id
                WHERE aq.assessment_id = $1
                ORDER BY aq.question_order ASC
            `, [assessmentId]);

            return sendResponse(res, 200, {
                success: true,
                assessment,
                questions: questions.rows
            });
        }

        // ----------------------------------------------
        // 5. UPDATE DRAFT ASSESSMENT
        // ----------------------------------------------

        if (req.method === "PUT" && detailMatch) {
            const assessmentId = Number(detailMatch[1]);

            const assessment = await getOwnedAssessment(
                assessmentId,
                instructorId
            );

            if (!assessment) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Assessment not found."
                });
            }

            if (assessment.status !== "draft") {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Only draft assessments can be edited."
                });
            }

            const body = req.body || {};

            const {
                title,
                description,
                duration_minutes,
                start_time,
                end_time
            } = body;

            const newTitle = String(
                title ?? assessment.title
            ).trim();

            const duration = Number(
                duration_minutes ?? assessment.duration_minutes
            );

            if (!newTitle || newTitle.length > 200) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Enter a valid assessment title (maximum 200 characters)."
                });
            }

            if (!Number.isInteger(duration) || duration <= 0) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Duration must be a positive whole number."
                });
            }

            const start = start_time === undefined
                ? assessment.start_time
                : start_time || null;

            const end = end_time === undefined
                ? assessment.end_time
                : end_time || null;

            const dateError = validateDates(start, end);

            if (dateError) {
                return sendResponse(res, 400, {
                    success: false,
                    message: dateError
                });
            }

            const result = await pool.query(`
                UPDATE assessments
                SET
                    title = $1,
                    description = $2,
                    duration_minutes = $3,
                    start_time = $4,
                    end_time = $5
                WHERE id = $6
                  AND instructor_id = $7
                RETURNING *
            `, [
                newTitle,
                description === undefined
                    ? assessment.description
                    : description || null,
                duration,
                start,
                end,
                assessmentId,
                instructorId
            ]);

            return sendResponse(res, 200, {
                success: true,
                message: "Assessment updated successfully.",
                assessment: result.rows[0]
            });
        }

        // ----------------------------------------------
        // 6. ADD QUESTIONS TO DRAFT
        // ONLY FROM LATEST COMPLETED AI BATCH
        // ----------------------------------------------

        const addQuestionsMatch = pathname.match(
            new RegExp(`^${BASE_PATH}/(\\d+)/questions$`)
        );

        if (req.method === "POST" && addQuestionsMatch) {
            const assessmentId = Number(addQuestionsMatch[1]);

            const assessment = await getOwnedAssessment(
                assessmentId,
                instructorId
            );

            if (!assessment) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Assessment not found."
                });
            }

            if (assessment.status !== "draft") {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Questions can only be added to draft assessments."
                });
            }

            const questions = (req.body || {}).questions;

            const questionError = validateQuestionItems(questions);

            if (questionError) {
                return sendResponse(res, 400, {
                    success: false,
                    message: questionError
                });
            }

            const client = await pool.connect();

            try {
                await client.query("BEGIN");

                const questionIds = questions.map(
                    q => Number(q.question_id)
                );

                const available = await client.query(`
                    SELECT q.id
                    FROM questions q
                    WHERE q.id = ANY($1::INTEGER[])
                      AND q.course_id = $2
                      AND q.created_by = $3
                      AND q.generation_type = 'ai'
                      AND q.approval_status = 'approved'
                      AND q.generation_history_id = (
                          SELECT h.id
                          FROM ai_generation_history h
                          WHERE h.instructor_id = $3
                            AND h.course_id = $2
                            AND h.generation_status = 'completed'
                          ORDER BY h.created_at DESC, h.id DESC
                          LIMIT 1
                      )
                    FOR SHARE
                `, [questionIds, assessment.course_id, instructorId]);

                if (available.rowCount !== questionIds.length) {
                    throw new Error(
                        "One or more selected questions are not from the latest completed AI generation batch."
                    );
                }

                const existing = await client.query(`
                    SELECT question_id
                    FROM assessment_questions
                    WHERE assessment_id = $1
                      AND question_id = ANY($2::INTEGER[])
                `, [assessmentId, questionIds]);

                if (existing.rowCount > 0) {
                    throw new Error(
                        "Some selected questions are already in this assessment."
                    );
                }

                const orderResult = await client.query(`
                    SELECT COALESCE(MAX(question_order), 0) AS last_order
                    FROM assessment_questions
                    WHERE assessment_id = $1
                `, [assessmentId]);

                let nextOrder =
                    Number(orderResult.rows[0].last_order) + 1;

                for (const question of questions) {
                    await client.query(`
                        INSERT INTO assessment_questions (
                            assessment_id,
                            question_id,
                            marks,
                            question_order
                        )
                        VALUES ($1, $2, $3, $4)
                    `, [
                        assessmentId,
                        Number(question.question_id),
                        Number(question.marks ?? 1),
                        nextOrder++
                    ]);
                }

                await updateTotalMarks(client, assessmentId);

                await client.query("COMMIT");

                return sendResponse(res, 200, {
                    success: true,
                    message: "Questions added successfully."
                });

            } catch (error) {
                await client.query("ROLLBACK");
                throw error;
            } finally {
                client.release();
            }
        }

        // ----------------------------------------------
        // 7. UPDATE QUESTION MARKS
        // ----------------------------------------------

        const questionMatch = pathname.match(
            new RegExp(`^${BASE_PATH}/(\\d+)/questions/(\\d+)$`)
        );

        if (req.method === "PUT" && questionMatch) {
            const assessmentId = Number(questionMatch[1]);
            const questionId = Number(questionMatch[2]);
            const marks = Number((req.body || {}).marks);

            const assessment = await getOwnedAssessment(
                assessmentId,
                instructorId
            );

            if (!assessment) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Assessment not found."
                });
            }

            if (assessment.status !== "draft") {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Only draft assessments can be modified."
                });
            }

            if (!Number.isInteger(marks) || marks <= 0) {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Marks must be a positive whole number."
                });
            }

            const client = await pool.connect();

            try {
                await client.query("BEGIN");

                const updated = await client.query(`
                    UPDATE assessment_questions
                    SET marks = $1
                    WHERE assessment_id = $2
                      AND question_id = $3
                    RETURNING id
                `, [marks, assessmentId, questionId]);

                if (updated.rowCount === 0) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 404, {
                        success: false,
                        message: "Question not found in this assessment."
                    });
                }

                await updateTotalMarks(client, assessmentId);

                await client.query("COMMIT");

                return sendResponse(res, 200, {
                    success: true,
                    message: "Question marks updated successfully."
                });

            } catch (error) {
                await client.query("ROLLBACK");
                throw error;
            } finally {
                client.release();
            }
        }

        // ----------------------------------------------
        // 8. REMOVE QUESTION
        // ----------------------------------------------

        if (req.method === "DELETE" && questionMatch) {
            const assessmentId = Number(questionMatch[1]);
            const questionId = Number(questionMatch[2]);

            const assessment = await getOwnedAssessment(
                assessmentId,
                instructorId
            );

            if (!assessment) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Assessment not found."
                });
            }

            if (assessment.status !== "draft") {
                return sendResponse(res, 400, {
                    success: false,
                    message: "Only draft assessments can be modified."
                });
            }

            const client = await pool.connect();

            try {
                await client.query("BEGIN");

                const countResult = await client.query(`
                    SELECT COUNT(*)::INTEGER AS question_count
                    FROM assessment_questions
                    WHERE assessment_id = $1
                `, [assessmentId]);

                if (countResult.rows[0].question_count <= 1) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 400, {
                        success: false,
                        message: "An assessment must contain at least one question. Add another question before removing this one."
                    });
                }

                const deleted = await client.query(`
                    DELETE FROM assessment_questions
                    WHERE assessment_id = $1
                      AND question_id = $2
                    RETURNING id
                `, [assessmentId, questionId]);

                if (deleted.rowCount === 0) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 404, {
                        success: false,
                        message: "Question not found in this assessment."
                    });
                }

                await updateTotalMarks(client, assessmentId);

                await client.query("COMMIT");

                return sendResponse(res, 200, {
                    success: true,
                    message: "Question removed successfully."
                });

            } catch (error) {
                await client.query("ROLLBACK");
                throw error;
            } finally {
                client.release();
            }
        }

        // ----------------------------------------------
        // 9. PUBLISH OR CLOSE ASSESSMENT
        // ----------------------------------------------

        const statusMatch = pathname.match(
            new RegExp(`^${BASE_PATH}/(\\d+)/(publish|close)$`)
        );

        if (req.method === "PATCH" && statusMatch) {
            const assessmentId = Number(statusMatch[1]);
            const action = statusMatch[2];

            const assessment = await getOwnedAssessment(
                assessmentId,
                instructorId
            );

            if (!assessment) {
                return sendResponse(res, 404, {
                    success: false,
                    message: "Assessment not found."
                });
            }

            if (action === "publish") {
                if (assessment.status !== "draft") {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Only draft assessments can be published."
                    });
                }

                const countResult = await pool.query(`
                    SELECT COUNT(*)::INTEGER AS question_count
                    FROM assessment_questions
                    WHERE assessment_id = $1
                `, [assessmentId]);

                if (countResult.rows[0].question_count === 0) {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Add at least one question before publishing."
                    });
                }

                const result = await pool.query(`
                    UPDATE assessments
                    SET status = 'published'
                    WHERE id = $1
                      AND instructor_id = $2
                    RETURNING *
                `, [assessmentId, instructorId]);

                return sendResponse(res, 200, {
                    success: true,
                    message: "Assessment published successfully.",
                    assessment: result.rows[0]
                });
            }

            if (action === "close") {
                if (assessment.status !== "published") {
                    return sendResponse(res, 400, {
                        success: false,
                        message: "Only published assessments can be closed."
                    });
                }

                const result = await pool.query(`
                    UPDATE assessments
                    SET status = 'closed'
                    WHERE id = $1
                      AND instructor_id = $2
                    RETURNING *
                `, [assessmentId, instructorId]);

                return sendResponse(res, 200, {
                    success: true,
                    message: "Assessment closed successfully.",
                    assessment: result.rows[0]
                });
            }
        }

        // ----------------------------------------------
        // 10. RELEASE ASSESSMENT RESULTS
        // ----------------------------------------------

        const releaseMatch = pathname.match(
            new RegExp(`^${BASE_PATH}/(\\d+)/release-results$`)
        );

        if (req.method === "PATCH" && releaseMatch) {
            const assessmentId = Number(releaseMatch[1]);

            const client = await pool.connect();

            try {
                await client.query("BEGIN");

                const assessmentResult = await client.query(`
                    SELECT *
                    FROM assessments
                    WHERE id = $1
                      AND instructor_id = $2
                    FOR UPDATE
                `, [assessmentId, instructorId]);

                if (assessmentResult.rowCount === 0) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 404, {
                        success: false,
                        message: "Assessment not found."
                    });
                }

                const assessment = assessmentResult.rows[0];

                if (assessment.status !== "closed") {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 400, {
                        success: false,
                        message: "Close the assessment before releasing results."
                    });
                }

                if (assessment.results_released) {
                    await client.query("ROLLBACK");

                    return sendResponse(res, 409, {
                        success: false,
                        message: "Results have already been released."
                    });
                }

                await client.query(`
                    UPDATE assessments
                    SET results_released = true
                    WHERE id = $1
                      AND instructor_id = $2
                `, [assessmentId, instructorId]);

                const updatedResults = await client.query(`
                    UPDATE assessment_results ar
                    SET
                        result_status = CASE
                            WHEN ar.percentage >= 50 THEN 'passed'
                            ELSE 'failed'
                        END,
                        published_at = NOW()
                    FROM assessment_attempts aa
                    WHERE ar.attempt_id = aa.id
                      AND aa.assessment_id = $1
                      AND aa.status IN ('submitted', 'auto_submitted')
                    RETURNING ar.id
                `, [assessmentId]);

                await client.query("COMMIT");

                return sendResponse(res, 200, {
                    success: true,
                    message: "Assessment results released successfully.",
                    assessment_id: assessmentId,
                    released_results_count: updatedResults.rowCount
                });

            } catch (error) {
                await client.query("ROLLBACK");
                throw error;
            } finally {
                client.release();
            }
        }

        return sendResponse(res, 404, {
            success: false,
            message: "Assessment route not found."
        });

    } catch (error) {
        console.error(
            "Assessment route error:",
            error.message,
            error.stack
        );

        const clientError =
            error.message.includes("selected questions") ||
            error.message.includes("already in this assessment") ||
            error.message.includes("unavailable for this course");

        return sendResponse(res, clientError ? 400 : 500, {
            success: false,
            message: clientError
                ? error.message
                : "An error occurred while processing the assessment."
        });
    }
};

module.exports = {
    handleAssessmentRoutes
};