import { PrismaClient } from '@prisma/client';
import { GENESIS_HASH, computeNextLogHash } from '../utils/hashChain';

export class AuditLogService {
  constructor(private prisma: PrismaClient) {}

  async logAction(params: {
    actorId?: string;
    actorRole?: string;
    action: string;
    resourceType: string;
    resourceId: string;
    ipAddress?: string;
    metadata?: Record<string, any>;
  }) {
    const lastLog = await this.prisma.auditLog.findFirst({
      orderBy: { timestamp: 'desc' },
    });

    const previousLogHash = lastLog ? lastLog.currentLogHash : GENESIS_HASH;

    const payloadToHash = {
      actorId: params.actorId || null,
      actorRole: params.actorRole || null,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      metadata: params.metadata || {},
      timestamp: new Date().toISOString(),
    };

    const currentLogHash = computeNextLogHash(previousLogHash, payloadToHash);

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

  async verifyAuditChain(): Promise<{ isValid: boolean; brokenAtLogId?: string; totalLogs: number }> {
    const logs = await this.prisma.auditLog.findMany({
      orderBy: { timestamp: 'asc' },
    });

    let previousHash = GENESIS_HASH;
    for (const log of logs) {
      if (log.previousLogHash !== previousHash) {
        return { isValid: false, brokenAtLogId: log.id, totalLogs: logs.length };
      }
      previousHash = log.currentLogHash;
    }

    return { isValid: true, totalLogs: logs.length };
  }
}
