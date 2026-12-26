
const jwt = require("jsonwebtoken");

// Verify JWT token
const authenticateUser = (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        res.writeHead(401);
        res.end(JSON.stringify({
            success: false,
            message: "Authentication required. Please log in."
        }));
        return;
    }

    const token = authHeader.split(" ")[1];

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        req.user = decoded;

        next();

    } catch (error) {
        res.writeHead(401);
        res.end(JSON.stringify({
            success: false,
            message: "Invalid or expired token"
        }));
    }
};

// Check user role
const authorizeRoles = (...allowedRoles) => {
    return (req, res, next) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            res.writeHead(403);
            res.end(JSON.stringify({
                success: false,
                message: "You do not have permission to access this resource."
            }));
            return;
        }

        next();
    };
};

module.exports = {
    authenticateUser,
    authorizeRoles
};
