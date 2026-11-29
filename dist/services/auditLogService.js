"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuditLogService = void 0;
const hashChain_1 = require("../utils/hashChain");
class AuditLogService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async logAction(params) {
        const lastLog = await this.prisma.auditLog.findFirst({
            orderBy: { timestamp: 'desc' },
        });
        const previousLogHash = lastLog ? lastLog.currentLogHash : hashChain_1.GENESIS_HASH;
        const payloadToHash = {
            actorId: params.actorId || null,
            actorRole: params.actorRole || null,
            action: params.action,
            resourceType: params.resourceType,
            resourceId: params.resourceId,
            metadata: params.metadata || {},
            timestamp: new Date().toISOString(),
        };
        const currentLogHash = (0, hashChain_1.computeNextLogHash)(previousLogHash, payloadToHash);
        return this.prisma.auditLog.create({
            data: {
                actorId: params.actorId,
                actorRole: params.actorRole,
                action: params.action,
                resourceType: params.resourceType,
                resourceId: params.resourceId,
                ipAddress: params.ipAddress,
                metadataJson: params.metadata ? JSON.stringify(params.metadata) : null,
                previousLogHash,
                currentLogHash,
            },
        });
    }
    async verifyAuditChain() {
        const logs = await this.prisma.auditLog.findMany({
            orderBy: { timestamp: 'asc' },
        });
        let previousHash = hashChain_1.GENESIS_HASH;
        for (const log of logs) {
            if (log.previousLogHash !== previousHash) {
                return { isValid: false, brokenAtLogId: log.id, totalLogs: logs.length };
            }
            previousHash = log.currentLogHash;
        }
        return { isValid: true, totalLogs: logs.length };
    }
}
exports.AuditLogService = AuditLogService;
