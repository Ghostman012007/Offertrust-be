import { Router } from 'express';
import { AuthController } from '../controllers/authController';
import { authenticateToken } from '../middleware/authenticate';
import { requireRole } from '../middleware/authorize';

export const createAuthRouter = (authController: AuthController): Router => {
  const router = Router();

  router.post('/register', authController.register);
  router.post('/login', authController.login);
  router.post('/verify-domain', authenticateToken, requireRole('HR', 'COMPANY_ADMIN', 'SUPER_ADMIN'), authController.verifyDomain);
  router.get('/orgs/:id/trust-profile', authController.getTrustProfile);

  return router;
};
