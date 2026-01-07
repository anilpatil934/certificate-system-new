const jwt = require("jsonwebtoken");

module.exports = function (req, res, next) {
    let token = req.headers["authorization"];

    // ✅ If no Authorization header, check URL query token
    if (!token && req.query.token) {
        token = `Bearer ${req.query.token}`;
    }

    if (!token) {
        return res.status(401).json({ status: false, message: "No token, Unauthorized" });
    }

    try {
        token = token.replace("Bearer ", "");
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        req.user = decoded;
        next();
    } catch (err) {
        return res.status(401).json({ status: false, message: "Invalid token" });
    }
};
