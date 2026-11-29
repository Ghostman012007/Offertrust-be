"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateOfficialOfferPdf = generateOfficialOfferPdf;
const pdf_lib_1 = require("pdf-lib");
const qrcode_1 = __importDefault(require("qrcode"));
async function generateOfficialOfferPdf(params) {
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const page = pdfDoc.addPage([600, 800]);
    const font = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.HelveticaBold);
    // Generate QR Code PNG
    const qrImageBuffer = await qrcode_1.default.toBuffer(params.qrVerificationUrl, {
        errorCorrectionLevel: 'H',
        margin: 1,
        width: 120,
    });
    const qrImage = await pdfDoc.embedPng(qrImageBuffer);
    // Background decoration / Header bar
    page.drawRectangle({
        x: 0,
        y: 730,
        width: 600,
        height: 70,
        color: (0, pdf_lib_1.rgb)(0.12, 0.16, 0.28), // deep indigo
    });
    page.drawText(params.organizationName.toUpperCase(), {
        x: 40,
        y: 765,
        size: 20,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(1, 1, 1),
    });
    page.drawText('OFFICIAL EMPLOYMENT OFFER LETTER', {
        x: 40,
        y: 745,
        size: 11,
        font: font,
        color: (0, pdf_lib_1.rgb)(0.8, 0.85, 0.95),
    });
    // Unique Offer Verification Stamp
    page.drawRectangle({
        x: 40,
        y: 680,
        width: 520,
        height: 35,
        color: (0, pdf_lib_1.rgb)(0.95, 0.97, 1.0),
        borderColor: (0, pdf_lib_1.rgb)(0.3, 0.4, 0.8),
        borderWidth: 1,
    });
    page.drawText(`VERIFIED OFFER CODE: ${params.uniqueOfferCode}`, {
        x: 50,
        y: 692,
        size: 12,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.1, 0.2, 0.6),
    });
    page.drawText(`DATE: ${new Date().toLocaleDateString('en-IN')}`, {
        x: 420,
        y: 692,
        size: 10,
        font: font,
        color: (0, pdf_lib_1.rgb)(0.3, 0.3, 0.4),
    });
    // Salutation & Intro
    let y = 635;
    page.drawText(`Dear ${params.candidateName},`, {
        x: 40,
        y,
        size: 13,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.1, 0.1, 0.1),
    });
    y -= 25;
    page.drawText(`We are pleased to extend this formal offer of employment for the position of`, {
        x: 40,
        y,
        size: 11,
        font,
        color: (0, pdf_lib_1.rgb)(0.2, 0.2, 0.2),
    });
    y -= 18;
    page.drawText(`${params.roleTitle} based in ${params.location}.`, {
        x: 40,
        y,
        size: 12,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.1, 0.1, 0.1),
    });
    // Compensation Breakdown Table
    y -= 45;
    page.drawText('COMPENSATION & BENEFIT BREAKDOWN (INR)', {
        x: 40,
        y,
        size: 12,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.15, 0.2, 0.35),
    });
    const tableRows = [
        { label: 'Fixed Base Pay', amount: `Rs. ${params.fixedPayInr.toLocaleString('en-IN')}` },
        { label: 'Variable / Performance Pay', amount: `Rs. ${params.variablePayInr.toLocaleString('en-IN')}` },
        { label: 'Joining / Relocation Bonus', amount: `Rs. ${(params.joiningBonusInr || 0).toLocaleString('en-IN')}` },
        { label: 'ESOPs / Long-term Incentive', amount: `Rs. ${(params.esopsInr || 0).toLocaleString('en-IN')}` },
        { label: 'TOTAL COST TO COMPANY (CTC)', amount: `Rs. ${params.ctcTotalInr.toLocaleString('en-IN')}`, isBold: true },
    ];
    y -= 15;
    for (const row of tableRows) {
        page.drawRectangle({
            x: 40,
            y: y - 8,
            width: 520,
            height: 26,
            color: row.isBold ? (0, pdf_lib_1.rgb)(0.92, 0.94, 0.98) : (0, pdf_lib_1.rgb)(0.98, 0.98, 0.99),
            borderColor: (0, pdf_lib_1.rgb)(0.85, 0.88, 0.92),
            borderWidth: 0.5,
        });
        page.drawText(row.label, {
            x: 55,
            y: y,
            size: 10,
            font: row.isBold ? fontBold : font,
            color: (0, pdf_lib_1.rgb)(0.15, 0.15, 0.2),
        });
        page.drawText(row.amount, {
            x: 380,
            y: y,
            size: 10,
            font: row.isBold ? fontBold : font,
            color: row.isBold ? (0, pdf_lib_1.rgb)(0.1, 0.2, 0.7) : (0, pdf_lib_1.rgb)(0.1, 0.1, 0.1),
        });
        y -= 26;
    }
    // Verification & QR Section
    y -= 35;
    page.drawRectangle({
        x: 40,
        y: y - 100,
        width: 520,
        height: 120,
        color: (0, pdf_lib_1.rgb)(0.97, 0.98, 1.0),
        borderColor: (0, pdf_lib_1.rgb)(0.8, 0.85, 0.95),
        borderWidth: 1,
    });
    page.drawImage(qrImage, {
        x: 55,
        y: y - 90,
        width: 100,
        height: 100,
    });
    page.drawText('OFFICIAL OFFERTRUST VERIFICATION SEAL', {
        x: 175,
        y: y + 2,
        size: 11,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.1, 0.25, 0.6),
    });
    page.drawText('This offer letter is authenticated and recorded on OfferTrust.', {
        x: 175,
        y: y - 16,
        size: 9.5,
        font,
        color: (0, pdf_lib_1.rgb)(0.2, 0.25, 0.35),
    });
    page.drawText('Anyone may verify authenticity by scanning this QR code or visiting:', {
        x: 175,
        y: y - 32,
        size: 9,
        font,
        color: (0, pdf_lib_1.rgb)(0.3, 0.35, 0.45),
    });
    page.drawText(params.qrVerificationUrl, {
        x: 175,
        y: y - 48,
        size: 9,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.2, 0.4, 0.8),
    });
    page.drawText('Confidential compensation details remain protected under India DPDP Act, 2023.', {
        x: 175,
        y: y - 70,
        size: 8,
        font,
        color: (0, pdf_lib_1.rgb)(0.45, 0.5, 0.6),
    });
    // Footer
    page.drawText('Issued via OfferTrust Recruitment Trust Platform | Tamper-Evident SHA-256 Verified', {
        x: 90,
        y: 30,
        size: 8.5,
        font,
        color: (0, pdf_lib_1.rgb)(0.5, 0.55, 0.6),
    });
    const pdfBytes = await pdfDoc.save();
    return Buffer.from(pdfBytes);
}
