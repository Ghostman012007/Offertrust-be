"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FraudController = void 0;
const zod_1 = require("zod");
const fileReportSchema = zod_1.z.object({
    targetType: zod_1.z.enum(['CANDIDATE', 'HR', 'COMPANY', 'OFFER']),
    targetId: zod_1.z.string().min(1),
    category: zod_1.z.enum(['FAKE_OFFER', 'SALARY_TAMPERING', 'IMPERSONATION', 'GHOSTING_RETRACT']),
    description: zod_1.z.string().min(10),
    evidenceKeys: zod_1.z.array(zod_1.z.string()).optional().default([]),
});
const decideReportSchema = zod_1.z.object({
    decision: zod_1.z.enum(['CONFIRMED', 'DISMISSED']),
    decisionReason: zod_1.z.string().min(10),
});
const appealSchema = zod_1.z.object({
    appealText: zod_1.z.string().min(10),
    appealEvidenceKeys: zod_1.z.array(zod_1.z.string()).optional().default([]),
});
class FraudController {
    prisma;
    auditService;
    constructor(prisma, auditService) {
        this.prisma = prisma;
        this.auditService = auditService;
    }
    fileReport = async (req, res) => {
        try {
            const user = req.user;
            const data = fileReportSchema.parse(req.body);
            const report = await this.prisma.fraudReport.create({
                data: {
                    reporterId: user.userId,
                    targetType: data.targetType,
                    targetId: data.targetId,
                    category: data.category,
                    description: data.description,
                    evidenceKeys: JSON.stringify(data.evidenceKeys),
                    status: 'OPEN',
                },
                include: {
                    reporter: { select: { fullName: true, email: true, role: true } },
                },
            });
            await this.auditService.logAction({
                actorId: user.userId,
                actorRole: user.role,
                action: 'FRAUD_REPORT_FILED',
                resourceType: 'FraudReport',
                resourceId: report.id,
                metadata: {
                    targetType: data.targetType,
                    targetId: data.targetId,
                    category: data.category,
                },
            });
            res.status(201).json({ success: true, fraudReport: report });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    getReportsQueue = async (req, res) => {
        try {
            const reports = await this.prisma.fraudReport.findMany({
                include: {
                    reporter: { select: { fullName: true, email: true, role: true } },
                    blacklistEntries: true,
                },
                orderBy: { createdAt: 'desc' },
            });
            res.json({ success: true, reports });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    decideReport = async (req, res) => {
        try {
            const user = req.user;
            const { id } = req.params;
            const { decision, decisionReason } = decideReportSchema.parse(req.body);
            const report = await this.prisma.fraudReport.findUnique({
                where: { id },
            });
            if (!report) {
                res.status(404).json({ success: false, error: 'Fraud report not found' });
                return;
            }
            const updated = await this.prisma.fraudReport.update({
                where: { id },
                data: {
                    status: decision,
                    assignedAdminId: user.userId,
                    decisionReason,
                    decidedAt: new Date(),
                },
            });
            // Due process: only blacklist when CONFIRMED
            if (decision === 'CONFIRMED') {
                await this.prisma.blacklistEntry.create({
                    data: {
                        entityType: report.targetType,
                        entityId: report.targetId,
                        fraudReportId: report.id,
                        activeStatus: 'ACTIVE',
                        reasonSummary: decisionReason,
                    },
                });
                // Update target entity blacklist state
                if (report.targetType === 'CANDIDATE' || report.targetType === 'HR') {
                    await this.prisma.user.updateMany({
                        where: { id: report.targetId },
                        data: { isBlacklisted: true },
                    });
                }
                else if (report.targetType === 'COMPANY') {
                    await this.prisma.organization.updateMany({
                        where: { id: report.targetId },
                        data: { isBlacklisted: true, verificationStatus: 'SUSPENDED' },
                    });
                }
            }
            await this.auditService.logAction({
                actorId: user.userId,
                actorRole: user.role,
                action: `FRAUD_REPORT_${decision}`,
                resourceType: 'FraudReport',
                resourceId: id,
                metadata: { decision, decisionReason, targetType: report.targetType },
            });
            res.json({ success: true, fraudReport: updated });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    submitAppeal = async (req, res) => {
        try {
            const user = req.user;
            const { id } = req.params; // blacklistEntry id
            const { appealText, appealEvidenceKeys } = appealSchema.parse(req.body);
            const entry = await this.prisma.blacklistEntry.findUnique({
                where: { id },
            });
            if (!entry) {
                res.status(404).json({ success: false, error: 'Blacklist entry not found' });
                return;
            }
            const updated = await this.prisma.blacklistEntry.update({
                where: { id },
                data: {
                    activeStatus: 'UNDER_APPEAL',
                    appealText,
                    appealEvidenceKeys: JSON.stringify(appealEvidenceKeys),
                },
            });
            await this.auditService.logAction({
                actorId: user.userId,
                actorRole: user.role,
                action: 'BLACKLIST_APPEAL_SUBMITTED',
                resourceType: 'BlacklistEntry',
                resourceId: id,
            });
            res.json({ success: true, blacklistEntry: updated });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    reviewAppeal = async (req, res) => {
        try {
            const user = req.user;
            const { id } = req.params;
            const { decision, note } = req.body; // 'OVERTURNED' | 'ACTIVE'
            const entry = await this.prisma.blacklistEntry.findUnique({ where: { id } });
            if (!entry) {
                res.status(404).json({ success: false, error: 'Entry not found' });
                return;
            }
            const updated = await this.prisma.blacklistEntry.update({
                where: { id },
                data: {
                    activeStatus: decision,
                    appealDecisionNote: note,
                },
            });
            // If overturned, reinstate the user / company
            if (decision === 'OVERTURNED') {
                if (entry.entityType === 'CANDIDATE' || entry.entityType === 'HR') {
                    await this.prisma.user.updateMany({
                        where: { id: entry.entityId },
                        data: { isBlacklisted: false },
                    });
                }
                else if (entry.entityType === 'COMPANY') {
                    await this.prisma.organization.updateMany({
                        where: { id: entry.entityId },
                        data: { isBlacklisted: false, verificationStatus: 'VERIFIED' },
                    });
                }
            }
            await this.auditService.logAction({
                actorId: user.userId,
                actorRole: user.role,
                action: `BLACKLIST_APPEAL_${decision}`,
                resourceType: 'BlacklistEntry',
                resourceId: id,
                metadata: { decision, note },
            });
            res.json({ success: true, blacklistEntry: updated });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    getBlacklistRegistry = async (req, res) => {
        try {
            const entries = await this.prisma.blacklistEntry.findMany({
                include: { fraudReport: true },
                orderBy: { createdAt: 'desc' },
            });
            res.json({ success: true, entries });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
}
exports.FraudController = FraudController;
