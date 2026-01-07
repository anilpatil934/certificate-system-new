const nodemailer = require("nodemailer");

const sendMail = async (email, name, password, certificateId) => {
  let transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  });

  await transporter.sendMail({
    from: process.env.EMAIL_USER,
    to: email,
    subject: "Your Internship Certificate Login Details",
    html: `
      <h3>Hello ${name},</h3>
      <p>Your certificate account has been created.</p>
      <p><b>Email:</b> ${email}</p>
      <p><b>Password:</b> ${password}</p>
      <p><b>Certificate ID:</b> ${certificateId}</p>
      <p>Login here: <a href="http://localhost:5000/login.html">Click to Login</a></p>
      <br>
      <p>Regards,</p>
      <p>Certificate Verification System</p>
    `
  });
};

module.exports = sendMail;
