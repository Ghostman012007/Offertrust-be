import { Router } from 'express';
import { ConsentController } from '../controllers/consentController';
import { authenticateToken } from '../middleware/authenticate';
import { requireRole } from '../middleware/authorize';

export const createConsentRouter = (consentController: ConsentController): Router => {
  const router = Router();

  // HR Candidate Check (Privacy-Preserving Boolean Status Only)
  router.get('/hr/candidate-check', authenticateToken, requireRole('HR', 'COMPANY_ADMIN'), consentController.candidateCheck);

  // HR Request Consent
  router.post('/request', authenticateToken, requireRole('HR', 'COMPANY_ADMIN'), consentController.requestConsent);
  router.get('/hr/my-requests', authenticateToken, requireRole('HR', 'COMPANY_ADMIN'), consentController.getHrConsents);

  // Candidate Consent Centre
  router.get('/candidate/my-consents', authenticateToken, requireRole('CANDIDATE'), consentController.getCandidateConsents);
  router.patch('/:id/respond', authenticateToken, requireRole('CANDIDATE'), consentController.respondConsent);
  router.post('/:id/revoke', authenticateToken, requireRole('CANDIDATE'), consentController.revokeConsent);

  return router;
};
