import request from 'supertest';
import { createApp } from '../src/app';

const { app, prisma } = createApp();

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Offer Verification & Public QR Invariants', () => {
  it('should verify genuine offer publicly via offer code without leaking confidential salary', async () => {
    const res = await request(app).get('/api/offers/verify/OT-2026-849210');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.isAuthentic).toBe(true);
    expect(res.body.verificationDetails.issuingOrganization).toContain('Razorpay');
    expect(res.body.verificationDetails.verificationStatus).toBe('VERIFIED');
    expect(res.body.verificationDetails.documentSha256).toBeDefined();

    // STRICT CHECK: Public endpoint must NEVER expose salary values
    expect(res.body.verificationDetails.ctcTotalInr).toBeUndefined();
    expect(res.body.verificationDetails.fixedPayInr).toBeUndefined();
    expect(res.body.verificationDetails.variablePayInr).toBeUndefined();
  });

  it('should return 404 for fabricated fake offer code', async () => {
    const res = await request(app).get('/api/offers/verify/OT-2026-000000-FAKE');

    expect(res.status).toBe(404);
    expect(res.body.isAuthentic).toBe(false);
  });

  it('should enforce k-anonymity (k >= 5) on compensation benchmarks', async () => {
    // There are >= 5 Software Engineer offers in seed -> kAnonymityMet should be true
    const resMet = await request(app).get('/api/transparency/benchmarks?role=Software%20Engineer');
    expect(resMet.status).toBe(200);
    expect(resMet.body.kAnonymityMet).toBe(true);
    expect(resMet.body.benchmarks.medianCtcLpa).toBeGreaterThan(0);

    // Query for a non-existent or single-candidate role -> kAnonymityMet should be false
    const resBlocked = await request(app).get('/api/transparency/benchmarks?role=ObscureRareRole99');
    expect(resBlocked.status).toBe(200);
    expect(resBlocked.body.kAnonymityMet).toBe(false);
    expect(resBlocked.body.benchmarks).toBeNull();
    expect(resBlocked.body.message).toContain('Privacy Protection Active');
  });
});
