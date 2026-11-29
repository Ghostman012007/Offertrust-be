export type UserRole = 
  | 'CANDIDATE' 
  | 'HR' 
  | 'COMPANY_ADMIN' 
  | 'PLACEMENT_COORDINATOR' 
  | 'SUPER_ADMIN';

export type VerificationStatus = 
  | 'PENDING_VERIFICATION' 
  | 'VERIFIED' 
  | 'REJECTED' 
  | 'EXPIRED';

export type CandidateOfferStatus = 
  | 'OFFERED' 
  | 'ACCEPTED' 
  | 'DECLINED' 
  | 'WITHDRAWN' 
  | 'JOINED';

export type ConsentStatus = 
  | 'PENDING' 
  | 'APPROVED' 
  | 'DENIED' 
  | 'REVOKED' 
  | 'EXPIRED';

export interface ConsentScope {
  show_existence: boolean;
  show_company: boolean;
  show_total_ctc: boolean;
  show_breakdown: boolean;
  show_document: boolean;
}

export type FraudCategory = 
  | 'FAKE_OFFER' 
  | 'SALARY_TAMPERING' 
  | 'IMPERSONATION' 
  | 'GHOSTING_RETRACT';

export type FraudStatus = 
  | 'OPEN' 
  | 'UNDER_INVESTIGATION' 
  | 'CONFIRMED' 
  | 'DISMISSED';

export interface AuthUserPayload {
  userId: string;
  email: string;
  role: UserRole;
  organizationId?: string | null;
  institutionId?: string | null;
}
