import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { OfferController } from '../controllers/offerController';
import { authenticateToken } from '../middleware/authenticate';
import { requireRole } from '../middleware/authorize';
import { createAbacFilter } from '../middleware/abacConsent';
import { PrismaClient } from '@prisma/client';

const uploadDir = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, `${uniqueSuffix}${path.extname(file.originalname)}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF documents are permitted for offer letter verification'));
    }
  },
});

export const createOfferRouter = (offerController: OfferController, prisma: PrismaClient): Router => {
  const router = Router();
  const abacFilter = createAbacFilter(prisma);

  // HR Official Issuance
  router.post('/issue', authenticateToken, requireRole('HR', 'COMPANY_ADMIN'), offerController.issueOfficialOffer);

  // Candidate Upload & Management
  router.post('/upload', authenticateToken, requireRole('CANDIDATE'), upload.single('document'), offerController.uploadCandidateOffer);
  router.get('/my-offers', authenticateToken, requireRole('CANDIDATE'), offerController.getCandidateOffers);
  router.patch('/:id/candidate-status', authenticateToken, requireRole('CANDIDATE'), offerController.updateCandidateStatus);

  // HR Verification Queue
  router.get('/verification-queue', authenticateToken, requireRole('HR', 'COMPANY_ADMIN'), offerController.getHrVerificationQueue);
  router.patch('/:id/verify', authenticateToken, requireRole('HR', 'COMPANY_ADMIN', 'SUPER_ADMIN'), offerController.verifyCandidateOffer);

  // Public / QR Verification
  router.get('/verify/:offerCode', offerController.getPublicVerification);

  // ABAC Consent-Gated Offer Details
  router.get('/:id', authenticateToken, abacFilter, offerController.getFilteredOfferById);
  router.get('/:id/download', authenticateToken, offerController.downloadOfferDocument);

  return router;
};
