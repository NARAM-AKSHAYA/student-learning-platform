
const { Pool } = require("pg");
require("dotenv").config();

const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,

    // Maximum connections for this application pool
    max: 10,

    // Release idle connections after 30 seconds
    idleTimeoutMillis: 30000,

    // Wait up to 5 seconds for a connection
    connectionTimeoutMillis: 5000,

    // Prevent queries from running indefinitely
    statement_timeout: 30000,

    // Prevent idle transactions from holding connections
    idle_in_transaction_session_timeout: 30000,
});

// Connection monitoring
pool.on("connect", () => {
    console.log("New PostgreSQL connection established.");
});

pool.on("remove", () => {
    console.log("PostgreSQL connection removed from pool.");
});

pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL pool error:", error.message);
});

// Test database connection
const connectDatabase = async () => {
    try {
        const result = await pool.query(
            "SELECT NOW() AS current_time"
        );

        console.log("PostgreSQL connected successfully!");
        console.log("Database:", process.env.DB_NAME);
        console.log("Server time:", result.rows[0].current_time);

    } catch (error) {
        console.error(
            "PostgreSQL connection failed:",
            error.message
        );

        throw error;
    }
};

module.exports = {
    pool,
    connectDatabase,
};
