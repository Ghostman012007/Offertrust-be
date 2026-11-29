import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { PrismaClient } from '@prisma/client';
import { AuditLogService } from './services/auditLogService';
import { VerificationEngine } from './services/verificationEngine';
import { AuthController } from './controllers/authController';
import { OfferController } from './controllers/offerController';
import { ConsentController } from './controllers/consentController';
import { TransparencyController } from './controllers/transparencyController';
import { FraudController } from './controllers/fraudController';
import { createAuthRouter } from './routes/authRoutes';
import { createOfferRouter } from './routes/offerRoutes';
import { createConsentRouter } from './routes/consentRoutes';
import { createTransparencyRouter } from './routes/transparencyRoutes';
import { createFraudRouter } from './routes/fraudRoutes';

export function createApp(prismaClient?: PrismaClient): { app: Express; prisma: PrismaClient; auditService: AuditLogService } {
  const app = express();
  const prisma = prismaClient || new PrismaClient();
  const auditService = new AuditLogService(prisma);
  const verificationEngine = new VerificationEngine(prisma);

  // Controllers
  const authController = new AuthController(prisma, auditService);
  const offerController = new OfferController(prisma, verificationEngine, auditService);
  const consentController = new ConsentController(prisma, auditService);
  const transparencyController = new TransparencyController(prisma);
  const fraudController = new FraudController(prisma, auditService);

  // Middleware
  app.use(cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true,
  }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Health check
  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: 'OK',
        service: 'OfferTrust Core Engine',
        timestamp: new Date().toISOString(),
        database: 'Connected',
      });
    } catch (err: any) {
      res.status(500).json({ status: 'ERROR', database: 'Disconnected', error: err.message });
    }
  });

  // Tamper-evident Audit Chain Verification endpoint
  app.get('/api/audit/verify-chain', async (_req: Request, res: Response) => {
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
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Mount Feature Routers
  app.use('/api/auth', createAuthRouter(authController));
  app.use('/api/offers', createOfferRouter(offerController, prisma));
  app.use('/api/consents', createConsentRouter(consentController));
  app.use('/api/transparency', createTransparencyRouter(transparencyController));
  app.use('/api/fraud', createFraudRouter(fraudController));

  // Global Error Handler
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const statusCode = err.status || err.statusCode || 500;
    res.status(statusCode).json({
      success: false,
      error: err.message || 'Internal Server Error',
      statusCode,
    });
  });

  return { app, prisma, auditService };
}
