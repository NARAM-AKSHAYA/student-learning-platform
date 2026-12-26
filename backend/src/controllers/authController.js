
const { pool } = require("../config/database");
const { hashPassword, verifyPassword } = require("../utils/password");
const jwt = require("jsonwebtoken");

// REGISTER USER
const registerUser = async (req, res) => {
    try {
        const { full_name, email, password, role, roll_number } = req.body;

        if (!full_name || !email || !password || !role) {
            return res.writeHead(400).end(JSON.stringify({
                success: false,
                message: "All required fields must be provided"
            }));
        }

        // ALLOW ONLY THREE PLATFORM ROLES
        const allowedRoles = ["admin", "instructor", "student"];

        if (!allowedRoles.includes(role)) {
            return res.writeHead(400).end(JSON.stringify({
                success: false,
                message: "Invalid registration role"
            }));
        }

        if (typeof password !== "string" || password.length < 8) {
            return res.writeHead(400).end(JSON.stringify({
                success: false,
                message: "Password must contain at least 8 characters"
            }));
        }

        if (typeof full_name !== "string" || !full_name.trim()) {
            return res.writeHead(400).end(JSON.stringify({
                success: false,
                message: "Please enter a valid full name"
            }));
        }

        if (role === "student" && !roll_number?.trim()) {
            return res.writeHead(400).end(JSON.stringify({
                success: false,
                message: "Roll number is required for students"
            }));
        }

        const normalizedEmail = email.toLowerCase().trim();

        const existingUser = await pool.query(
            "SELECT id FROM users WHERE email = $1",
            [normalizedEmail]
        );

        if (existingUser.rows.length > 0) {
            return res.writeHead(409).end(JSON.stringify({
                success: false,
                message: "Email is already registered"
            }));
        }

        const passwordHash = await hashPassword(password);

        const result = await pool.query(
            `INSERT INTO users
            (full_name, email, password_hash, role, roll_number)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING id, full_name, email, role, roll_number`,
            [
                full_name.trim(),
                normalizedEmail,
                passwordHash,
                role,
                role === "student" ? roll_number.trim() : null
            ]
        );

        return res.writeHead(201).end(JSON.stringify({
            success: true,
            message: "Registration successful",
            user: result.rows[0]
        }));

    } catch (error) {
        console.error("Registration error:", error.message);

        if (error.code === "23505") {
            return res.writeHead(409).end(JSON.stringify({
                success: false,
                message: "Email or roll number is already registered"
            }));
        }

        return res.writeHead(500).end(JSON.stringify({
            success: false,
            message: "Registration failed"
        }));
    }
};

// LOGIN USER
const loginUser = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.writeHead(400).end(JSON.stringify({
                success: false,
                message: "Email and password are required"
            }));
        }

        const result = await pool.query(
            "SELECT * FROM users WHERE email = $1",
            [email.toLowerCase().trim()]
        );

        if (result.rows.length === 0) {
            return res.writeHead(401).end(JSON.stringify({
                success: false,
                message: "Invalid email or password"
            }));
        }

        const user = result.rows[0];

        if (!user.is_active) {
            return res.writeHead(403).end(JSON.stringify({
                success: false,
                message: "Your account is inactive"
            }));
        }

        const passwordValid = await verifyPassword(
            password,
            user.password_hash
        );

        if (!passwordValid) {
            return res.writeHead(401).end(JSON.stringify({
                success: false,
                message: "Invalid email or password"
            }));
        }

        const token = jwt.sign(
            {
                id: user.id,
                role: user.role
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "1d"
            }
        );

        return res.writeHead(200).end(JSON.stringify({
            success: true,
            message: "Login successful",
            token,
            user: {
                id: user.id,
                full_name: user.full_name,
                email: user.email,
                role: user.role
            }
        }));

    } catch (error) {
        console.error("Login error:", error.message);

        return res.writeHead(500).end(JSON.stringify({
            success: false,
            message: "Login failed"
        }));
    }
};

// CHANGE PASSWORD
const changePassword = async (req, res) => {
    try {
        const { current_password, new_password, confirm_password } = req.body;
        const userId = req.user?.id;

        if (!userId) {
            return res.writeHead(401).end(JSON.stringify({
                success: false,
                message: "Authentication required"
            }));
        }

        if (!current_password || !new_password || !confirm_password) {
            return res.writeHead(400).end(JSON.stringify({
                success: false,
                message: "All password fields are required"
            }));
        }

        if (new_password.length < 8) {
            return res.writeHead(400).end(JSON.stringify({
                success: false,
                message: "New password must contain at least 8 characters"
            }));
        }

        if (new_password !== confirm_password) {
            return res.writeHead(400).end(JSON.stringify({
                success: false,
                message: "New password and confirmation do not match"
            }));
        }

        if (current_password === new_password) {
            return res.writeHead(400).end(JSON.stringify({
                success: false,
                message: "New password must be different from current password"
            }));
        }

        const result = await pool.query(
            "SELECT password_hash FROM users WHERE id = $1",
            [userId]
        );

        if (result.rows.length === 0) {
            return res.writeHead(404).end(JSON.stringify({
                success: false,
                message: "User account not found"
            }));
        }

        const passwordValid = await verifyPassword(
            current_password,
            result.rows[0].password_hash
        );

        if (!passwordValid) {
            return res.writeHead(401).end(JSON.stringify({
                success: false,
                message: "Current password is incorrect"
            }));
        }

        const newPasswordHash = await hashPassword(new_password);

        await pool.query(
            "UPDATE users SET password_hash = $1 WHERE id = $2",
            [newPasswordHash, userId]
        );

        return res.writeHead(200).end(JSON.stringify({
            success: true,
            message: "Password changed successfully"
        }));

    } catch (error) {
        console.error("Change password error:", error.message);

        return res.writeHead(500).end(JSON.stringify({
            success: false,
            message: "Unable to change password"
        }));
    }
};

module.exports = {
    registerUser,
    loginUser,
    changePassword
};
