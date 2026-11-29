"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createAbacFilter = void 0;
const createAbacFilter = (prisma) => {
    return async (req, res, next) => {
        const user = req.user;
        const offerId = req.params.id || req.params.offerId;
        if (!user || !offerId) {
            res.status(401).json({ success: false, error: 'Authentication and offerId required' });
            return;
        }
        const offer = await prisma.offer.findUnique({
            where: { id: offerId },
            include: {
                organization: true,
                candidate: {
                    select: { id: true, fullName: true, email: true },
                },
            },
        });
        if (!offer) {
            res.status(404).json({ success: false, error: 'Offer not found' });
            return;
        }
        // Candidate owns the offer -> full access
        if (user.role === 'CANDIDATE' && offer.candidateId === user.userId) {
            req.filteredOffer = offer;
            next();
            return;
        }
        // Super Admin -> full audit access
        if (user.role === 'SUPER_ADMIN') {
            req.filteredOffer = offer;
            next();
            return;
        }
        // HR who issued the offer -> full access to their own issued offer
        if (offer.issuedByHrId === user.userId) {
            req.filteredOffer = offer;
            next();
            return;
        }
        // For any other HR / Recruiter: check active consent grant
        if (user.role === 'HR' || user.role === 'COMPANY_ADMIN') {
            if (!user.organizationId) {
                res.status(403).json({ success: false, error: 'HR must be affiliated with a verified organization' });
                return;
            }
            const activeConsent = await prisma.consentGrant.findFirst({
                where: {
                    candidateId: offer.candidateId,
                    offerId: offer.id,
                    requestingOrgId: user.organizationId,
                    status: 'APPROVED',
                    revokedAt: null,
                    OR: [
                        { expiresAt: null },
                        { expiresAt: { gt: new Date() } },
                    ],
                },
            });
            if (!activeConsent) {
                res.status(403).json({
                    success: false,
                    error: 'Access denied: Active candidate consent required to view offer details',
                    requiresConsent: true,
                    candidateId: offer.candidateId,
                    offerId: offer.id,
                });
                return;
            }
            // Parse granular scope
            let scope = {
                show_existence: true,
                show_company: false,
                show_total_ctc: false,
                show_breakdown: false,
                show_document: false,
            };
            try {
                scope = JSON.parse(activeConsent.scopeJson);
            }
            catch (e) {
                // fallback to conservative default
            }
            // Apply ABAC field masking
            const maskedOffer = {
                id: offer.id,
                uniqueOfferCode: offer.uniqueOfferCode,
                verificationStatus: offer.verificationStatus,
                candidateStatus: offer.candidateStatus,
                location: offer.location,
                roleTitle: offer.roleTitle,
                consentGranted: true,
                consentExpiresAt: activeConsent.expiresAt,
            };
            if (scope.show_company) {
                maskedOffer.organization = {
                    id: offer.organization.id,
                    legalName: offer.organization.legalName,
                    verificationStatus: offer.organization.verificationStatus,
                };
            }
            else {
                maskedOffer.organization = {
                    legalName: 'Confidential Employer (Protected)',
                };
            }
            if (scope.show_total_ctc) {
                maskedOffer.ctcTotalInr = offer.ctcTotalInr;
            }
            else {
                maskedOffer.ctcTotalInr = null;
                maskedOffer.ctcNote = 'Hidden by Candidate Consent Policy';
            }
            if (scope.show_breakdown) {
                maskedOffer.fixedPayInr = offer.fixedPayInr;
                maskedOffer.variablePayInr = offer.variablePayInr;
                maskedOffer.joiningBonusInr = offer.joiningBonusInr;
                maskedOffer.esopsInr = offer.esopsInr;
            }
            else {
                maskedOffer.fixedPayInr = null;
                maskedOffer.variablePayInr = null;
                maskedOffer.joiningBonusInr = null;
                maskedOffer.esopsInr = null;
            }
            if (scope.show_document) {
                maskedOffer.documentKey = offer.documentKey;
                maskedOffer.documentSha256 = offer.documentSha256;
            }
            else {
                maskedOffer.documentKey = null;
                maskedOffer.documentSha256 = null;
            }
            req.filteredOffer = maskedOffer;
            next();
            return;
        }
        res.status(403).json({ success: false, error: 'Forbidden: Insufficient privileges' });
    };
};
exports.createAbacFilter = createAbacFilter;
