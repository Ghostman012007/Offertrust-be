"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createOfferRouter = void 0;
const express_1 = require("express");
const multer_1 = __importDefault(require("multer"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const authenticate_1 = require("../middleware/authenticate");
const authorize_1 = require("../middleware/authorize");
const abacConsent_1 = require("../middleware/abacConsent");
const uploadDir = path_1.default.join(process.cwd(), 'uploads');
if (!fs_1.default.existsSync(uploadDir)) {
    fs_1.default.mkdirSync(uploadDir, { recursive: true });
}
const storage = multer_1.default.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        cb(null, `${uniqueSuffix}${path_1.default.extname(file.originalname)}`);
    },
});
const upload = (0, multer_1.default)({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
    fileFilter: (_req, file, cb) => {
        if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
            cb(null, true);
        }
        else {
            cb(new Error('Only PDF documents are permitted for offer letter verification'));
        }
    },
});
const createOfferRouter = (offerController, prisma) => {
    const router = (0, express_1.Router)();
    const abacFilter = (0, abacConsent_1.createAbacFilter)(prisma);
    // HR Official Issuance
    router.post('/issue', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('HR', 'COMPANY_ADMIN'), offerController.issueOfficialOffer);
    // Candidate Upload & Management
    router.post('/upload', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('CANDIDATE'), upload.single('document'), offerController.uploadCandidateOffer);
    router.get('/my-offers', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('CANDIDATE'), offerController.getCandidateOffers);
    router.patch('/:id/candidate-status', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('CANDIDATE'), offerController.updateCandidateStatus);
    // HR Verification Queue
    router.get('/verification-queue', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('HR', 'COMPANY_ADMIN'), offerController.getHrVerificationQueue);
    router.patch('/:id/verify', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('HR', 'COMPANY_ADMIN', 'SUPER_ADMIN'), offerController.verifyCandidateOffer);
    // Public / QR Verification
    router.get('/verify/:offerCode', offerController.getPublicVerification);
    // ABAC Consent-Gated Offer Details
    router.get('/:id', authenticate_1.authenticateToken, abacFilter, offerController.getFilteredOfferById);
    router.get('/:id/download', authenticate_1.authenticateToken, offerController.downloadOfferDocument);
    return router;
};
exports.createOfferRouter = createOfferRouter;
