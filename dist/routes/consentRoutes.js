"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createConsentRouter = void 0;
const express_1 = require("express");
const authenticate_1 = require("../middleware/authenticate");
const authorize_1 = require("../middleware/authorize");
const createConsentRouter = (consentController) => {
    const router = (0, express_1.Router)();
    // HR Candidate Check (Privacy-Preserving Boolean Status Only)
    router.get('/hr/candidate-check', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('HR', 'COMPANY_ADMIN'), consentController.candidateCheck);
    // HR Request Consent
    router.post('/request', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('HR', 'COMPANY_ADMIN'), consentController.requestConsent);
    router.get('/hr/my-requests', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('HR', 'COMPANY_ADMIN'), consentController.getHrConsents);
    // Candidate Consent Centre
    router.get('/candidate/my-consents', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('CANDIDATE'), consentController.getCandidateConsents);
    router.patch('/:id/respond', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('CANDIDATE'), consentController.respondConsent);
    router.post('/:id/revoke', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('CANDIDATE'), consentController.revokeConsent);
    return router;
};
exports.createConsentRouter = createConsentRouter;
