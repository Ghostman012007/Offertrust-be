import { PrismaClient } from '@prisma/client';
import { computeSha256, computeSimHash, calculateSimilarity } from '../utils/hashChain';

export interface VerificationResult {
  sha256: string;
  simHash: string;
  isDuplicate: boolean;
  duplicateOfferCode?: string;
  aiFraudScore: number;
  flags: string[];
  recommendedStatus: 'VERIFIED' | 'PENDING_VERIFICATION' | 'REJECTED';
}

export class VerificationEngine {
  constructor(private prisma: PrismaClient) {}

  async analyzeOfferDocument(params: {
    buffer: Buffer;
    fileName: string;
    claimedCandidateId: string;
    claimedOrgId: string;
    claimedRole: string;
    hrEmail?: string;
    ctcTotal: number;
    fixedPay: number;
    variablePay: number;
    joiningBonus?: number;
    esops?: number;
    extractedText?: string;
  }): Promise<VerificationResult> {
    const flags: string[] = [];
    let fraudScore = 0;

    // Stage 1: Cryptographic & Structural Check
    const sha256 = computeSha256(params.buffer);
    const contentString = params.buffer.toString('utf-8', 0, Math.min(params.buffer.length, 10000));

    // Check for PDF signature / editing signatures in metadata
    const suspiciousTools = ['canva', 'photoshop', 'gimp', 'ilovepdf', 'pdfescape', 'sejda'];
    const lowerContent = contentString.toLowerCase();
    for (const tool of suspiciousTools) {
      if (lowerContent.includes(tool)) {
        flags.push(`SUSPICIOUS_METADATA_EDITOR: Document created or altered with ${tool}`);
        fraudScore += 25;
        break;
      }
    }

    // Stage 2: Duplicate & Fingerprint Check
    const existingExact = await this.prisma.offer.findFirst({
      where: {
        documentSha256: sha256,
        candidateId: { not: params.claimedCandidateId },
      },
      select: { uniqueOfferCode: true, candidateId: true },
    });

    let isDuplicate = false;
    let duplicateOfferCode: string | undefined;

    if (existingExact) {
      isDuplicate = true;
      duplicateOfferCode = existingExact.uniqueOfferCode;
      flags.push(`EXACT_DUPLICATE_FILE: Identical PDF previously uploaded under code ${existingExact.uniqueOfferCode}`);
      fraudScore += 80;
    }

    // Fuzzy text fingerprinting
    const textToFingerprint = params.extractedText || `${params.claimedRole} ${params.ctcTotal} ${params.claimedOrgId}`;
    const simHash = computeSimHash(textToFingerprint);

    const allOffersWithHash = await this.prisma.offer.findMany({
      where: {
        textFingerprint: { not: null },
        candidateId: { not: params.claimedCandidateId },
      },
      select: { uniqueOfferCode: true, textFingerprint: true },
      take: 50,
    });

    for (const other of allOffersWithHash) {
      if (other.textFingerprint) {
        const similarity = calculateSimilarity(simHash, other.textFingerprint);
        if (similarity > 0.88) {
          flags.push(`HIGH_SIMILARITY_DUPLICATE: Text fingerprint is ${(similarity * 100).toFixed(1)}% similar to ${other.uniqueOfferCode}`);
          fraudScore += 45;
          break;
        }
      }
    }

    // Stage 3: AI OCR & Anomaly Detection Rules
    // Rule 1: Email domain check against verified org domains
    const org = await this.prisma.organization.findUnique({
      where: { id: params.claimedOrgId },
    });

    if (org && params.hrEmail) {
      const emailDomain = params.hrEmail.split('@')[1]?.toLowerCase();
      const verifiedDomains = org.verifiedDomains.split(',').map(d => d.trim().toLowerCase());

      const publicDomains = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'protonmail.com'];
      if (publicDomains.includes(emailDomain)) {
        flags.push(`UNVERIFIED_EMAIL_DOMAIN: Recruiter email uses generic public domain (${emailDomain}) instead of official company domain`);
        fraudScore += 35;
      } else if (!verifiedDomains.includes(emailDomain)) {
        flags.push(`UNMATCHED_CORPORATE_DOMAIN: Recruiter domain (@${emailDomain}) is not registered to ${org.legalName}`);
        fraudScore += 20;
      }
    }

    // Rule 2: CTC Arithmetic balance check
    const sumComponents = (params.fixedPay || 0) + 
                          (params.variablePay || 0) + 
                          (params.joiningBonus || 0) + 
                          (params.esops || 0);

    const diff = Math.abs(sumComponents - params.ctcTotal);
    if (diff > 100) { // allow small rounding of Rs 100
      flags.push(`CTC_ARITHMETIC_MISMATCH: Fixed (₹${params.fixedPay}) + Variable (₹${params.variablePay}) + Bonus/ESOP does not sum to Total CTC (₹${params.ctcTotal})`);
      fraudScore += 40;
    }

    // Rule 3: Benchmark Outlier Detection
    if (params.ctcTotal > 15000000) { // > 1.5 Crore entry/mid level
      flags.push(`STATISTICAL_SALARY_OUTLIER: Claimed CTC (₹${(params.ctcTotal / 100000).toFixed(1)} LPA) deviates extremely from campus benchmark standards`);
      fraudScore += 30;
    }

    // Cap score at 100
    const finalFraudScore = Math.min(100, fraudScore);

    // Determine status recommendation
    let recommendedStatus: 'VERIFIED' | 'PENDING_VERIFICATION' | 'REJECTED' = 'PENDING_VERIFICATION';
    if (finalFraudScore >= 70) {
      recommendedStatus = 'REJECTED';
    } else if (finalFraudScore === 0) {
      recommendedStatus = 'PENDING_VERIFICATION'; // Always requires Stage 4 Human-in-the-loop HR approval
    }

    return {
      sha256,
      simHash,
      isDuplicate,
      duplicateOfferCode,
      aiFraudScore: finalFraudScore,
      flags,
      recommendedStatus,
    };
  }
}
