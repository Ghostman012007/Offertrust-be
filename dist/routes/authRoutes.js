"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createAuthRouter = void 0;
const express_1 = require("express");
const authenticate_1 = require("../middleware/authenticate");
const authorize_1 = require("../middleware/authorize");
const createAuthRouter = (authController) => {
    const router = (0, express_1.Router)();
    router.post('/register', authController.register);
    router.post('/login', authController.login);
    router.post('/verify-domain', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('HR', 'COMPANY_ADMIN', 'SUPER_ADMIN'), authController.verifyDomain);
    router.get('/orgs/:id/trust-profile', authController.getTrustProfile);
    return router;
};
exports.createAuthRouter = createAuthRouter;
