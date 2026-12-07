import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useActivationStatus } from '@/hooks/useActivationStatus';
import {
  getUserVerificationRecord,
  subscribeToUserVerification,
} from '@/services/businessVerificationEngine';
import { VerificationSubmissionRecord } from '@/types/verification';
import {
  canAccessBusinessInsideFeature,
  isBusinessVerified,
} from '@/lib/businessAccess';

export interface VerifiedBusinessAccessState {
  loading: boolean;
  isActivated: boolean;
  requiresActivation: boolean;
  isVerifiedBusiness: boolean;
  canAccessBusinessInside: boolean;
  refresh: () => Promise<void>;
}

export function useVerifiedBusinessAccess(): VerifiedBusinessAccessState {
  const {
    loading: activationLoading,
    userId,
    isActivated,
    requiresActivation,
    feeEnabled,
    refresh: refreshActivation,
  } = useActivationStatus();

  const [verificationLoading, setVerificationLoading] = useState(true);
  const [profileVerif, setProfileVerif] = useState<{
    is_verified?: boolean | null;
    verification_status?: string | null;
  } | null>(null);
  const [bizVerif, setBizVerif] = useState<{
    is_verified?: boolean | null;
    verification_status?: string | null;
  } | null>(null);
  const [verificationRecord, setVerificationRecord] =
    useState<VerificationSubmissionRecord | null>(null);

  const loadVerification = useCallback(async (uid: string | null) => {
    if (!uid) {
      setProfileVerif(null);
      setBizVerif(null);
      setVerificationRecord(null);
      setVerificationLoading(false);
      return;
    }

    setVerificationLoading(true);
    try {
      const [profRes, bpRes, verifRec] = await Promise.all([
        supabase
          .from('profiles')
          .select('is_verified, verification_status')
          .eq('user_id', uid)
          .maybeSingle(),
        (supabase.from('business_profiles') as any)
          .select('is_verified, verification_status')
          .eq('user_id', uid)
          .maybeSingle(),
        getUserVerificationRecord(uid),
      ]);

      setProfileVerif((profRes.data as any) || null);
      setBizVerif((bpRes.data as any) || null);
      setVerificationRecord(verifRec || null);
    } catch (err) {
      console.warn('Verified business access check note:', err);
    } finally {
      setVerificationLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activationLoading) return;
    let active = true;
    let unsubVerif: (() => void) | undefined;

    void loadVerification(userId);

    if (userId) {
      unsubVerif = subscribeToUserVerification(userId, (rec) => {
        if (active) setVerificationRecord(rec);
      });
    }

    const handleBroadcast = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (!userId || (detail?.userId && detail.userId !== userId)) return;
      if (detail?.record !== undefined) {
        setVerificationRecord(detail.record || null);
      }
      void loadVerification(userId);
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('ggd_verification_updated', handleBroadcast);
    }

    return () => {
      active = false;
      if (unsubVerif) unsubVerif();
      if (typeof window !== 'undefined') {
        window.removeEventListener('ggd_verification_updated', handleBroadcast);
      }
    };
  }, [activationLoading, userId, loadVerification]);

  const refresh = useCallback(async () => {
    await refreshActivation();
    await loadVerification(userId);
  }, [refreshActivation, loadVerification, userId]);

  const loading = activationLoading || verificationLoading;

  const isVerifiedBusiness = isBusinessVerified({
    profileIsVerified: profileVerif?.is_verified,
    profileVerificationStatus: profileVerif?.verification_status,
    businessProfileIsVerified: bizVerif?.is_verified,
    businessProfileVerificationStatus: bizVerif?.verification_status,
    verificationBadgeGranted: verificationRecord?.verified_badge_granted,
    verificationStatus: verificationRecord?.status,
  });

  const canAccessBusinessInside =
    !loading &&
    canAccessBusinessInsideFeature({
      isActivated,
      requiresActivation,
      feeEnabled,
      profileIsVerified: profileVerif?.is_verified,
      profileVerificationStatus: profileVerif?.verification_status,
      businessProfileIsVerified: bizVerif?.is_verified,
      businessProfileVerificationStatus: bizVerif?.verification_status,
      verificationBadgeGranted: verificationRecord?.verified_badge_granted,
      verificationStatus: verificationRecord?.status,
    });

  return {
    loading,
    isActivated,
    requiresActivation,
    isVerifiedBusiness,
    canAccessBusinessInside,
    refresh,
  };
}
