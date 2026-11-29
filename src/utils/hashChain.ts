import crypto from 'crypto';

export const GENESIS_HASH = '0'.repeat(64);

export function computeSha256(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function computeNextLogHash(previousHash: string, payload: Record<string, any>): string {
  const serialized = JSON.stringify(payload, Object.keys(payload).sort());
  return computeSha256(`${previousHash}:${serialized}`);
}

export function generateOfferCode(year = new Date().getFullYear()): string {
  const randomSuffix = Math.floor(100000 + Math.random() * 900000);
  return `OT-${year}-${randomSuffix}`;
}

export function computeSimHash(text: string): string {
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
  const v = new Array(64).fill(0);

  for (const word of words) {
    const hash = crypto.createHash('sha256').update(word).digest();
    for (let i = 0; i < 64; i++) {
      const byteIndex = Math.floor(i / 8);
      const bitIndex = i % 8;
      const bit = (hash[byteIndex] >> bitIndex) & 1;
      v[i] += bit === 1 ? 1 : -1;
    }
  }

  let fingerprint = '';
  for (let i = 0; i < 64; i++) {
    fingerprint += v[i] > 0 ? '1' : '0';
  }
  return fingerprint;
}

export function calculateSimilarity(simHash1: string, simHash2: string): number {
  if (simHash1.length !== simHash2.length || simHash1.length === 0) return 0;
  let matches = 0;
  for (let i = 0; i < simHash1.length; i++) {
    if (simHash1[i] === simHash2[i]) matches++;
  }
  return matches / simHash1.length;
}
