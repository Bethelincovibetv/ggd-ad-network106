export interface BusinessVerificationInput {
  profileIsVerified?: boolean | null;
  profileVerificationStatus?: string | null;
  businessProfileIsVerified?: boolean | null;
  businessProfileVerificationStatus?: string | null;
  verificationBadgeGranted?: boolean | null;
  verificationStatus?: string | null;
}

export interface VerifiedBusinessEligibilityInput extends BusinessVerificationInput {
  isActivated: boolean;
  requiresActivation: boolean;
  feeEnabled?: boolean;
}

export function isBusinessVerified(input: BusinessVerificationInput): boolean {
  return Boolean(
    input.verificationBadgeGranted === true ||
      input.verificationStatus === 'VERIFIED' ||
      input.businessProfileIsVerified === true ||
      input.businessProfileVerificationStatus === 'VERIFIED' ||
      input.profileIsVerified === true ||
      input.profileVerificationStatus === 'VERIFIED'
  );
}

/**
 * Access to "The Business Inside Your Business" is strictly restricted to users who:
 * 1) Have an activated account (activation fee completed when enabled), AND
 * 2) Are verified as a business.
 */
export function canAccessBusinessInsideFeature(
  input: VerifiedBusinessEligibilityInput
): boolean {
  const accountActivated =
    !input.requiresActivation && (input.isActivated || input.feeEnabled === false);
  return accountActivated && isBusinessVerified(input);
}
