"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createTransparencyRouter = void 0;
const express_1 = require("express");
const authenticate_1 = require("../middleware/authenticate");
const authorize_1 = require("../middleware/authorize");
const createTransparencyRouter = (transparencyController) => {
    const router = (0, express_1.Router)();
    // Public / Candidate Anonymized Benchmarks with k-anonymity (k >= 5)
    router.get('/benchmarks', transparencyController.getBenchmarks);
    // Candidate Side-by-Side Offer Comparison & Tax Estimator
    router.post('/compare', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('CANDIDATE'), transparencyController.compareOffers);
    // Placement Coordinator Campus Analytics
    router.get('/campus/analytics', authenticate_1.authenticateToken, (0, authorize_1.requireRole)('PLACEMENT_COORDINATOR', 'SUPER_ADMIN'), transparencyController.getCampusAnalytics);
    return router;
};
exports.createTransparencyRouter = createTransparencyRouter;
