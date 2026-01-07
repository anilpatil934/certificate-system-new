const express = require("express");
const router = express.Router();
const multer = require("multer");
const xlsx = require("xlsx");
const bcrypt = require("bcryptjs");
const nodemailer = require("nodemailer");
const Certificate = require("../models/Certificate");
const User = require("../models/User");
const authMiddleware = require("../middleware/auth");
const PDFDocument = require("pdfkit");
const fs = require("fs");
const path = require("path");

// ============================
//  GET LOGGED-IN STUDENT CERTIFICATES
// ============================
router.get("/my-certificates", authMiddleware, async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        if (!user) {
            return res.json({ status: false, message: "User not found" });
        }

        const certificates = await Certificate.find({
            email: new RegExp(`^${user.email}$`, "i")
        });

        res.json({
            status: true,
            certificates
        });

    } catch (error) {
        res.json({ status: false, message: error.message });
    }
});



// ✅ Excel Upload Setup
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, "uploads/"),
    filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname)
});
const upload = multer({ storage: storage });

// ✅ Upload Excel & Save Students + Certificates
router.post("/upload", upload.single("file"), async (req, res) => {
    try {
        const workbook = xlsx.readFile(req.file.path);
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const data = xlsx.utils.sheet_to_json(sheet);

        for (let row of data) {
            // Save certificate
            await Certificate.create({
                certificateId: row.certificateId,
                studentName: row.studentName,
                email: row.email,
                domain: row.domain,
                startDate: row.startDate,
                endDate: row.endDate
            });

            // Auto create login
            let existingUser = await User.findOne({ email: row.email });

            if (!existingUser) {
                let randomPass = Math.random().toString(36).substring(7);
                let encryptedPass = await bcrypt.hash(randomPass, 10);

                await User.create({
                    name: row.studentName,
                    email: row.email,
                    password: encryptedPass,
                    role: "student",
                    certificateId: row.certificateId
                });

                let transporter = nodemailer.createTransport({
                    service: "gmail",
                    auth: {
                        user: process.env.EMAIL_USER,
                        pass: process.env.EMAIL_PASS
                    }
                });

                await transporter.sendMail({
                    from: process.env.EMAIL_USER,
                    to: row.email,
                    subject: "Your Certificate Login Details",
                    text: `Hello ${row.studentName},\nYour login details:\nEmail: ${row.email}\nPassword: ${randomPass}\nCertificate ID: ${row.certificateId}`
                });
            }
        }
        res.json({ status: true, message: "Data Import Successful" });

    } catch (err) {
        res.json({ status: false, message: err.message });
    }
});

// ✅ Search Certificate
router.post("/search", authMiddleware, async (req, res) => {
    try {
        const { certificateId } = req.body;

        const cert = await Certificate.findOne({ certificateId });

        if (!cert) {
            return res.json({ status: false, message: "Invalid Certificate ID" });
        }

        res.json({
            status: true,
            message: "Certificate Verified",
            certificate: cert
        });

    } catch (err) {
        res.json({ status: false, message: "Server Error" });
    }
});

// ============================
//  Generate PDF & Download Certificate
// ============================
router.get("/download/:certificateId", authMiddleware, async (req, res) => {
    try {
        const { certificateId } = req.params;

        const cert = await Certificate.findOne({ certificateId });
        if (!cert) return res.json({ status: false, message: "Certificate not found" });

        const user = await User.findById(req.user.id);
        if (!user) return res.json({ status: false, message: "User not found" });

        const studentName = user.name;

        const folderPath = path.join(__dirname, "..", "certificates");
        if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath);

        const filePath = path.join(folderPath, `${certificateId}.pdf`);

        // DELETE OLD CERTIFICATE ALWAYS BEFORE GENERATING NEW
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }

        // PDF Document
        const doc = new PDFDocument({ size: "A4", margin: 50 });
        const stream = fs.createWriteStream(filePath);
        doc.pipe(stream);

        const margin = 50;
        const pageWidth = doc.page.width;
        const pageHeight = doc.page.height;
        const contentWidth = pageWidth - margin * 2;

        // Light background
        doc.save()
            .fillOpacity(0.08)
            .rect(0, 0, pageWidth, pageHeight)
            .fill("#f5e6c8")
            .restore();

        // Outer gold border
        doc.save()
            .lineWidth(6)
            .strokeColor("#c9a227")
            .rect(margin - 30, margin - 30, pageWidth - (margin - 30) * 2, pageHeight - (margin - 30) * 2)
            .stroke()
            .restore();

        // Inner border
        doc.save()
            .lineWidth(2)
            .strokeColor("#d4af37")
            .rect(margin - 20, margin - 20, pageWidth - (margin - 20) * 2, pageHeight - (margin - 20) * 2)
            .stroke()
            .restore();

        // Ribbon
        const ribbonHeight = 64;
        const ribbonX = margin;
        const ribbonY = margin + 10;
        doc.save().rect(ribbonX, ribbonY, contentWidth, ribbonHeight).fill("#1a73e8").restore();

        // Heading
        doc.fillColor("#ffffff")
            .font("Times-Bold")
            .fontSize(26)
            .text("INTERNSHIP COMPLETION CERTIFICATE", ribbonX, ribbonY + 12, {
                width: contentWidth,
                align: "center"
            });

        let y = ribbonY + ribbonHeight + 30;

        // Intro paragraph
        doc.fillColor("#000000").font("Times-Roman").fontSize(15);

        const introText1 = `This is to certify that Mr./Ms. ${studentName} has successfully completed an internship program in the field of "${cert.domain}".`;
        const introText2 = `The internship commenced on ${cert.startDate} and concluded on ${cert.endDate}. During this period, the candidate exhibited excellent problem-solving abilities and maintained a positive attitude throughout the internship. Their willingness to take initiative and collaborate effectively with the team contributed to the successful completion of tasks.`;

        doc.text(introText1, margin, y, { width: contentWidth, align: "justify", lineGap: 4 });
        y = doc.y + 10;

        doc.text(introText2, margin, y, { width: contentWidth, align: "justify", lineGap: 4 });
        y = doc.y + 20;

        // Certificate details box
        const detailsBoxWidth = Math.round(contentWidth * 0.78);
        const detailsBoxX = margin + Math.round((contentWidth - detailsBoxWidth) / 2);
        const detailsBoxY = y + 10;
        const detailsBoxHeight = 140;

        doc.save()
            .lineWidth(1.8)
            .strokeColor("#1b3d68ff")
            .rect(detailsBoxX, detailsBoxY, detailsBoxWidth, detailsBoxHeight)
            .stroke()
            .restore();

        doc.fillColor("#000000ff")
            .font("Times-Bold")
            .fontSize(18)
            .text("Certificate Details", detailsBoxX, detailsBoxY + 10, {
                width: detailsBoxWidth,
                align: "center"
            });

        let listY = detailsBoxY + 40;

        doc.fillColor("#000000").font("Times-Roman").fontSize(13);

        const bullets = [
            `Certificate ID: ${certificateId}`,
            `Domain: ${cert.domain}`,
            `Start Date: ${cert.startDate}`,
            `End Date: ${cert.endDate}`,
            `Issued On: ${new Date().toLocaleDateString()}`
        ];

        bullets.forEach(line => {
            doc.circle(detailsBoxX + 10, listY + 6, 2).fill("#1a73e8");
            doc.fillColor("#000000")
                .text(line, detailsBoxX + 18, listY, { width: detailsBoxWidth - 36, align: "left" });
            listY = doc.y + 8;
        });

        y = detailsBoxY + detailsBoxHeight + 30;

        // Closing line
        doc.font("Times-Italic")
            .fontSize(15)
            .text("We wish the candidate the very best for future endeavors.", margin, y, {
                width: contentWidth,
                align: "center"
            });

        // Signature area
        const sigLineWidth = 220;
        const sigX = margin + contentWidth - sigLineWidth;
        const sigY = pageHeight - margin - 120;

        doc.font("Times-Roman").fontSize(12);
        doc.moveTo(sigX, sigY).lineTo(sigX + sigLineWidth, sigY).strokeColor("#000000").lineWidth(0.8).stroke();

        doc.text("Authorized Signature", sigX, sigY + 8, {
            width: sigLineWidth,
            align: "center"
        });

        doc.end();

        stream.on("finish", () => res.download(filePath));

    } catch (error) {
        res.json({ status: false, message: error.message });
    }
});



// ============================
//  VIEW CERTIFICATE (Auto-generate if not exists)
// ============================
router.get("/view/:certificateId", authMiddleware, async (req, res) => {
    try {
        const { certificateId } = req.params;

        const cert = await Certificate.findOne({ certificateId });
        if (!cert) return res.status(404).json({ status: false, message: "Certificate not found" });

        const user = await User.findById(req.user.id);
        if (!user) return res.json({ status: false, message: "User not found" });

        const studentName = user.name;

        const folderPath = path.join(__dirname, "..", "certificates");
        if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath);

        const filePath = path.join(folderPath, `${certificateId}.pdf`);

        if (!fs.existsSync(filePath)) {

            const doc = new PDFDocument({ size: "A4", margin: 50 });
            const stream = fs.createWriteStream(filePath);
            doc.pipe(stream);

            const margin = 50;
            const pageWidth = doc.page.width;
            const pageHeight = doc.page.height;
            const contentWidth = pageWidth - margin * 2;

            doc.save()
                .fillOpacity(0.08)
                .rect(0, 0, pageWidth, pageHeight)
                .fill("#f5e6c8")
                .restore();

            doc.save()
                .lineWidth(6)
                .strokeColor("#c9a227")
                .rect(margin - 30, margin - 30, pageWidth - (margin - 30) * 2, pageHeight - (margin - 30) * 2)
                .stroke()
                .restore();

            doc.save()
                .lineWidth(2)
                .strokeColor("#d4af37")
                .rect(margin - 20, margin - 20, pageWidth - (margin - 20) * 2, pageHeight - (margin - 20) * 2)
                .stroke()
                .restore();

            // Ribbon
            const ribbonHeight = 64;
            const ribbonX = margin;
            const ribbonY = margin + 10;
            doc.save().rect(ribbonX, ribbonY, contentWidth, ribbonHeight).fill("#1a73e8").restore();

            doc.fillColor("#ffffff")
                .font("Times-Bold")
                .fontSize(26)
                .text("INTERNSHIP COMPLETION CERTIFICATE", ribbonX, ribbonY + 12, {
                    width: contentWidth,
                    align: "center"
                });

            let y = ribbonY + ribbonHeight + 30;

            doc.fillColor("#000000").font("Times-Roman").fontSize(15);

            const introText1 = `This is to certify that Mr./Ms. ${studentName} has successfully completed an internship program in the field of "${cert.domain}".`;
            const introText2 = `The internship commenced on ${cert.startDate} and concluded on ${cert.endDate}. During this period, the candidate exhibited excellent problem-solving abilities and maintained a positive attitude throughout the internship. Their willingness to take initiative and collaborate effectively with the team contributed to the successful completion of tasks.`;

            doc.text(introText1, margin, y, { width: contentWidth, align: "justify", lineGap: 4 });
            y = doc.y + 10;
            doc.text(introText2, margin, y, { width: contentWidth, align: "justify", lineGap: 4 });
            y = doc.y + 20;

            const detailsBoxWidth = Math.round(contentWidth * 0.78);
            const detailsBoxX = margin + Math.round((contentWidth - detailsBoxWidth) / 2);
            const detailsBoxY = y + 10;
            const detailsBoxHeight = 140;

            doc.save()
                .lineWidth(1.8)
                .strokeColor("#7e236cff")
                .rect(detailsBoxX, detailsBoxY, detailsBoxWidth, detailsBoxHeight)
                .stroke()
                .restore();

            doc.fillColor("#000000ff")
                .font("Times-Bold")
                .fontSize(18)
                .text("Certificate Details", detailsBoxX, detailsBoxY + 10, {
                    width: detailsBoxWidth,
                    align: "center"
                });

            let listY = detailsBoxY + 40;

            doc.fillColor("#000000").font("Times-Roman").fontSize(13);

            const bullets2 = [
                `Certificate ID: ${certificateId}`,
                `Domain: ${cert.domain}`,
                `Start Date: ${cert.startDate}`,
                `End Date: ${cert.endDate}`,
                `Issued On: ${new Date().toLocaleDateString()}`
            ];

            bullets2.forEach(line => {
                doc.circle(detailsBoxX + 10, listY + 6, 2).fill("#1a73e8");
                doc.text(line, detailsBoxX + 18, listY, {
                    width: detailsBoxWidth - 36,
                    align: "left"
                });
                listY = doc.y + 8;
            });

            y = detailsBoxY + detailsBoxHeight + 30;

            doc.font("Times-Italic")
                .fontSize(15)
                .text("We wish the candidate the very best for future endeavors.", margin, y, {
                    width: contentWidth,
                    align: "center"
                });

            const sigLineWidth = 220;
            const sigX = margin + contentWidth - sigLineWidth;
            const sigY = pageHeight - margin - 120;

            doc.font("Times-Roman").fontSize(12);
            doc.moveTo(sigX, sigY).lineTo(sigX + sigLineWidth, sigY).strokeColor("#000000").lineWidth(0.8).stroke();

            doc.text("Authorized Signature", sigX, sigY + 8, {
                width: sigLineWidth,
                align: "center"
            });

            doc.end();

            stream.on("finish", () => res.sendFile(filePath));

        } else {
            res.sendFile(filePath);
        }

    } catch (err) {
        res.status(500).json({ status: false, message: err.message });
    }
});





module.exports = router;
