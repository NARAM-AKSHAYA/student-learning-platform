
const {
    registerUser,
    loginUser,
    changePassword
} = require("../controllers/authController");

const {
    authenticateUser
} = require("../middleware/authMiddleware");

const runMiddleware = require("../utils/runMiddleware");

const handleAuthRoutes = async (req, res, pathname) => {

    // User Registration
    if (req.method === "POST" && pathname === "/api/auth/register") {
        await registerUser(req, res);
        return true;
    }

    // User Login
    if (req.method === "POST" && pathname === "/api/auth/login") {
        await loginUser(req, res);
        return true;
    }

    // Change Password
    if (req.method === "PATCH" && pathname === "/api/auth/change-password") {

        const authenticated = await runMiddleware(
            req,
            res,
            authenticateUser
        );

        if (!authenticated) return true;

        await changePassword(req, res);
        return true;
    }

    return false;
};

module.exports = {
    handleAuthRoutes
};
