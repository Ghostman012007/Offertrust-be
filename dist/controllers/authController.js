"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthController = void 0;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const zod_1 = require("zod");
const registerSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(6),
    fullName: zod_1.z.string().min(2),
    role: zod_1.z.enum(['CANDIDATE', 'HR', 'COMPANY_ADMIN', 'PLACEMENT_COORDINATOR', 'SUPER_ADMIN']),
    organizationId: zod_1.z.string().optional().nullable(),
    institutionId: zod_1.z.string().optional().nullable(),
    orgLegalName: zod_1.z.string().optional(),
    orgDomains: zod_1.z.string().optional(),
});
const loginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string(),
});
class AuthController {
    prisma;
    auditService;
    constructor(prisma, auditService) {
        this.prisma = prisma;
        this.auditService = auditService;
    }
    register = async (req, res) => {
        try {
            const data = registerSchema.parse(req.body);
            const existing = await this.prisma.user.findUnique({
                where: { email: data.email },
            });
            if (existing) {
                res.status(400).json({ success: false, error: 'User with this email already exists' });
                return;
            }
            let organizationId = data.organizationId;
            // If HR/Company registering with a new organization
            if ((data.role === 'HR' || data.role === 'COMPANY_ADMIN') && !organizationId && data.orgLegalName) {
                const org = await this.prisma.organization.create({
                    data: {
                        legalName: data.orgLegalName,
                        verifiedDomains: data.orgDomains || data.email.split('@')[1] || '',
                        verificationStatus: 'PENDING',
                    },
                });
                organizationId = org.id;
            }
            const passwordHash = await bcryptjs_1.default.hash(data.password, 10);
            const user = await this.prisma.user.create({
                data: {
                    email: data.email,
                    passwordHash,
                    fullName: data.fullName,
                    role: data.role,
                    organizationId: organizationId || null,
                    institutionId: data.institutionId || null,
                },
                include: {
                    organization: true,
                },
            });
            const secret = process.env.JWT_SECRET || 'offertrust_jwt_secret_production_2026_key_secure';
            const token = jsonwebtoken_1.default.sign({
                userId: user.id,
                email: user.email,
                role: user.role,
                organizationId: user.organizationId,
                institutionId: user.institutionId,
            }, secret, { expiresIn: '7d' });
            await this.auditService.logAction({
                actorId: user.id,
                actorRole: user.role,
                action: 'USER_REGISTERED',
                resourceType: 'User',
                resourceId: user.id,
                ipAddress: req.ip,
                metadata: { role: user.role, email: user.email },
            });
            res.status(201).json({
                success: true,
                token,
                user: {
                    id: user.id,
                    email: user.email,
                    fullName: user.fullName,
                    role: user.role,
                    organization: user.organization,
                    institutionId: user.institutionId,
                },
            });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message || 'Registration failed' });
        }
    };
    login = async (req, res) => {
        try {
            const { email, password } = loginSchema.parse(req.body);
            const user = await this.prisma.user.findUnique({
                where: { email },
                include: { organization: true },
            });
            if (!user) {
                res.status(401).json({ success: false, error: 'Invalid email or password' });
                return;
            }
            if (user.isBlacklisted) {
                res.status(403).json({
                    success: false,
                    error: 'Account Suspended: This profile has been blacklisted for verified recruitment fraud. You may submit a formal appeal.',
                    isBlacklisted: true,
                });
                return;
            }
            const isMatch = await bcryptjs_1.default.compare(password, user.passwordHash);
            if (!isMatch) {
                res.status(401).json({ success: false, error: 'Invalid email or password' });
                return;
            }
            const secret = process.env.JWT_SECRET || 'offertrust_jwt_secret_production_2026_key_secure';
            const token = jsonwebtoken_1.default.sign({
                userId: user.id,
                email: user.email,
                role: user.role,
                organizationId: user.organizationId,
                institutionId: user.institutionId,
            }, secret, { expiresIn: '7d' });
            await this.auditService.logAction({
                actorId: user.id,
                actorRole: user.role,
                action: 'USER_LOGIN',
                resourceType: 'User',
                resourceId: user.id,
                ipAddress: req.ip,
            });
            res.json({
                success: true,
                token,
                user: {
                    id: user.id,
                    email: user.email,
                    fullName: user.fullName,
                    role: user.role,
                    organization: user.organization,
                    institutionId: user.institutionId,
                },
            });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message || 'Login failed' });
        }
    };
    verifyDomain = async (req, res) => {
        try {
            const { organizationId, domain } = req.body;
            const org = await this.prisma.organization.findUnique({
                where: { id: organizationId },
            });
            if (!org) {
                res.status(404).json({ success: false, error: 'Organization not found' });
                return;
            }
            const domains = org.verifiedDomains ? org.verifiedDomains.split(',').map(d => d.trim()) : [];
            if (!domains.includes(domain)) {
                domains.push(domain);
            }
            const updated = await this.prisma.organization.update({
                where: { id: organizationId },
                data: {
                    verifiedDomains: domains.join(','),
                    verificationStatus: 'VERIFIED',
                },
            });
            await this.auditService.logAction({
                actorId: req.user?.userId,
                actorRole: req.user?.role,
                action: 'ORGANIZATION_DOMAIN_VERIFIED',
                resourceType: 'Organization',
                resourceId: organizationId,
                metadata: { domain, status: 'VERIFIED' },
            });
            res.json({ success: true, organization: updated });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    getTrustProfile = async (req, res) => {
        try {
            const { id } = req.params;
            const org = await this.prisma.organization.findUnique({
                where: { id },
                include: {
                    _count: {
                        select: {
                            offers: { where: { verificationStatus: 'VERIFIED' } },
                        },
                    },
                },
            });
            if (!org) {
                res.status(404).json({ success: false, error: 'Organization not found' });
                return;
            }
            res.json({
                success: true,
                trustProfile: {
                    id: org.id,
                    legalName: org.legalName,
                    verificationStatus: org.verificationStatus,
                    verifiedDomains: org.verifiedDomains.split(',').map(d => d.trim()),
                    isBlacklisted: org.isBlacklisted,
                    verifiedOffersIssued: org._count.offers,
                },
            });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
}
exports.AuthController = AuthController;
