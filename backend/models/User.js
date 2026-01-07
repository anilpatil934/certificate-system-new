const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
    name: String,
    email: String,
    password: String,
    role: { type: String, default: "student" },
    certificateId: String
});

module.exports = mongoose.model("User", userSchema);
