import request from 'supertest';
import { createApp } from '../src/app';

const { app, prisma } = createApp();

let candidateToken: string;
let hrToken: string;
let candidateId: string;
let razorpayOfferId: string;

beforeAll(async () => {
  // Login Candidate Aarav
  const candRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'aarav@candidate.org', password: 'Password123!' });
  candidateToken = candRes.body.token;
  candidateId = candRes.body.user.id;

  // Login HR Karan (Microsoft)
  const hrRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'karan.m@microsoft.com', password: 'Password123!' });
  hrToken = hrRes.body.token;

  // Find Aarav's Razorpay offer (OT-2026-849210)
  const offer = await prisma.offer.findUnique({
    where: { uniqueOfferCode: 'OT-2026-849210' },
  });
  razorpayOfferId = offer!.id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('ABAC Consent Gating & Privacy-Preserving Lookups', () => {
  it('should allow HR to do privacy-preserving boolean check without leaking salary or company', async () => {
    const res = await request(app)
      .get('/api/consents/hr/candidate-check?email=aarav@candidate.org')
      .set('Authorization', `Bearer ${hrToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.hasVerifiedOffers).toBe(true);
    expect(res.body.verifiedOfferCount).toBeGreaterThan(0);
    // Salary and company MUST NOT be in response
    expect(res.body.ctcTotalInr).toBeUndefined();
    expect(res.body.offers[0].company).toBeUndefined();
  });

  it('should return masked offer details when HR has partial consent (total CTC only, breakdown hidden)', async () => {
    const res = await request(app)
      .get(`/api/offers/${razorpayOfferId}`)
      .set('Authorization', `Bearer ${hrToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.offer.ctcTotalInr).toBe(2400000); // consented
    expect(res.body.offer.fixedPayInr).toBeNull(); // masked by ABAC
    expect(res.body.offer.variablePayInr).toBeNull(); // masked by ABAC
    expect(res.body.offer.documentKey).toBeNull(); // masked by ABAC
  });

  it('should allow candidate to instantly revoke consent and subsequently block HR access', async () => {
    // 1. Find active consent grant
    const grant = await prisma.consentGrant.findFirst({
      where: {
        candidateId,
        offerId: razorpayOfferId,
        status: 'APPROVED',
      },
    });
    expect(grant).toBeDefined();

    // 2. Candidate revokes consent
    const revokeRes = await request(app)
      .post(`/api/consents/${grant!.id}/revoke`)
      .set('Authorization', `Bearer ${candidateToken}`);

    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.consentGrant.status).toBe('REVOKED');

    // 3. HR tries to query the offer now -> MUST BE FORBIDDEN (403)
    const blockedRes = await request(app)
      .get(`/api/offers/${razorpayOfferId}`)
      .set('Authorization', `Bearer ${hrToken}`);

    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.requiresConsent).toBe(true);
  });
});
