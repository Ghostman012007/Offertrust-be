"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GENESIS_HASH = void 0;
exports.computeSha256 = computeSha256;
exports.computeNextLogHash = computeNextLogHash;
exports.generateOfferCode = generateOfferCode;
exports.computeSimHash = computeSimHash;
exports.calculateSimilarity = calculateSimilarity;
const crypto_1 = __importDefault(require("crypto"));
exports.GENESIS_HASH = '0'.repeat(64);
function computeSha256(data) {
    return crypto_1.default.createHash('sha256').update(data).digest('hex');
}
function computeNextLogHash(previousHash, payload) {
    const serialized = JSON.stringify(payload, Object.keys(payload).sort());
    return computeSha256(`${previousHash}:${serialized}`);
}
function generateOfferCode(year = new Date().getFullYear()) {
    const randomSuffix = Math.floor(100000 + Math.random() * 900000);
    return `OT-${year}-${randomSuffix}`;
}
function computeSimHash(text) {
    const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
    const v = new Array(64).fill(0);
    for (const word of words) {
        const hash = crypto_1.default.createHash('sha256').update(word).digest();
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
function calculateSimilarity(simHash1, simHash2) {
    if (simHash1.length !== simHash2.length || simHash1.length === 0)
        return 0;
    let matches = 0;
    for (let i = 0; i < simHash1.length; i++) {
        if (simHash1[i] === simHash2[i])
            matches++;
    }
    return matches / simHash1.length;
}
