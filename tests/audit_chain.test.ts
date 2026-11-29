import request from 'supertest';
import { createApp } from '../src/app';

const { app, prisma } = createApp();

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Cryptographic Audit Trail Integrity', () => {
  it('should confirm all SHA-256 hash chains are mathematically valid from genesis', async () => {
    const res = await request(app).get('/api/audit/verify-chain');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.auditTrailIntact).toBe(true);
    expect(res.body.totalLogsAudited).toBeGreaterThan(0);
    expect(res.body.brokenAtLogId).toBeNull();
  });
});
