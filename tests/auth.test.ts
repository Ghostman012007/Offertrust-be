import request from 'supertest';
import { createApp } from '../src/app';

const { app, prisma } = createApp();

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Authentication & RBAC Invariants', () => {
  it('should successfully log in candidate Aarav with correct credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'aarav@candidate.org',
        password: 'Password123!',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.role).toBe('CANDIDATE');
    expect(res.body.user.email).toBe('aarav@candidate.org');
  });

  it('should block login for blacklisted fraudulent user', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'vikram@scammer.org',
        password: 'Password123!',
      });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.isBlacklisted).toBe(true);
    expect(res.body.error).toContain('Account Suspended');
  });

  it('should reject invalid password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'aarav@candidate.org',
        password: 'WrongPassword!',
      });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});
