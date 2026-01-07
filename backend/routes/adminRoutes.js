// adminRoutes.js
const express = require("express");
const router = express.Router();
const multer = require("multer");
const ExcelJS = require("exceljs");
const User = require("../models/User");
const Certificate = require("../models/Certificate");
const bcrypt = require("bcryptjs");
const transporter = require("../config/email");
const fs = require("fs");
const path = require("path");

const upload = multer({ storage: multer.memoryStorage() });

/* ======================================================
   ✅ UPLOAD EXCEL (MULTIPLE CERTIFICATES PER USER)
   ====================================================== */
router.post("/upload-excel", upload.single("excel"), async (req, res) => {
  try {
    if (!req.file) {
      return res.json({ status: false, message: "No file uploaded" });
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(req.file.buffer);
    const sheet = workbook.getWorksheet(1);

    const created = [];
    const skipped = [];

    for (let i = 2; i <= sheet.rowCount; i++) {
      const row = sheet.getRow(i);

      let name = row.getCell(1).value;
      let emailCell = row.getCell(2).value;
      let domain = row.getCell(3).value;
      let startDate = row.getCell(4).value;
      let endDate = row.getCell(5).value;

      if (!name || !emailCell || !domain) continue;

      name = name.toString().trim();

      const email =
        typeof emailCell === "object" && emailCell.text
          ? emailCell.text.toLowerCase().trim()
          : emailCell.toString().toLowerCase().trim();

      domain = domain.toString().trim().toLowerCase();

      if (startDate?.toISOString)
        startDate = startDate.toISOString().split("T")[0];
      if (endDate?.toISOString)
        endDate = endDate.toISOString().split("T")[0];

      // ===============================
      // CHECK USER
      // ===============================
      let user = await User.findOne({ email });
      let plainPassword = null;

      if (!user) {
        plainPassword = Math.random().toString(36).slice(-8);
        const hashed = await bcrypt.hash(plainPassword, 10);

        user = await User.create({
          name,
          email,
          password: hashed,
          role: "student",
        });
      }

      // ===============================
      // CHECK DOMAIN DUPLICATE
      // ===============================
      const exists = await Certificate.findOne({ email, domain });
      if (exists) {
        skipped.push(`${email} (${domain})`);
        continue;
      }

      // ===============================
      // GENERATE UNIQUE CERT ID
      // ===============================
      let certificateId;
      let duplicate;
      do {
        certificateId =
          "CERT-" +
          new Date().getFullYear() +
          "-" +
          Math.floor(100000 + Math.random() * 900000);
        duplicate = await Certificate.findOne({ certificateId });
      } while (duplicate);

      await Certificate.create({
        certificateId,
        studentName: name,
        email,
        domain,
        startDate,
        endDate,
      });

      // ===============================
      // SEND EMAIL
      // ===============================
      await transporter.sendMail({
        to: email,
        subject: "Your Internship Certificate",
        html: `
          <p>Hello <b>${name}</b>,</p>
          <p>A new certificate has been issued.</p>
          <p><b>Domain:</b> ${domain}</p>
          <p><b>Certificate ID:</b> ${certificateId}</p>
          ${
            plainPassword
              ? `<p><b>Password:</b> ${plainPassword}</p>`
              : `<p><b>Password:</b> Use your existing password</p>`
          }
          <br/>
          <a href="http://localhost:5000/login.html">Login</a>
        `,
      });

      created.push(`${email} (${domain})`);
    }

    res.json({
  status: true,
  message: "Excel processed successfully",
  created,
  skipped,
});

  } catch (err) {
    res.json({ status: false, message: err.message });
  }
});

/* ======================
   ✅ GET ALL STUDENTS
   ====================== */
router.get("/students", async (req, res) => {
  try {
    const students = await User.find({ role: "student" }).select("-password");

    const result = await Promise.all(
      students.map(async (s) => {
        const count = await Certificate.countDocuments({
          email: s.email.toLowerCase(),
        });
        return {
          ...s.toObject(),
          totalCertificates: count,
        };
      })
    );

    res.json(result);
  } catch (err) {
    res.json({ status: false, message: err.message });
  }
});

/* ======================
   ✅ GET SINGLE STUDENT
   ====================== */
router.get("/students/:id", async (req, res) => {
  const student = await User.findById(req.params.id).select("-password");
  if (!student)
    return res.json({ status: false, message: "Student not found" });

  const certificates = await Certificate.find({
    email: student.email.toLowerCase(),
  });

  res.json({ status: true, student, certificates });
});

/* ======================
   ✅ UPDATE STUDENT
   ====================== */
router.put("/students/:id", async (req, res) => {
  const { name, email } = req.body;
  const student = await User.findById(req.params.id);
  if (!student)
    return res.json({ status: false, message: "Student not found" });

  const oldEmail = student.email;

  student.name = name;
  student.email = email.toLowerCase().trim();
  await student.save();

  await Certificate.updateMany(
    { email: oldEmail.toLowerCase() },
    { studentName: name, email: student.email }
  );

  res.json({ status: true });
});

/* ======================
   ✅ DELETE STUDENT
   ====================== */
router.delete("/students/:id", async (req, res) => {
  const student = await User.findById(req.params.id);
  if (!student)
    return res.json({ status: false, message: "Student not found" });

  const certs = await Certificate.find({
    email: student.email.toLowerCase(),
  });

  certs.forEach((c) => {
    const p = path.join(__dirname, "..", "certificates", `${c.certificateId}.pdf`);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  });

  await Certificate.deleteMany({ email: student.email.toLowerCase() });
  await User.deleteOne({ _id: req.params.id });

  res.json({ status: true });
});

module.exports = router;
