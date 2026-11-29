"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TransparencyController = void 0;
class TransparencyController {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    getBenchmarks = async (req, res) => {
        try {
            const { role, companyId, location } = req.query;
            const whereClause = {
                verificationStatus: 'VERIFIED',
            };
            if (role) {
                whereClause.roleTitle = { contains: String(role) };
            }
            if (companyId) {
                whereClause.organizationId = String(companyId);
            }
            if (location) {
                whereClause.location = { contains: String(location) };
            }
            const verifiedOffers = await this.prisma.offer.findMany({
                where: whereClause,
                select: {
                    id: true,
                    roleTitle: true,
                    ctcTotalInr: true,
                    fixedPayInr: true,
                    variablePayInr: true,
                    organization: { select: { id: true, legalName: true } },
                    location: true,
                },
            });
            // Strict k-anonymity privacy check: k >= 5
            const K_THRESHOLD = 5;
            if (verifiedOffers.length < K_THRESHOLD) {
                res.json({
                    success: true,
                    kAnonymityMet: false,
                    sampleCount: verifiedOffers.length,
                    message: `Privacy Protection Active: Minimum ${K_THRESHOLD} verified offer records required in this aggregation bucket to prevent individual salary re-identification. Currently ${verifiedOffers.length} recorded.`,
                    benchmarks: null,
                });
                return;
            }
            // Calculate statistical metrics
            const ctcValues = verifiedOffers.map(o => o.ctcTotalInr).sort((a, b) => a - b);
            const fixedValues = verifiedOffers.map(o => o.fixedPayInr).sort((a, b) => a - b);
            const variableValues = verifiedOffers.map(o => o.variablePayInr).sort((a, b) => a - b);
            const median = (arr) => {
                const mid = Math.floor(arr.length / 2);
                return arr.length % 2 !== 0 ? arr[mid] : (arr[mid - 1] + arr[mid]) / 2;
            };
            const percentile = (arr, p) => {
                const index = Math.floor(arr.length * p);
                return arr[Math.min(index, arr.length - 1)];
            };
            const medianCtc = median(ctcValues);
            const p25Ctc = percentile(ctcValues, 0.25);
            const p75Ctc = percentile(ctcValues, 0.75);
            const medianFixed = median(fixedValues);
            const medianVariable = median(variableValues);
            // Group by company for comparison chart
            const companyBuckets = {};
            for (const off of verifiedOffers) {
                const orgId = off.organization.id;
                if (!companyBuckets[orgId]) {
                    companyBuckets[orgId] = { legalName: off.organization.legalName, ctcs: [] };
                }
                companyBuckets[orgId].ctcs.push(off.ctcTotalInr);
            }
            const companyAverages = Object.values(companyBuckets).map(b => ({
                company: b.legalName,
                averageCtc: Math.round(b.ctcs.reduce((acc, c) => acc + c, 0) / b.ctcs.length),
                count: b.ctcs.length,
            }));
            res.json({
                success: true,
                kAnonymityMet: true,
                sampleCount: verifiedOffers.length,
                benchmarks: {
                    medianCtcLpa: Number((medianCtc / 100000).toFixed(2)),
                    p25CtcLpa: Number((p25Ctc / 100000).toFixed(2)),
                    p75CtcLpa: Number((p75Ctc / 100000).toFixed(2)),
                    medianFixedLpa: Number((medianFixed / 100000).toFixed(2)),
                    medianVariableLpa: Number((medianVariable / 100000).toFixed(2)),
                    fixedToVariableRatio: Number((medianFixed / (medianVariable || 1)).toFixed(2)),
                    companyBreakdown: companyAverages,
                },
            });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    compareOffers = async (req, res) => {
        try {
            const user = req.user;
            const { offerIds } = req.body;
            if (!Array.isArray(offerIds) || offerIds.length < 2 || offerIds.length > 4) {
                res.status(400).json({ success: false, error: 'Provide 2 to 4 offer IDs to compare' });
                return;
            }
            // Candidates can only compare their own offers
            const offers = await this.prisma.offer.findMany({
                where: {
                    id: { in: offerIds },
                    candidateId: user.userId,
                },
                include: {
                    organization: { select: { id: true, legalName: true, verificationStatus: true } },
                },
            });
            if (offers.length !== offerIds.length) {
                res.status(403).json({ success: false, error: 'One or more requested offers are unauthorized or not found' });
                return;
            }
            // Compute comparative insights & take-home estimates (simplified Indian Tax New Regime)
            const comparison = offers.map(o => {
                const fixed = o.fixedPayInr;
                const total = o.ctcTotalInr;
                const fixedPercentage = Math.round((fixed / total) * 100);
                const variablePercentage = 100 - fixedPercentage;
                // Approximate annual tax under New Regime standard deduction + slabs
                let taxableIncome = Math.max(0, fixed - 75000); // 75k standard deduction
                let tax = 0;
                if (taxableIncome > 1500000)
                    tax += (taxableIncome - 1500000) * 0.30 + 150000;
                else if (taxableIncome > 1200000)
                    tax += (taxableIncome - 1200000) * 0.20 + 90000;
                else if (taxableIncome > 1000000)
                    tax += (taxableIncome - 1000000) * 0.15 + 60000;
                else if (taxableIncome > 700000)
                    tax += (taxableIncome - 700000) * 0.10 + 30000;
                else if (taxableIncome > 300000)
                    tax += (taxableIncome - 300000) * 0.05;
                const annualTakeHome = Math.max(0, fixed - tax);
                const monthlyInHandEstimate = Math.round(annualTakeHome / 12);
                return {
                    offerId: o.id,
                    uniqueOfferCode: o.uniqueOfferCode,
                    company: o.organization.legalName,
                    roleTitle: o.roleTitle,
                    location: o.location,
                    ctcTotalLpa: Number((total / 100000).toFixed(2)),
                    fixedPayLpa: Number((fixed / 100000).toFixed(2)),
                    variablePayLpa: Number((o.variablePayInr / 100000).toFixed(2)),
                    bonusLpa: Number(((o.joiningBonusInr || 0) / 100000).toFixed(2)),
                    fixedPercentage,
                    variablePercentage,
                    riskLevel: variablePercentage > 30 ? 'High Variable Risk' : 'Healthy Fixed Ratio',
                    estimatedMonthlyInHandInr: monthlyInHandEstimate,
                    verificationStatus: o.verificationStatus,
                    candidateStatus: o.candidateStatus,
                };
            });
            res.json({ success: true, comparison });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
    getCampusAnalytics = async (req, res) => {
        try {
            const user = req.user;
            // Total offers in platform
            const totalOffers = await this.prisma.offer.count();
            const verifiedOffers = await this.prisma.offer.count({ where: { verificationStatus: 'VERIFIED' } });
            const acceptedOffers = await this.prisma.offer.count({ where: { candidateStatus: 'ACCEPTED' } });
            const joinedOffers = await this.prisma.offer.count({ where: { candidateStatus: 'JOINED' } });
            // Company reliability rating
            const orgs = await this.prisma.organization.findMany({
                where: { verificationStatus: 'VERIFIED' },
                include: {
                    offers: { select: { verificationStatus: true, candidateStatus: true } },
                },
            });
            const recruiterReliability = orgs.map(org => {
                const total = org.offers.length;
                const verified = org.offers.filter(o => o.verificationStatus === 'VERIFIED').length;
                const rate = total > 0 ? Math.round((verified / total) * 100) : 100;
                return {
                    organizationId: org.id,
                    legalName: org.legalName,
                    totalOffersIssued: total,
                    verifiedOfferRate: `${rate}%`,
                    reliabilityScore: org.isBlacklisted ? 0 : rate >= 90 ? 'Tier 1 Trust' : 'Normal',
                };
            });
            res.json({
                success: true,
                analytics: {
                    totalOffers,
                    verifiedOffers,
                    acceptedOffers,
                    joinedOffers,
                    platformVerificationRate: `${Math.round((verifiedOffers / (totalOffers || 1)) * 100)}%`,
                    recruiterReliability,
                },
            });
        }
        catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    };
}
exports.TransparencyController = TransparencyController;
