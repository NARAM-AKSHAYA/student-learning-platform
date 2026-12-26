
const crypto = require("crypto");
const { promisify } = require("util");

const scrypt = promisify(crypto.scrypt);

// Hash password securely
const hashPassword = async (password) => {
    const salt = crypto.randomBytes(16).toString("hex");

    const derivedKey = await scrypt(password, salt, 64);

    return `${salt}:${derivedKey.toString("hex")}`;
};

// Verify password
const verifyPassword = async (password, storedHash) => {
    const [salt, key] = storedHash.split(":");

    if (!salt || !key) {
        return false;
    }

    const derivedKey = await scrypt(password, salt, 64);

    const storedKey = Buffer.from(key, "hex");

    if (storedKey.length !== derivedKey.length) {
        return false;
    }

    return crypto.timingSafeEqual(derivedKey, storedKey);
};

module.exports = {
    hashPassword,
    verifyPassword
};
