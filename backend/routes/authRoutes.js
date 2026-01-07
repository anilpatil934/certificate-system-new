//authRoutes.js
const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const PasswordReset = require("../models/PasswordReset");
const transporter = require("../config/email");


// ✅ Admin & Student Login
router.post("/login", async (req, res) => {
    const { email, password } = req.body;

    try {
        const user = await User.findOne({ email });
        if (!user) return res.json({ status: false, message: "Invalid Email" });

        const matchPass = await bcrypt.compare(password, user.password);
        if (!matchPass) return res.json({ status: false, message: "Wrong Password" });

        const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET);

        res.json({ status: true, token, role: user.role, name: user.name });
    } catch (err) {
        res.json({ status: false, message: err.message });
    }
});

// ✅ Create Admin (Run Only Once)
router.post("/create-admin", async (req, res) => {
    const { name, email, password } = req.body;

    try {
        let encryptedPass = await bcrypt.hash(password, 10);
        await User.create({ name, email, password: encryptedPass, role: "admin" });
        res.json({ status: true, message: "Admin Created" });
    } catch (err) {
        res.json({ status: false, message: err.message });
    }
});

// REGISTER
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, role } = req.body;  // ✅ added role

    const exists = await User.findOne({ email });
    if (exists) return res.json({ status: false, message: "Email already exists" });

    const hashed = await bcrypt.hash(password, 10);

    const newUser = new User({
      name,
      email,
      password: hashed,
      role: role ? role : "student"   // ✅ use role if sent, else student
    });

    await newUser.save();

    res.json({ status: true, message: "Registration successful" });
  } catch (err) {
    res.json({ status: false, message: "Server Error" });
  }
});


// LOGIN
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email });
    if (!user) return res.json({ status: false, message: "Invalid Email or Password" });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.json({ status: false, message: "Invalid Email or Password" });

    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({
      status: true,
      message: "Login successful",
      token,
      role: user.role,
      name: user.name
    });

  } catch (error) {
    res.json({ status: false, message: "Server Error" });
  }
});

router.get("/me", async (req, res) => {
  try {
    const token = req.headers["authorization"];
    if (!token) return res.json({ status: false, message: "No token" });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select("-password");

    if (!user) return res.json({ status: false, message: "User not found" });

    res.json({ status: true, user });
  } catch (err) {
    res.json({ status: false, message: "Invalid Token" });
  }
});


/* ======================================================
   ✅ FORGOT PASSWORD - SEND OTP
   ====================================================== */
router.post("/forgot-password", async (req, res) => {
  try {
    const { email } = req.body;

    const user = await User.findOne({ email });
    if (!user)
      return res.json({ status: false, message: "Email not registered" });

    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    await PasswordReset.deleteMany({ email });

    await PasswordReset.create({
      email,
      otp,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000) // 5 minutes
    });

    await transporter.sendMail({
      to: email,
      subject: "Password Reset OTP",
      html: `
        <h3>Password Reset</h3>
        <p>Your OTP is:</p>
        <h2>${otp}</h2>
        <p>Valid for 5 minutes</p>
      `
    });

    res.json({ status: true, message: "OTP sent to email" });

  } catch (err) {
    res.json({ status: false, message: err.message });
  }
});

/* ======================================================
   ✅ RESET PASSWORD
   ====================================================== */
router.post("/reset-password", async (req, res) => {
  try {
    const { email, otp, password } = req.body;

    const record = await PasswordReset.findOne({ email, otp });

    if (!record)
      return res.json({ status: false, message: "Invalid OTP" });

    if (record.expiresAt < new Date())
      return res.json({ status: false, message: "OTP expired" });

    const hashed = await bcrypt.hash(password, 10);

    await User.updateOne({ email }, { password: hashed });
    await PasswordReset.deleteMany({ email });

    res.json({ status: true, message: "Password reset successful" });

  } catch (err) {
    res.json({ status: false, message: err.message });
  }
});


// ✅ GET USER BY ID (Admin )
router.get("/user/:id", async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select("-password");
    if (!user) return res.json({ status: false, message: "User not found" });

    res.json({ status: true, user });
  } catch (err) {
    res.json({ status: false, message: err.message });
  }
});

// ✅ Update Admin Profile
router.put("/update", async (req, res) => {
  try {
    const token = req.headers["authorization"];
    if (!token) return res.json({ status: false, message: "No token" });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const updatedUser = await User.findByIdAndUpdate(
      decoded.id,
      {
        name: req.body.name,
        email: req.body.email
      },
      { new: true }
    ).select("-password");

    res.json({ status: true, message: "Profile updated", user: updatedUser });

  } catch (err) {
    res.json({ status: false, message: "Update failed" });
  }
});


// ✅ DELETE admin
router.delete("/user/:id", async (req, res) => {
  try {
    const deleted = await User.findByIdAndDelete(req.params.id);
    if (!deleted) return res.json({ status: false, message: "User not found" });

    res.json({ status: true, message: "User deleted" });
  } catch (err) {
    res.json({ status: false, message: err.message });
  }
});


module.exports = router;
