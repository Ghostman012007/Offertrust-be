import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { generateOfferCode } from '../utils/hashChain';
import { generateOfficialOfferPdf } from '../utils/pdfGenerator';
import { VerificationEngine } from '../services/verificationEngine';
import { AuditLogService } from '../services/auditLogService';

const issueOfferSchema = z.object({
  candidateEmail: z.string().email(),
  candidateName: z.string().min(2),
  roleTitle: z.string().min(2),
  location: z.string().min(2),
  ctcTotalInr: z.number().positive(),
  fixedPayInr: z.number().positive(),
  variablePayInr: z.number().nonnegative(),
  joiningBonusInr: z.number().nonnegative().optional().default(0),
  esopsInr: z.number().nonnegative().optional().default(0),
});

const candidateStatusSchema = z.object({
  status: z.enum(['OFFERED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'JOINED']),
});

const verifyDecisionSchema = z.object({
  decision: z.enum(['VERIFIED', 'REJECTED']),
  reasonNote: z.string().optional(),
  flagAsFraud: z.boolean().optional().default(false),
});

export class OfferController {
  constructor(
    private prisma: PrismaClient,
    private verificationEngine: VerificationEngine,
    private auditService: AuditLogService
  ) {}

  issueOfficialOffer = async (req: Request, res: Response): Promise<void> => {
    try {
      const user = req.user!;
      if (!user.organizationId) {
        res.status(403).json({ success: false, error: 'HR user must belong to an organization' });
        return;
      }

      const org = await this.prisma.organization.findUnique({
        where: { id: user.organizationId },
      });

      if (!org || org.isBlacklisted) {
        res.status(403).json({ success: false, error: 'Organization is not authorized or is blacklisted' });
        return;
      }

      const data = issueOfferSchema.parse(req.body);

      // Find or create candidate profile
      let candidate = await this.prisma.user.findUnique({
        where: { email: data.candidateEmail },
      });

      if (!candidate) {
        candidate = await this.prisma.user.create({
          data: {
            email: data.candidateEmail,
            fullName: data.candidateName,
            passwordHash: 'TEMPORARY_HASH_SET_ON_FIRST_LOGIN',
            role: 'CANDIDATE',
          },
        });
      }

      const uniqueOfferCode = generateOfferCode();
      const qrVerificationUrl = `${process.env.CLIENT_URL || 'http://localhost:5173'}/verify/${uniqueOfferCode}`;

      // Generate official PDF with embedded QR code
      const pdfBuffer = await generateOfficialOfferPdf({
        uniqueOfferCode,
        candidateName: data.candidateName,
        roleTitle: data.roleTitle,
        organizationName: org.legalName,
        location: data.location,
        ctcTotalInr: data.ctcTotalInr,
        fixedPayInr: data.fixedPayInr,
        variablePayInr: data.variablePayInr,
        joiningBonusInr: data.joiningBonusInr,
        esopsInr: data.esopsInr,
        qrVerificationUrl,
      });

      // Save to secure local vault
      const uploadDir = path.join(process.cwd(), 'uploads');
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }

      const fileName = `${uniqueOfferCode}.pdf`;
      const filePath = path.join(uploadDir, fileName);
      fs.writeFileSync(filePath, pdfBuffer);

      const crypto = await import('crypto');
      const documentSha256 = crypto.createHash('sha256').update(pdfBuffer).digest('hex');

      const offer = await this.prisma.offer.create({
        data: {
          uniqueOfferCode,
          candidateId: candidate.id,
          organizationId: org.id,
          issuedByHrId: user.userId,
          source: 'HR_ISSUED',
          roleTitle: data.roleTitle,
          location: data.location,
          ctcTotalInr: data.ctcTotalInr,
          fixedPayInr: data.fixedPayInr,
          variablePayInr: data.variablePayInr,
          joiningBonusInr: data.joiningBonusInr,
          esopsInr: data.esopsInr,
          documentKey: fileName,
          documentSha256,
          verificationStatus: 'VERIFIED', // HR-issued offers from verified companies are auto-verified
          candidateStatus: 'OFFERED',
          aiFraudScore: 0,
        },
        include: {
          organization: true,
          candidate: { select: { id: true, fullName: true, email: true } },
        },
      });

      await this.auditService.logAction({
        actorId: user.userId,
        actorRole: user.role,
        action: 'OFFER_ISSUED_BY_HR',
        resourceType: 'Offer',
        resourceId: offer.id,
        metadata: {
          uniqueOfferCode,
          candidateEmail: candidate.email,
          ctcTotal: data.ctcTotalInr,
        },
      });

      res.status(201).json({
        success: true,
        offer,
        downloadUrl: `/api/offers/${offer.id}/download`,
        qrVerificationUrl,
      });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  };

  uploadCandidateOffer = async (req: Request, res: Response): Promise<void> => {
    try {
      const user = req.user!;
      const file = req.file;

      if (!file) {
        res.status(400).json({ success: false, error: 'Offer document file (PDF) is required' });
        return;
      }

      // Check PDF magic byte
      const buffer = fs.readFileSync(file.path);
      const isPdf = buffer.toString('utf-8', 0, 4) === '%PDF';
      if (!isPdf) {
        fs.unlinkSync(file.path);
        res.status(400).json({ success: false, error: 'Invalid file format: Uploaded file is not a valid PDF document' });
        return;
      }

      const {
        organizationId,
        roleTitle,
        location,
        ctcTotalInr,
        fixedPayInr,
        variablePayInr,
        joiningBonusInr,
        esopsInr,
        hrContactEmail,
      } = req.body;

      const ctcTotal = parseFloat(ctcTotalInr);
      const fixed = parseFloat(fixedPayInr);
      const variable = parseFloat(variablePayInr);
      const bonus = joiningBonusInr ? parseFloat(joiningBonusInr) : 0;
      const esops = esopsInr ? parseFloat(esopsInr) : 0;

      // Run 4-stage verification analysis
      const analysis = await this.verificationEngine.analyzeOfferDocument({
        buffer,
        fileName: file.originalname,
        claimedCandidateId: user.userId,
        claimedOrgId: organizationId,
        claimedRole: roleTitle,
        hrEmail: hrContactEmail,
        ctcTotal,
        fixedPay: fixed,
        variablePay: variable,
        joiningBonus: bonus,
        esops,
      });

      const uniqueOfferCode = generateOfferCode();

      const offer = await this.prisma.offer.create({
        data: {
          uniqueOfferCode,
          candidateId: user.userId,
          organizationId,
          source: 'CANDIDATE_UPLOADED',
          roleTitle,
          location: location || 'Remote / Hybrid',
          ctcTotalInr: ctcTotal,
          fixedPayInr: fixed,
          variablePayInr: variable,
          joiningBonusInr: bonus,
          esopsInr: esops,
          documentKey: file.filename,
          documentSha256: analysis.sha256,
          textFingerprint: analysis.simHash,
          verificationStatus: analysis.recommendedStatus,
          candidateStatus: 'OFFERED',
          aiFraudScore: analysis.aiFraudScore,
          aiFlagsJson: JSON.stringify(analysis.flags),
        },
        include: {
          organization: true,
        },
      });

      await this.auditService.logAction({
        actorId: user.userId,
        actorRole: user.role,
        action: 'OFFER_UPLOADED_BY_CANDIDATE',
        resourceType: 'Offer',
        resourceId: offer.id,
        metadata: {
          uniqueOfferCode,
          aiFraudScore: analysis.aiFraudScore,
          flagsCount: analysis.flags.length,
          status: analysis.recommendedStatus,
        },
      });

      res.status(201).json({
        success: true,
        offer,
        verificationAnalysis: analysis,
      });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  };

  getCandidateOffers = async (req: Request, res: Response): Promise<void> => {
    try {
      const user = req.user!;
      const offers = await this.prisma.offer.findMany({
        where: { candidateId: user.userId },
        include: {
          organization: true,
          consentGrants: {
            include: { requestingOrg: { select: { id: true, legalName: true } } },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      res.json({ success: true, offers });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  };

  updateCandidateStatus = async (req: Request, res: Response): Promise<void> => {
    try {
      const user = req.user!;
      const { id } = req.params;
      const { status } = candidateStatusSchema.parse(req.body);

      const offer = await this.prisma.offer.findUnique({
        where: { id },
      });

      if (!offer || offer.candidateId !== user.userId) {
        res.status(404).json({ success: false, error: 'Offer not found or unauthorized' });
        return;
      }

      // Validate lifecycle state machine
      const validTransitions: Record<string, string[]> = {
        OFFERED: ['ACCEPTED', 'DECLINED', 'WITHDRAWN'],
        ACCEPTED: ['JOINED', 'DECLINED', 'WITHDRAWN'],
        DECLINED: [],
        WITHDRAWN: [],
        JOINED: [],
      };

      if (!validTransitions[offer.candidateStatus]?.includes(status)) {
        res.status(400).json({
          success: false,
          error: `Invalid lifecycle transition: Cannot transition from ${offer.candidateStatus} to ${status}`,
        });
        return;
      }

      const updated = await this.prisma.offer.update({
        where: { id },
        data: { candidateStatus: status },
      });

      await this.auditService.logAction({
        actorId: user.userId,
        actorRole: user.role,
        action: 'OFFER_LIFECYCLE_STATUS_UPDATED',
        resourceType: 'Offer',
        resourceId: id,
        metadata: {
          previousStatus: offer.candidateStatus,
          newStatus: status,
        },
      });

      res.json({ success: true, offer: updated });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  };

  getHrVerificationQueue = async (req: Request, res: Response): Promise<void> => {
    try {
      const user = req.user!;
      if (!user.organizationId) {
        res.status(403).json({ success: false, error: 'User must belong to an organization' });
        return;
      }

      const queue = await this.prisma.offer.findMany({
        where: {
          organizationId: user.organizationId,
          source: 'CANDIDATE_UPLOADED',
        },
        include: {
          candidate: { select: { id: true, fullName: true, email: true } },
          organization: true,
        },
        orderBy: { createdAt: 'desc' },
      });

      res.json({ success: true, queue });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  };

  verifyCandidateOffer = async (req: Request, res: Response): Promise<void> => {
    try {
      const user = req.user!;
      const { id } = req.params;
      const { decision, reasonNote, flagAsFraud } = verifyDecisionSchema.parse(req.body);

      const offer = await this.prisma.offer.findUnique({
        where: { id },
      });

      if (!offer || offer.organizationId !== user.organizationId) {
        res.status(404).json({ success: false, error: 'Offer not found or not belonging to your company' });
        return;
      }

      const updated = await this.prisma.offer.update({
        where: { id },
        data: {
          verificationStatus: decision,
        },
      });

      // If HR flags as fraud, automatically create an official Fraud Report
      if (flagAsFraud && decision === 'REJECTED') {
        await this.prisma.fraudReport.create({
          data: {
            reporterId: user.userId,
            targetType: 'OFFER',
            targetId: offer.id,
            category: 'FAKE_OFFER',
            description: `Employer rejected offer as counterfeit: ${reasonNote || 'Unissued or tampered offer letter claimed'}`,
            evidenceKeys: JSON.stringify([offer.documentKey || '']),
            status: 'OPEN',
          },
        });
      }

      await this.auditService.logAction({
        actorId: user.userId,
        actorRole: user.role,
        action: `OFFER_${decision}`,
        resourceType: 'Offer',
        resourceId: id,
        metadata: {
          decision,
          reasonNote,
          flagAsFraud,
        },
      });

      res.json({ success: true, offer: updated });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  };

  getPublicVerification = async (req: Request, res: Response): Promise<void> => {
    try {
      const { offerCode } = req.params;

      const offer = await this.prisma.offer.findUnique({
        where: { uniqueOfferCode: offerCode },
        include: {
          organization: {
            select: {
              legalName: true,
              verificationStatus: true,
              verifiedDomains: true,
              isBlacklisted: true,
            },
          },
        },
      });

      if (!offer) {
        res.status(404).json({
          success: false,
          error: 'Invalid Offer Code: No corresponding record registered on OfferTrust',
          isAuthentic: false,
        });
        return;
      }

      // Public verification exposes ZERO private salary fields
      res.json({
        success: true,
        isAuthentic: offer.verificationStatus === 'VERIFIED',
        verificationDetails: {
          uniqueOfferCode: offer.uniqueOfferCode,
          roleTitle: offer.roleTitle,
          location: offer.location,
          verificationStatus: offer.verificationStatus,
          issuingOrganization: offer.organization.legalName,
          orgVerificationStatus: offer.organization.verificationStatus,
          isOrgBlacklisted: offer.organization.isBlacklisted,
          documentSha256: offer.documentSha256,
          issuedAt: offer.createdAt,
          message: offer.verificationStatus === 'VERIFIED'
            ? 'Official Verified Offer: Document authenticity and corporate credentials cryptographically confirmed.'
            : `Status: ${offer.verificationStatus}`,
        },
      });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  };

  downloadOfferDocument = async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const offer = await this.prisma.offer.findUnique({ where: { id } });

      if (!offer || !offer.documentKey) {
        res.status(404).json({ success: false, error: 'Document file not found' });
        return;
      }

      const filePath = path.join(process.cwd(), 'uploads', offer.documentKey);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ success: false, error: 'Physical document file missing on server' });
        return;
      }

      res.download(filePath, `${offer.uniqueOfferCode}.pdf`);
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  };

  getFilteredOfferById = async (req: Request, res: Response): Promise<void> => {
    // Supplied by createAbacFilter middleware
    const filteredOffer = (req as any).filteredOffer;
    res.json({ success: true, offer: filteredOffer });
  };
}
