
require("dotenv").config();

const readline = require("readline");
const { pool } = require("./config/database");
const { hashPassword } = require("./utils/password");

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const ask = (question) => {
    return new Promise((resolve) => {
        rl.question(question, resolve);
    });
};

const createAdmin = async () => {
    try {
        const fullName = await ask("Enter admin full name: ");
        const email = await ask("Enter admin email: ");
        const password = await ask("Enter admin password: ");

        if (!fullName.trim() || !email.trim() || password.length < 8) {
            throw new Error("Enter valid details. Password must have at least 8 characters.");
        }

        const existing = await pool.query(
            "SELECT id FROM users WHERE role = 'admin'"
        );

        if (existing.rows.length > 0) {
            throw new Error("An admin account already exists.");
        }

        const passwordHash = await hashPassword(password);

        const result = await pool.query(
            `INSERT INTO users
            (full_name, email, password_hash, role)
            VALUES ($1, $2, $3, 'admin')
            RETURNING id, full_name, email, role`,
            [
                fullName.trim(),
                email.trim().toLowerCase(),
                passwordHash
            ]
        );

        console.log("\nAdmin account created successfully!");
        console.log(result.rows[0]);

    } catch (error) {
        console.error("\nAdmin creation failed:", error.message);
    } finally {
        rl.close();
        await pool.end();
    }
};

createAdmin();
