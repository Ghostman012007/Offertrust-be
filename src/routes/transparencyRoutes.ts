import { Router } from 'express';
import { TransparencyController } from '../controllers/transparencyController';
import { authenticateToken } from '../middleware/authenticate';
import { requireRole } from '../middleware/authorize';

export const createTransparencyRouter = (transparencyController: TransparencyController): Router => {
  const router = Router();

  // Public / Candidate Anonymized Benchmarks with k-anonymity (k >= 5)
  router.get('/benchmarks', transparencyController.getBenchmarks);

  // Candidate Side-by-Side Offer Comparison & Tax Estimator
  router.post('/compare', authenticateToken, requireRole('CANDIDATE'), transparencyController.compareOffers);

  // Placement Coordinator Campus Analytics
  router.get(
    '/campus/analytics',
    authenticateToken,
    requireRole('PLACEMENT_COORDINATOR', 'SUPER_ADMIN'),
    transparencyController.getCampusAnalytics
  );

  return router;
};
