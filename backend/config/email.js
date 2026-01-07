const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: "rajepatil41@gmail.com",       // ✅ your gmail
    pass: "wsdp sakx cvcm pfnv"          // ✅ NOT normal password, only App Password
  }
});

module.exports = transporter;
