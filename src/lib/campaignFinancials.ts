export interface CampaignAllocationRecord {
  id: string;
  funding_source: string;
  campaign_reference: string;
  external_reference: string;
  funded_by: string;
  gross_amount_naira: number;
  user_pool_amount_naira: number;
  admin_revenue_amount_naira: number;
  user_pool_percentage: number;
  admin_revenue_percentage: number;
  created_by?: string | null;
  created_at: string;
}

export interface CampaignRewardLedgerRecord {
  id: string;
  allocation_id: string;
  task_id: string;
  proof_submission_id?: string | null;
  user_id: string;
  credits: number;
  naira_per_credit: number;
  naira_value: number;
  status: 'pending' | 'approved' | 'rejected' | 'reversed' | string;
  idempotency_key: string;
  created_at: string;
  approved_at?: string | null;
  reversed_at?: string | null;
  reversed_by?: string | null;
  reversal_reason?: string | null;
}

export interface RevenueSplitPreview {
  valid: boolean;
  error?: string;
  grossAmountNaira: number;
  userPoolAmountNaira: number;
  adminRevenueAmountNaira: number;
  userPoolPct: number;
  adminRevenuePct: number;
}

export interface AllocationMetrics {
  allocationId: string;
  grossAmountNaira: number;
  userPoolAmountNaira: number;
  adminRevenueAmountNaira: number;
  approvedRewardsNaira: number;
  pendingRewardsNaira: number;
  rejectedRewardsNaira: number;
  reversedRewardsNaira: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  reversedCount: number;
  remainingPoolNaira: number;
  utilizationPct: number;
}

export interface CampaignFinancialSummary {
  allocationCount: number;
  totalGrossFundingNaira: number;
  totalUserPoolNaira: number;
  totalAdminRevenueNaira: number;
  totalApprovedRewardsNaira: number;
  totalPendingRewardsNaira: number;
  totalRejectedRewardsNaira: number;
  totalReversedRewardsNaira: number;
  totalRemainingPoolNaira: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  reversedCount: number;
}

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export function calculateRevenueSplit(
  grossAmountNaira: number,
  userPoolPct: number,
  adminRevenuePct: number
): RevenueSplitPreview {
  const gross = round2(grossAmountNaira);
  const uPct = round2(userPoolPct);
  const aPct = round2(adminRevenuePct);

  if (!Number.isFinite(uPct) || !Number.isFinite(aPct) || uPct < 0 || uPct > 100 || aPct < 0 || aPct > 100) {
    return {
      valid: false,
      error: 'Percentages must be between 0 and 100.',
      grossAmountNaira: gross,
      userPoolAmountNaira: 0,
      adminRevenueAmountNaira: 0,
      userPoolPct: uPct,
      adminRevenuePct: aPct,
    };
  }

  if (round2(uPct + aPct) !== 100) {
    return {
      valid: false,
      error: 'User reward pool percentage and Goodgift Digital revenue percentage must total 100%.',
      grossAmountNaira: gross,
      userPoolAmountNaira: 0,
      adminRevenueAmountNaira: 0,
      userPoolPct: uPct,
      adminRevenuePct: aPct,
    };
  }

  if (!Number.isFinite(gross) || gross <= 0) {
    return {
      valid: false,
      error: 'Gross funding amount must be positive.',
      grossAmountNaira: 0,
      userPoolAmountNaira: 0,
      adminRevenueAmountNaira: 0,
      userPoolPct: uPct,
      adminRevenuePct: aPct,
    };
  }

  const userPoolAmountNaira = round2((gross * uPct) / 100);
  const adminRevenueAmountNaira = round2(gross - userPoolAmountNaira);

  return {
    valid: true,
    grossAmountNaira: gross,
    userPoolAmountNaira,
    adminRevenueAmountNaira,
    userPoolPct: uPct,
    adminRevenuePct: aPct,
  };
}

export function computeAllocationMetrics(
  allocation: CampaignAllocationRecord,
  ledgerEntries: CampaignRewardLedgerRecord[]
): AllocationMetrics {
  const scoped = ledgerEntries.filter((entry) => entry.allocation_id === allocation.id);

  let approvedRewardsNaira = 0;
  let pendingRewardsNaira = 0;
  let rejectedRewardsNaira = 0;
  let reversedRewardsNaira = 0;
  let approvedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;
  let reversedCount = 0;

  for (const row of scoped) {
    const val = Number(row.naira_value) > 0
      ? Number(row.naira_value)
      : round2(Number(row.credits || 0) * Number(row.naira_per_credit || 0));

    switch (row.status) {
      case 'approved':
        approvedRewardsNaira = round2(approvedRewardsNaira + val);
        approvedCount += 1;
        break;
      case 'pending':
        pendingRewardsNaira = round2(pendingRewardsNaira + val);
        pendingCount += 1;
        break;
      case 'rejected':
        rejectedRewardsNaira = round2(rejectedRewardsNaira + val);
        rejectedCount += 1;
        break;
      case 'reversed':
        reversedRewardsNaira = round2(reversedRewardsNaira + val);
        reversedCount += 1;
        break;
    }
  }

  const userPoolAmountNaira = round2(Number(allocation.user_pool_amount_naira || 0));
  const remainingPoolNaira = round2(Math.max(0, userPoolAmountNaira - approvedRewardsNaira));
  const utilizationPct = userPoolAmountNaira > 0
    ? Math.min(100, round2((approvedRewardsNaira / userPoolAmountNaira) * 100))
    : 0;

  return {
    allocationId: allocation.id,
    grossAmountNaira: round2(Number(allocation.gross_amount_naira || 0)),
    userPoolAmountNaira,
    adminRevenueAmountNaira: round2(Number(allocation.admin_revenue_amount_naira || 0)),
    approvedRewardsNaira,
    pendingRewardsNaira,
    rejectedRewardsNaira,
    reversedRewardsNaira,
    approvedCount,
    pendingCount,
    rejectedCount,
    reversedCount,
    remainingPoolNaira,
    utilizationPct,
  };
}

export function summarizeCampaignFinancials(
  allocations: CampaignAllocationRecord[],
  ledgerEntries: CampaignRewardLedgerRecord[]
): CampaignFinancialSummary {
  const summary: CampaignFinancialSummary = {
    allocationCount: allocations.length,
    totalGrossFundingNaira: 0,
    totalUserPoolNaira: 0,
    totalAdminRevenueNaira: 0,
    totalApprovedRewardsNaira: 0,
    totalPendingRewardsNaira: 0,
    totalRejectedRewardsNaira: 0,
    totalReversedRewardsNaira: 0,
    totalRemainingPoolNaira: 0,
    approvedCount: 0,
    pendingCount: 0,
    rejectedCount: 0,
    reversedCount: 0,
  };

  for (const alloc of allocations) {
    const m = computeAllocationMetrics(alloc, ledgerEntries);
    summary.totalGrossFundingNaira = round2(summary.totalGrossFundingNaira + m.grossAmountNaira);
    summary.totalUserPoolNaira = round2(summary.totalUserPoolNaira + m.userPoolAmountNaira);
    summary.totalAdminRevenueNaira = round2(summary.totalAdminRevenueNaira + m.adminRevenueAmountNaira);
    summary.totalApprovedRewardsNaira = round2(summary.totalApprovedRewardsNaira + m.approvedRewardsNaira);
    summary.totalPendingRewardsNaira = round2(summary.totalPendingRewardsNaira + m.pendingRewardsNaira);
    summary.totalRejectedRewardsNaira = round2(summary.totalRejectedRewardsNaira + m.rejectedRewardsNaira);
    summary.totalReversedRewardsNaira = round2(summary.totalReversedRewardsNaira + m.reversedRewardsNaira);
    summary.totalRemainingPoolNaira = round2(summary.totalRemainingPoolNaira + m.remainingPoolNaira);
    summary.approvedCount += m.approvedCount;
    summary.pendingCount += m.pendingCount;
    summary.rejectedCount += m.rejectedCount;
    summary.reversedCount += m.reversedCount;
  }

  return summary;
}
