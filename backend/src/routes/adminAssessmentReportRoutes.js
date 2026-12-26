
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

const numberValue = (value) => Number(value || 0);

// ---------------------------------------------------------
// VALIDATE AND BUILD REPORT FILTERS
// Date filtering uses the assessment creation date.
// ---------------------------------------------------------

const getAssessmentFilters = (url) => {
    const courseId = url.searchParams.get("courseId");
    const fromDate = url.searchParams.get("fromDate");
    const toDate = url.searchParams.get("toDate");

    const conditions = [];
    const params = [];

    if (courseId) {
        if (!/^\d+$/.test(courseId) || Number(courseId) <= 0) {
            throw new Error("Invalid course ID.");
        }

        params.push(Number(courseId));
        conditions.push(`a.course_id = $${params.length}`);
    }

    const isValidDate = (value) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return false;
        }

        const date = new Date(`${value}T00:00:00Z`);

        return !Number.isNaN(date.getTime()) &&
            date.toISOString().slice(0, 10) === value;
    };

    if (fromDate) {
        if (!isValidDate(fromDate)) {
            throw new Error("Invalid start date. Use YYYY-MM-DD.");
        }

        params.push(fromDate);
        conditions.push(`a.created_at >= $${params.length}::date`);
    }

    if (toDate) {
        if (!isValidDate(toDate)) {
            throw new Error("Invalid end date. Use YYYY-MM-DD.");
        }

        params.push(toDate);
        conditions.push(
            `a.created_at < ($${params.length}::date + INTERVAL '1 day')`
        );
    }

    if (fromDate && toDate && fromDate > toDate) {
        throw new Error("Start date cannot be later than end date.");
    }

    return {
        params,
        whereSql: conditions.length
            ? conditions.join(" AND ")
            : "1 = 1"
    };
};

// ---------------------------------------------------------
// ADMIN ASSESSMENT REPORT ROUTES
// Aggregate information only. No individual student data.
// ---------------------------------------------------------

const handleAdminAssessmentReportRoutes = async (
    req,
    res,
    pathname
) => {

    const BASE_PATH = "/api/admin/assessment-reports";

    const isAdminReportRoute =
        pathname === BASE_PATH ||
        pathname.startsWith(`${BASE_PATH}/`);

    if (!isAdminReportRoute) {
        return false;
    }

    // 1. AUTHENTICATION

    const authenticated = await runMiddleware(
        req,
        res,
        authenticateUser
    );

    if (!authenticated) return true;

    // 2. ADMIN AUTHORIZATION

    const authorized = await runMiddleware(
        req,
        res,
        authorizeRoles("admin")
    );

    if (!authorized) return true;

    try {

        if (req.method !== "GET") {
            return sendResponse(res, 405, {
                success: false,
                message: "Method not allowed."
            });
        }

        const url = new URL(
            req.url,
            "http://localhost:5000"
        );

        const filters = getAssessmentFilters(url);

        const { params, whereSql } = filters;

        // =================================================
        // 1. ASSESSMENT OVERVIEW
        // =================================================

        if (
            pathname === `${BASE_PATH}/overview`
        ) {

            const result = await pool.query(`
                WITH filtered_assessments AS (
                    SELECT a.id, a.status
                    FROM assessments a
                    WHERE ${whereSql}
                ),

                attempt_stats AS (
                    SELECT
                        COUNT(aa.id) AS total_attempts,

                        COUNT(aa.id) FILTER (
                            WHERE aa.submitted_at IS NOT NULL
                        ) AS submitted_attempts

                    FROM assessment_attempts aa

                    INNER JOIN filtered_assessments fa
                        ON fa.id = aa.assessment_id
                ),

                result_stats AS (
                    SELECT
                        COUNT(ar.id) AS evaluated_attempts,

                        ROUND(AVG(ar.percentage), 2)
                            AS average_score,

                        COUNT(ar.id) FILTER (
                            WHERE ar.result_status = 'passed'
                        ) AS passed_attempts,

                        COUNT(ar.id) FILTER (
                            WHERE ar.result_status = 'failed'
                        ) AS failed_attempts

                    FROM assessment_results ar

                    INNER JOIN assessment_attempts aa
                        ON aa.id = ar.attempt_id

                    INNER JOIN filtered_assessments fa
                        ON fa.id = aa.assessment_id
                )

                SELECT
                    COUNT(*) AS total_assessments,

                    COUNT(*) FILTER (
                        WHERE status = 'draft'
                    ) AS draft_assessments,

                    COUNT(*) FILTER (
                        WHERE status = 'published'
                    ) AS published_assessments,

                    COUNT(*) FILTER (
                        WHERE status = 'closed'
                    ) AS closed_assessments,

                    (SELECT total_attempts FROM attempt_stats)
                        AS total_attempts,

                    (SELECT submitted_attempts FROM attempt_stats)
                        AS submitted_attempts,

                    (SELECT evaluated_attempts FROM result_stats)
                        AS evaluated_attempts,

                    (SELECT average_score FROM result_stats)
                        AS average_score,

                    (SELECT passed_attempts FROM result_stats)
                        AS passed_attempts,

                    (SELECT failed_attempts FROM result_stats)
                        AS failed_attempts

                FROM filtered_assessments
            `, params);

            const stats = result.rows[0];

            return sendResponse(res, 200, {
                success: true,
                message: "Assessment overview retrieved successfully",

                stats: {
                    total_assessments:
                        numberValue(stats.total_assessments),

                    draft_assessments:
                        numberValue(stats.draft_assessments),

                    published_assessments:
                        numberValue(stats.published_assessments),

                    closed_assessments:
                        numberValue(stats.closed_assessments),

                    total_attempts:
                        numberValue(stats.total_attempts),

                    submitted_attempts:
                        numberValue(stats.submitted_attempts),

                    evaluated_attempts:
                        numberValue(stats.evaluated_attempts),

                    average_score:
                        stats.average_score === null
                            ? null
                            : numberValue(stats.average_score),

                    passed_attempts:
                        numberValue(stats.passed_attempts),

                    failed_attempts:
                        numberValue(stats.failed_attempts)
                }
            });
        }

        // =================================================
        // 2. ASSESSMENT STATUS DISTRIBUTION
        // =================================================

        if (
            pathname === `${BASE_PATH}/status`
        ) {

            const result = await pool.query(`
                WITH statuses(status) AS (
                    VALUES
                        ('draft'),
                        ('published'),
                        ('closed')
                )

                SELECT
                    s.status,
                    COUNT(a.id) AS total

                FROM statuses s

                LEFT JOIN assessments a
                    ON a.status = s.status
                    AND ${whereSql}

                GROUP BY s.status

                ORDER BY
                    CASE s.status
                        WHEN 'draft' THEN 1
                        WHEN 'published' THEN 2
                        WHEN 'closed' THEN 3
                    END
            `, params);

            return sendResponse(res, 200, {
                success: true,
                message: "Assessment status distribution retrieved successfully",

                statuses: result.rows.map(item => ({
                    status: item.status,
                    total: numberValue(item.total)
                }))
            });
        }

        // =================================================
        // 3. COURSE-WISE ASSESSMENT REPORTS
        // =================================================

        if (
            pathname === `${BASE_PATH}/courses`
        ) {

            const result = await pool.query(`
                WITH filtered_assessments AS (
                    SELECT
                        a.id,
                        a.course_id
                    FROM assessments a
                    WHERE ${whereSql}
                ),

                assessment_stats AS (
                    SELECT
                        fa.course_id,

                        COUNT(fa.id) AS total_assessments

                    FROM filtered_assessments fa

                    GROUP BY fa.course_id
                ),

                attempt_stats AS (
                    SELECT
                        fa.course_id,

                        COUNT(aa.id) AS total_attempts,

                        COUNT(aa.id) FILTER (
                            WHERE aa.submitted_at IS NOT NULL
                        ) AS submitted_attempts

                    FROM filtered_assessments fa

                    LEFT JOIN assessment_attempts aa
                        ON aa.assessment_id = fa.id

                    GROUP BY fa.course_id
                ),

                result_stats AS (
                    SELECT
                        fa.course_id,

                        COUNT(ar.id) AS evaluated_attempts,

                        ROUND(AVG(ar.percentage), 2)
                            AS average_score,

                        COUNT(ar.id) FILTER (
                            WHERE ar.result_status = 'passed'
                        ) AS passed_attempts,

                        COUNT(ar.id) FILTER (
                            WHERE ar.result_status = 'failed'
                        ) AS failed_attempts

                    FROM filtered_assessments fa

                    INNER JOIN assessment_attempts aa
                        ON aa.assessment_id = fa.id

                    INNER JOIN assessment_results ar
                        ON ar.attempt_id = aa.id

                    GROUP BY fa.course_id
                )

                SELECT
                    c.id AS course_id,
                    c.title AS course_title,
                    c.status AS course_status,

                    COALESCE(ast.total_assessments, 0)
                        AS total_assessments,

                    COALESCE(at.total_attempts, 0)
                        AS total_attempts,

                    COALESCE(at.submitted_attempts, 0)
                        AS submitted_attempts,

                    COALESCE(rs.evaluated_attempts, 0)
                        AS evaluated_attempts,

                    rs.average_score,

                    COALESCE(rs.passed_attempts, 0)
                        AS passed_attempts,

                    COALESCE(rs.failed_attempts, 0)
                        AS failed_attempts

                FROM courses c

                LEFT JOIN assessment_stats ast
                    ON ast.course_id = c.id

                LEFT JOIN attempt_stats at
                    ON at.course_id = c.id

                LEFT JOIN result_stats rs
                    ON rs.course_id = c.id

                ORDER BY c.title ASC
            `, params);

            return sendResponse(res, 200, {
                success: true,
                message: "Course-wise assessment reports retrieved successfully",

                total: result.rows.length,

                courses: result.rows.map(course => ({
                    ...course,

                    total_assessments:
                        numberValue(course.total_assessments),

                    total_attempts:
                        numberValue(course.total_attempts),

                    submitted_attempts:
                        numberValue(course.submitted_attempts),

                    evaluated_attempts:
                        numberValue(course.evaluated_attempts),

                    average_score:
                        course.average_score === null
                            ? null
                            : numberValue(course.average_score),

                    passed_attempts:
                        numberValue(course.passed_attempts),

                    failed_attempts:
                        numberValue(course.failed_attempts)
                }))
            });
        }

        // =================================================
        // 4. COURSE-WISE AVERAGE SCORE GRAPH
        // =================================================

        if (
            pathname === `${BASE_PATH}/score-distribution`
        ) {

            const result = await pool.query(`
                SELECT
                    c.id AS course_id,
                    c.title AS course_title,

                    COUNT(ar.id) AS evaluated_attempts,

                    ROUND(AVG(ar.percentage), 2)
                        AS average_score

                FROM courses c

                INNER JOIN assessments a
                    ON a.course_id = c.id

                INNER JOIN assessment_attempts aa
                    ON aa.assessment_id = a.id

                INNER JOIN assessment_results ar
                    ON ar.attempt_id = aa.id

                WHERE ${whereSql}

                GROUP BY c.id, c.title

                ORDER BY c.title ASC
            `, params);

            return sendResponse(res, 200, {
                success: true,
                message: "Course-wise average scores retrieved successfully",

                total: result.rows.length,

                courses: result.rows.map(course => ({
                    course_id: numberValue(course.course_id),
                    course_title: course.course_title,
                    evaluated_attempts:
                        numberValue(course.evaluated_attempts),
                    average_score:
                        numberValue(course.average_score)
                }))
            });
        }

        return sendResponse(res, 404, {
            success: false,
            message: "Admin assessment report API route not found."
        });

    } catch (error) {

        console.error(
            "Admin assessment report error:",
            error
        );

        const clientError = [
            "Invalid course ID.",
            "Invalid start date. Use YYYY-MM-DD.",
            "Invalid end date. Use YYYY-MM-DD.",
            "Start date cannot be later than end date."
        ].includes(error.message);

        return sendResponse(
            res,
            clientError ? 400 : 500,
            {
                success: false,
                message: clientError
                    ? error.message
                    : "Unable to retrieve assessment reports."
            }
        );
    }
};

module.exports = {
    handleAdminAssessmentReportRoutes
};
