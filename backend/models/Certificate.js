const mongoose = require("mongoose");

const certificateSchema = new mongoose.Schema({
    certificateId: String,
    studentName: String,
    email: String,
    domain: String,
    startDate: String,
    endDate: String,
    generatedOn: { type: Date, default: Date.now }
});

module.exports = mongoose.model("Certificate", certificateSchema);
