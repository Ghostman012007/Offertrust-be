import { Router } from 'express';
import { FraudController } from '../controllers/fraudController';
import { authenticateToken } from '../middleware/authenticate';
import { requireRole } from '../middleware/authorize';

export const createFraudRouter = (fraudController: FraudController): Router => {
  const router = Router();

  // Any authenticated user can file a fraud report with evidence
  router.post('/reports', authenticateToken, fraudController.fileReport);

  // Admin moderation queue
  router.get('/admin/reports', authenticateToken, requireRole('SUPER_ADMIN'), fraudController.getReportsQueue);
  router.patch('/admin/reports/:id/decide', authenticateToken, requireRole('SUPER_ADMIN'), fraudController.decideReport);

  // Blacklist registry & Appeals
  router.get('/blacklist/registry', fraudController.getBlacklistRegistry);
  router.post('/blacklist/:id/appeal', authenticateToken, fraudController.submitAppeal);
  router.patch('/admin/blacklist/:id/appeal', authenticateToken, requireRole('SUPER_ADMIN'), fraudController.reviewAppeal);

  return router;
};
