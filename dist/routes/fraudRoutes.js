"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createFraudRouter = void 0;
const express_1 = require("express");
const authenticate_1 = require("../middleware/authenticate");
const authorize_1 = require("../middleware/authorize");
const createFraudRouter = (fraudController) => {
    const router = (0, express_1.Router)();
    // Any authenticated user can file a fraud report with evidence
    router.post('/reports', authenticate_1.authenticateToken, fraudController.fileReport);
    // Admin moderation queue
    router.get('/admin/reports', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('SUPER_ADMIN'), fraudController.getReportsQueue);
    router.patch('/admin/reports/:id/decide', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('SUPER_ADMIN'), fraudController.decideReport);
    // Blacklist registry & Appeals
    router.get('/blacklist/registry', fraudController.getBlacklistRegistry);
    router.post('/blacklist/:id/appeal', authenticate_1.authenticateToken, fraudController.submitAppeal);
    router.patch('/admin/blacklist/:id/appeal', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('SUPER_ADMIN'), fraudController.reviewAppeal);
    return router;
};
exports.createFraudRouter = createFraudRouter;
