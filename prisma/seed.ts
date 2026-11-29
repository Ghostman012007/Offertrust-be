import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { GENESIS_HASH, computeNextLogHash } from '../src/utils/hashChain';

const prisma = new PrismaClient();

async function main() {
  console.log('[Seed] Clearing existing records...');
  await prisma.auditLog.deleteMany();
  await prisma.blacklistEntry.deleteMany();
  await prisma.fraudReport.deleteMany();
  await prisma.consentGrant.deleteMany();
  await prisma.offer.deleteMany();
  await prisma.user.deleteMany();
  await prisma.organization.deleteMany();

  console.log('[Seed] Seeding Organizations...');
  const razorpay = await prisma.organization.create({
    data: {
      legalName: 'Razorpay Software Private Limited',
      cinOrGstin: 'U72200KA2013PTC097320',
      verifiedDomains: 'razorpay.com',
      verificationStatus: 'VERIFIED',
    },
  });

  const microsoft = await prisma.organization.create({
    data: {
      legalName: 'Microsoft India R&D Pvt Ltd',
      cinOrGstin: 'U72200DL1998PTC093121',
      verifiedDomains: 'microsoft.com',
      verificationStatus: 'VERIFIED',
    },
  });

  const acmeFake = await prisma.organization.create({
    data: {
      legalName: 'Acme Scam & Offshore HR',
      cinOrGstin: 'INVALID_CIN_0099',
      verifiedDomains: 'acmescam.xyz',
      verificationStatus: 'SUSPENDED',
      isBlacklisted: true,
    },
  });

  console.log('[Seed] Seeding Users with Password123! ...');
  const passwordHash = await bcrypt.hash('Password123!', 10);

  // 1. Candidate Aarav
  const aarav = await prisma.user.create({
    data: {
      email: 'aarav@candidate.org',
      passwordHash,
      fullName: 'Aarav Sharma',
      role: 'CANDIDATE',
    },
  });

  // 2. Candidate Neha
  const neha = await prisma.user.create({
    data: {
      email: 'neha@candidate.org',
      passwordHash,
      fullName: 'Neha Gupta',
      role: 'CANDIDATE',
    },
  });

  // 3. HR Priya @ Razorpay
  const priya = await prisma.user.create({
    data: {
      email: 'priya.singh@razorpay.com',
      passwordHash,
      fullName: 'Priya Singh',
      role: 'HR',
      organizationId: razorpay.id,
    },
  });

  // 4. HR Karan @ Microsoft
  const karan = await prisma.user.create({
    data: {
      email: 'karan.m@microsoft.com',
      passwordHash,
      fullName: 'Karan Malhotra',
      role: 'HR',
      organizationId: microsoft.id,
    },
  });

  // 5. Placement Coordinator
  const coordinator = await prisma.user.create({
    data: {
      email: 'placement@iitd.ac.in',
      passwordHash,
      fullName: 'Dr. R. K. Verma',
      role: 'PLACEMENT_COORDINATOR',
      institutionId: 'IIT-DELHI-TNP',
    },
  });

  // 6. Super Admin
  const admin = await prisma.user.create({
    data: {
      email: 'admin@offertrust.org',
      passwordHash,
      fullName: 'Dev Administrator',
      role: 'SUPER_ADMIN',
    },
  });

  // 7. Blacklisted User
  await prisma.user.create({
    data: {
      email: 'vikram@scammer.org',
      passwordHash,
      fullName: 'Vikram Fraudster',
      role: 'CANDIDATE',
      isBlacklisted: true,
    },
  });

  console.log('[Seed] Seeding Offers...');
  // Aarav's verified offer from Razorpay
  const offer1 = await prisma.offer.create({
    data: {
      uniqueOfferCode: 'OT-2026-849210',
      candidateId: aarav.id,
      organizationId: razorpay.id,
      issuedByHrId: priya.id,
      source: 'HR_ISSUED',
      roleTitle: 'Software Engineer',
      location: 'Bengaluru, KA',
      ctcTotalInr: 2400000,
      fixedPayInr: 2000000,
      variablePayInr: 400000,
      joiningBonusInr: 100000,
      documentSha256: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
      verificationStatus: 'VERIFIED',
      candidateStatus: 'ACCEPTED',
      aiFraudScore: 0,
    },
  });

  // Aarav's verified offer from Microsoft
  const offer2 = await prisma.offer.create({
    data: {
      uniqueOfferCode: 'OT-2026-912450',
      candidateId: aarav.id,
      organizationId: microsoft.id,
      issuedByHrId: karan.id,
      source: 'HR_ISSUED',
      roleTitle: 'Software Engineer',
      location: 'Hyderabad, TS',
      ctcTotalInr: 2800000,
      fixedPayInr: 2200000,
      variablePayInr: 600000,
      joiningBonusInr: 200000,
      documentSha256: '5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8',
      verificationStatus: 'VERIFIED',
      candidateStatus: 'OFFERED',
      aiFraudScore: 0,
    },
  });

  // Neha's offer
  await prisma.offer.create({
    data: {
      uniqueOfferCode: 'OT-2026-304192',
      candidateId: neha.id,
      organizationId: razorpay.id,
      issuedByHrId: priya.id,
      source: 'HR_ISSUED',
      roleTitle: 'Software Engineer',
      location: 'Bengaluru, KA',
      ctcTotalInr: 2200000,
      fixedPayInr: 1800000,
      variablePayInr: 400000,
      documentSha256: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
      verificationStatus: 'VERIFIED',
      candidateStatus: 'JOINED',
      aiFraudScore: 0,
    },
  });

  // 3 more verified offers for Software Engineer to satisfy k-anonymity (k >= 5) in benchmarks!
  for (let i = 1; i <= 3; i++) {
    const dummyCandidate = await prisma.user.create({
      data: {
        email: `student${i}@iitd.ac.in`,
        passwordHash,
        fullName: `Candidate ${i}`,
        role: 'CANDIDATE',
        institutionId: 'IIT-DELHI-TNP',
      },
    });

    await prisma.offer.create({
      data: {
        uniqueOfferCode: `OT-2026-70000${i}`,
        candidateId: dummyCandidate.id,
        organizationId: i % 2 === 0 ? microsoft.id : razorpay.id,
        source: 'HR_ISSUED',
        roleTitle: 'Software Engineer',
        location: 'Bengaluru, KA',
        ctcTotalInr: 2000000 + i * 200000,
        fixedPayInr: 1700000 + i * 150000,
        variablePayInr: 300000 + i * 50000,
        verificationStatus: 'VERIFIED',
        candidateStatus: 'ACCEPTED',
        aiFraudScore: 0,
      },
    });
  }

  // Suspicious candidate upload in queue
  await prisma.offer.create({
    data: {
      uniqueOfferCode: 'OT-2026-119988',
      candidateId: aarav.id,
      organizationId: razorpay.id,
      source: 'CANDIDATE_UPLOADED',
      roleTitle: 'Senior Architect',
      location: 'Remote',
      ctcTotalInr: 4500000,
      fixedPayInr: 2000000,
      variablePayInr: 1000000, // 20 + 10 != 45 Lakhs -> Arithmetic mismatch!
      verificationStatus: 'PENDING_VERIFICATION',
      candidateStatus: 'OFFERED',
      aiFraudScore: 65,
      aiFlagsJson: JSON.stringify([
        'CTC_ARITHMETIC_MISMATCH: Fixed (₹20L) + Variable (₹10L) does not sum to Total CTC (₹45L)',
        'UNVERIFIED_EMAIL_DOMAIN: Recruiter email uses generic public domain (hr.razorpay.hiring@gmail.com)',
      ]),
    },
  });

  console.log('[Seed] Seeding Consent Grants...');
  // Microsoft HR Karan has an approved consent grant from Aarav to view total CTC (breakdown masked)
  await prisma.consentGrant.create({
    data: {
      candidateId: aarav.id,
      offerId: offer1.id,
      requestingHrId: karan.id,
      requestingOrgId: microsoft.id,
      status: 'APPROVED',
      scopeJson: JSON.stringify({
        show_existence: true,
        show_company: true,
        show_total_ctc: true,
        show_breakdown: false, // ABAC will hide fixed and variable
        show_document: false,  // ABAC will hide PDF link
      }),
      purposeNote: 'Background verification and cross-offer compensation benchmark alignment.',
      grantedAt: new Date(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  console.log('[Seed] Seeding Fraud Reports & Blacklist...');
  const fraudReport = await prisma.fraudReport.create({
    data: {
      reporterId: priya.id,
      targetType: 'COMPANY',
      targetId: acmeFake.id,
      category: 'FAKE_OFFER',
      description: 'Acme Scam forged Razorpay employment contract templates and charged candidates upfront security deposits.',
      evidenceKeys: JSON.stringify(['evidence_forged_letter.pdf', 'recruiter_whatsapp_chat.png']),
      status: 'CONFIRMED',
      assignedAdminId: admin.id,
      decisionReason: 'Confirmed counterfeit signature and fraudulent fee solicitation violating code of conduct.',
      decidedAt: new Date(),
    },
  });

  await prisma.blacklistEntry.create({
    data: {
      entityType: 'COMPANY',
      entityId: acmeFake.id,
      fraudReportId: fraudReport.id,
      activeStatus: 'ACTIVE',
      reasonSummary: 'Confirmed counterfeit offer issuance and candidate extortion.',
    },
  });

  console.log('[Seed] Seeding Initial Cryptographic Audit Hash Chain...');
  let prevHash = GENESIS_HASH;
  const actions = [
    { action: 'GENESIS_PLATFORM_INITIALIZATION', resourceType: 'System', resourceId: '0' },
    { action: 'ORGANIZATION_VERIFIED', resourceType: 'Organization', resourceId: razorpay.id },
    { action: 'ORGANIZATION_VERIFIED', resourceType: 'Organization', resourceId: microsoft.id },
    { action: 'OFFER_ISSUED_BY_HR', resourceType: 'Offer', resourceId: offer1.id },
    { action: 'FRAUD_REPORT_CONFIRMED', resourceType: 'FraudReport', resourceId: fraudReport.id },
  ];

  for (const act of actions) {
    const curHash = computeNextLogHash(prevHash, {
      ...act,
      timestamp: new Date().toISOString(),
    });

    await prisma.auditLog.create({
      data: {
        actorRole: 'SYSTEM_SEED',
        action: act.action,
        resourceType: act.resourceType,
        resourceId: act.resourceId,
        previousLogHash: prevHash,
        currentLogHash: curHash,
      },
    });

    prevHash = curHash;
  }

  console.log('[Seed] Database successfully seeded with 100% relational integrity!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
