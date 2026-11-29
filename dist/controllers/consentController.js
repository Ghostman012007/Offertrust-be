"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConsentController = void 0;
const zod_1 = require("zod");
const requestConsentSchema = zod_1.z.object({
    candidateEmail: zod_1.z.string().email(),
    offerId: zod_1.z.string().uuid(),
    purposeNote: zod_1.z.string().min(5),
    scope: zod_1.z.object({
        show_existence: zod_1.z.boolean().default(true),
        show_company: zod_1.z.boolean().default(true),
        show_total_ctc: zod_1.z.boolean().default(true),
        show_breakdown: zod_1.z.boolean().default(false),
        show_document: zod_1.z.boolean().default(false),
    }),
});
const respondConsentSchema = zod_1.z.object({
    status: zod_1.z.enum(['APPROVED', 'DENIED']),
    scope: zod_1.z.object({
        show_existence: zod_1.z.boolean(),
        show_company: zod_1.z.boolean(),
        show_total_ctc: zod_1.z.boolean(),
        show_breakdown: zod_1.z.boolean(),
        show_document: zod_1.z.boolean(),
    }).optional(),
    expiryDays: zod_1.z.number().min(1).max(90).optional().default(7),
});
class ConsentController {
    prisma;
    auditService;
    constructor(prisma, auditService) {
        this.prisma = prisma;
        this.auditService = auditService;
    }
    candidateCheck = async (req, res) => {
        try {
            const email = req.query.email;
            if (!email) {
                res.status(400).json({ success: false, error: 'Candidate email query parameter required' });
                return;
            }
            const candidate = await this.prisma.user.findUnique({
                where: { email },
                include: {
                    offersAsCandidate: {
                        where: { verificationStatus: 'VERIFIED' },
                        select: { id: true, verificationStatus: true, candidateStatus: true },
                    },
                },
            });
            if (!candidate) {
                res.json({
                    success: true,
                    candidateExists: false,
                    hasVerifiedOffers: false,
                    verifiedOfferCount: 0,
                    offers: [],
                });
                return;
            }
            // Return ONLY privacy-preserving status, zero financial or company exposure
            res.json({
                success: true,
                candidateExists: true,
                candidateId: candidate.id,
                candidateName: candidate.fullName,
                hasVerifiedOffers: candidate.offersAsCandidate.length > 0,
                verifiedOfferCount: candidate.offersAsCandidate.length,
                // Offer references for requesting consent (ID and status only)
                offers: candidate.offersAsCandidate.map(o => ({
                    offerId: o.id,
                    candidateStatus: o.candidateStatus,
                })),
            });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    requestConsent = async (req, res) => {
        try {
            const user = req.user;
            if (!user.organizationId) {
                res.status(403).json({ success: false, error: 'Must belong to an organization to request consent' });
                return;
            }
            const data = requestConsentSchema.parse(req.body);
            const candidate = await this.prisma.user.findUnique({
                where: { email: data.candidateEmail },
            });
            if (!candidate) {
                res.status(404).json({ success: false, error: 'Candidate not found' });
                return;
            }
            const offer = await this.prisma.offer.findUnique({
                where: { id: data.offerId },
            });
            if (!offer || offer.candidateId !== candidate.id) {
                res.status(404).json({ success: false, error: 'Offer not found or not belonging to candidate' });
                return;
            }
            // Check if existing pending or approved request exists
            const existing = await this.prisma.consentGrant.findFirst({
                where: {
                    candidateId: candidate.id,
                    offerId: data.offerId,
                    requestingOrgId: user.organizationId,
                    status: { in: ['PENDING', 'APPROVED'] },
                    revokedAt: null,
                },
            });
            if (existing) {
                res.status(400).json({
                    success: false,
                    error: `A consent request in status '${existing.status}' already exists for this candidate`,
                    consentId: existing.id,
                });
                return;
            }
            const grant = await this.prisma.consentGrant.create({
                data: {
                    candidateId: candidate.id,
                    offerId: data.offerId,
                    requestingHrId: user.userId,
                    requestingOrgId: user.organizationId,
                    status: 'PENDING',
                    scopeJson: JSON.stringify(data.scope),
                    purposeNote: data.purposeNote,
                },
                include: {
                    requestingOrg: true,
                    offer: { select: { uniqueOfferCode: true, roleTitle: true } },
                },
            });
            await this.auditService.logAction({
                actorId: user.userId,
                actorRole: user.role,
                action: 'CONSENT_REQUESTED_BY_HR',
                resourceType: 'ConsentGrant',
                resourceId: grant.id,
                metadata: {
                    candidateEmail: candidate.email,
                    purpose: data.purposeNote,
                },
            });
            res.status(201).json({ success: true, consentGrant: grant });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    getCandidateConsents = async (req, res) => {
        try {
            const user = req.user;
            const consents = await this.prisma.consentGrant.findMany({
                where: { candidateId: user.userId },
                include: {
                    requestingOrg: true,
                    requestingHr: { select: { fullName: true, email: true } },
                    offer: {
                        include: { organization: true },
                    },
                },
                orderBy: { createdAt: 'desc' },
            });
            res.json({ success: true, consents });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    respondConsent = async (req, res) => {
        try {
            const user = req.user;
            const { id } = req.params;
            const { status, scope, expiryDays } = respondConsentSchema.parse(req.body);
            const grant = await this.prisma.consentGrant.findUnique({
                where: { id },
            });
            if (!grant || grant.candidateId !== user.userId) {
                res.status(404).json({ success: false, error: 'Consent request not found or unauthorized' });
                return;
            }
            const now = new Date();
            const expiresAt = status === 'APPROVED' ? new Date(now.getTime() + expiryDays * 24 * 60 * 60 * 1000) : null;
            const updated = await this.prisma.consentGrant.update({
                where: { id },
                data: {
                    status,
                    scopeJson: scope ? JSON.stringify(scope) : grant.scopeJson,
                    grantedAt: status === 'APPROVED' ? now : null,
                    expiresAt,
                },
                include: {
                    requestingOrg: true,
                },
            });
            await this.auditService.logAction({
                actorId: user.userId,
                actorRole: user.role,
                action: `CONSENT_${status}`,
                resourceType: 'ConsentGrant',
                resourceId: id,
                metadata: { status, expiresAt },
            });
            res.json({ success: true, consentGrant: updated });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    revokeConsent = async (req, res) => {
        try {
            const user = req.user;
            const { id } = req.params;
            const grant = await this.prisma.consentGrant.findUnique({
                where: { id },
            });
            if (!grant || grant.candidateId !== user.userId) {
                res.status(404).json({ success: false, error: 'Consent request not found or unauthorized' });
                return;
            }
            const updated = await this.prisma.consentGrant.update({
                where: { id },
                data: {
                    status: 'REVOKED',
                    revokedAt: new Date(),
                },
            });
            await this.auditService.logAction({
                actorId: user.userId,
                actorRole: user.role,
                action: 'CONSENT_REVOKED_BY_CANDIDATE',
                resourceType: 'ConsentGrant',
                resourceId: id,
            });
            res.json({
                success: true,
                message: 'Consent revoked immediately. Employer access terminated.',
                consentGrant: updated,
            });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    getHrConsents = async (req, res) => {
        try {
            const user = req.user;
            if (!user.organizationId) {
                res.status(403).json({ success: false, error: 'Must belong to an organization' });
                return;
            }
            const consents = await this.prisma.consentGrant.findMany({
                where: { requestingOrgId: user.organizationId },
                include: {
                    candidate: { select: { fullName: true, email: true } },
                    offer: { select: { id: true, uniqueOfferCode: true, roleTitle: true } },
                },
                orderBy: { createdAt: 'desc' },
            });
            res.json({ success: true, consents });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
}
exports.ConsentController = ConsentController;
