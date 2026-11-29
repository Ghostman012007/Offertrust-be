"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const client_1 = require("@prisma/client");
const auditLogService_1 = require("./services/auditLogService");
const verificationEngine_1 = require("./services/verificationEngine");
const authController_1 = require("./controllers/authController");
const offerController_1 = require("./controllers/offerController");
const consentController_1 = require("./controllers/consentController");
const transparencyController_1 = require("./controllers/transparencyController");
const fraudController_1 = require("./controllers/fraudController");
const authRoutes_1 = require("./routes/authRoutes");
const offerRoutes_1 = require("./routes/offerRoutes");
const consentRoutes_1 = require("./routes/consentRoutes");
const transparencyRoutes_1 = require("./routes/transparencyRoutes");
const fraudRoutes_1 = require("./routes/fraudRoutes");
function createApp(prismaClient) {
    const app = (0, express_1.default)();
    const prisma = prismaClient || new client_1.PrismaClient();
    const auditService = new auditLogService_1.AuditLogService(prisma);
    const verificationEngine = new verificationEngine_1.VerificationEngine(prisma);
    // Controllers
    const authController = new authController_1.AuthController(prisma, auditService);
    const offerController = new offerController_1.OfferController(prisma, verificationEngine, auditService);
    const consentController = new consentController_1.ConsentController(prisma, auditService);
    const transparencyController = new transparencyController_1.TransparencyController(prisma);
    const fraudController = new fraudController_1.FraudController(prisma, auditService);
    // Middleware
    app.use((0, cors_1.default)({
        origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
        credentials: true,
    }));
    app.use(express_1.default.json({ limit: '10mb' }));
    app.use(express_1.default.urlencoded({ extended: true, limit: '10mb' }));
    // Health check
    app.get('/api/health', async (_req, res) => {
        try {
            await prisma.$queryRaw `SELECT 1`;
            res.json({
                status: 'OK',
                service: 'OfferTrust Core Engine',
                timestamp: new Date().toISOString(),
                database: 'Connected',
            });
        }
        catch (err) {
            res.status(500).json({ status: 'ERROR', database: 'Disconnected', error: err.message });
        }
    });
    // Tamper-evident Audit Chain Verification endpoint
    app.get('/api/audit/verify-chain', async (_req, res) => {
        try {
            const result = await auditService.verifyAuditChain();
            res.json({
                success: true,
                auditTrailIntact: result.isValid,
                totalLogsAudited: result.totalLogs,
                brokenAtLogId: result.brokenAtLogId || null,
                message: result.isValid
                    ? 'Cryptographic integrity verified: All SHA-256 hash chains intact from genesis.'
                    : 'WARNING: Hash chain mismatch detected at record ' + result.brokenAtLogId,
            });
        }
        catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });
    // Mount Feature Routers
    app.use('/api/auth', (0, authRoutes_1.createAuthRouter)(authController));
    app.use('/api/offers', (0, offerRoutes_1.createOfferRouter)(offerController, prisma));
    app.use('/api/consents', (0, consentRoutes_1.createConsentRouter)(consentController));
    app.use('/api/transparency', (0, transparencyRoutes_1.createTransparencyRouter)(transparencyController));
    app.use('/api/fraud', (0, fraudRoutes_1.createFraudRouter)(fraudController));
    // Global Error Handler
    app.use((err, _req, res, _next) => {
        const statusCode = err.status || err.statusCode || 500;
        res.status(statusCode).json({
            success: false,
            error: err.message || 'Internal Server Error',
            statusCode,
        });
    });
    return { app, prisma, auditService };
}
