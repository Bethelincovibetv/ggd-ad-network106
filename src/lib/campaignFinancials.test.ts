import { describe, it, expect } from 'vitest';
import {
  calculateRevenueSplit,
  computeAllocationMetrics,
  summarizeCampaignFinancials,
  type CampaignAllocationRecord,
  type CampaignRewardLedgerRecord,
} from './campaignFinancials';

describe('campaignFinancials', () => {
  it('computes default 80/20 campaign funding revenue split accurately', () => {
    const split = calculateRevenueSplit(100000, 80, 20);
    expect(split).toEqual({
      valid: true,
      grossAmountNaira: 100000,
      userPoolAmountNaira: 80000,
      adminRevenueAmountNaira: 20000,
      userPoolPct: 80,
      adminRevenuePct: 20,
    });
  });

  it('rounds odd amounts cleanly without losing kobo parity', () => {
    const split = calculateRevenueSplit(1234.57, 80, 20);
    expect(split.valid).toBe(true);
    expect(split.userPoolAmountNaira).toBe(987.66);
    expect(split.adminRevenueAmountNaira).toBe(246.91);
    expect(
      Math.round((split.userPoolAmountNaira + split.adminRevenueAmountNaira) * 100) / 100
    ).toBe(1234.57);
  });

  it('rejects splits that do not total 100% or non-positive amounts', () => {
    const badPct = calculateRevenueSplit(50000, 75, 20);
    expect(badPct.valid).toBe(false);
    expect(badPct.error).toContain('100%');

    const badRange = calculateRevenueSplit(50000, -10, 110);
    expect(badRange.valid).toBe(false);

    const badAmount = calculateRevenueSplit(0, 80, 20);
    expect(badAmount.valid).toBe(false);
  });

  it('computes per-allocation approved/pending/rejected/reversed totals and remaining pool at 0.48 rate', () => {
    const allocation: CampaignAllocationRecord = {
      id: 'alloc-1',
      funding_source: 'paystack',
      campaign_reference: 'Q4-LAUNCH',
      external_reference: 'PSK_12345',
      funded_by: 'Brand Sponsor',
      gross_amount_naira: 10000,
      user_pool_amount_naira: 8000,
      admin_revenue_amount_naira: 2000,
      user_pool_percentage: 80,
      admin_revenue_percentage: 20,
      created_at: '2026-12-01T10:00:00Z',
    };

    const ledger: CampaignRewardLedgerRecord[] = [
      {
        id: 'led-1',
        allocation_id: 'alloc-1',
        task_id: 'task-1',
        user_id: 'u1',
        credits: 5000,
        naira_per_credit: 0.48,
        naira_value: 2400,
        status: 'approved',
        idempotency_key: 'k1',
        created_at: '2026-12-02T10:00:00Z',
      },
      {
        id: 'led-2',
        allocation_id: 'alloc-1',
        task_id: 'task-1',
        user_id: 'u2',
        credits: 1000,
        naira_per_credit: 0.48,
        naira_value: 0, // falls back to credits * naira_per_credit = 480
        status: 'pending',
        idempotency_key: 'k2',
        created_at: '2026-12-02T11:00:00Z',
      },
      {
        id: 'led-3',
        allocation_id: 'alloc-1',
        task_id: 'task-1',
        user_id: 'u3',
        credits: 500,
        naira_per_credit: 0.48,
        naira_value: 240,
        status: 'rejected',
        idempotency_key: 'k3',
        created_at: '2026-12-02T12:00:00Z',
      },
      {
        id: 'led-4',
        allocation_id: 'alloc-1',
        task_id: 'task-1',
        user_id: 'u4',
        credits: 250,
        naira_per_credit: 0.48,
        naira_value: 120,
        status: 'reversed',
        idempotency_key: 'k4',
        created_at: '2026-12-02T13:00:00Z',
      },
      {
        id: 'led-other',
        allocation_id: 'alloc-other',
        task_id: 'task-2',
        user_id: 'u5',
        credits: 1000,
        naira_per_credit: 0.48,
        naira_value: 480,
        status: 'approved',
        idempotency_key: 'k5',
        created_at: '2026-12-02T14:00:00Z',
      },
    ];

    const metrics = computeAllocationMetrics(allocation, ledger);
    expect(metrics.approvedRewardsNaira).toBe(2400);
    expect(metrics.pendingRewardsNaira).toBe(480);
    expect(metrics.rejectedRewardsNaira).toBe(240);
    expect(metrics.reversedRewardsNaira).toBe(120);
    expect(metrics.remainingPoolNaira).toBe(5600);
    expect(metrics.utilizationPct).toBe(30);
    expect(metrics.approvedCount).toBe(1);
    expect(metrics.pendingCount).toBe(1);
  });

  it('summarizes multiple campaign allocations and ledger rows', () => {
    const allocations: CampaignAllocationRecord[] = [
      {
        id: 'a1',
        funding_source: 'paystack',
        campaign_reference: 'C1',
        external_reference: 'REF1',
        funded_by: 'Sponsor 1',
        gross_amount_naira: 10000,
        user_pool_amount_naira: 8000,
        admin_revenue_amount_naira: 2000,
        user_pool_percentage: 80,
        admin_revenue_percentage: 20,
        created_at: '2026-12-01T10:00:00Z',
      },
      {
        id: 'a2',
        funding_source: 'manual',
        campaign_reference: 'C2',
        external_reference: 'REF2',
        funded_by: 'Sponsor 2',
        gross_amount_naira: 5000,
        user_pool_amount_naira: 4000,
        admin_revenue_amount_naira: 1000,
        user_pool_percentage: 80,
        admin_revenue_percentage: 20,
        created_at: '2026-12-02T10:00:00Z',
      },
    ];

    const ledger: CampaignRewardLedgerRecord[] = [
      {
        id: 'l1',
        allocation_id: 'a1',
        task_id: 't1',
        user_id: 'u1',
        credits: 1250,
        naira_per_credit: 0.48,
        naira_value: 600,
        status: 'approved',
        idempotency_key: 'ik1',
        created_at: '2026-12-02T10:00:00Z',
      },
    ];

    const summary = summarizeCampaignFinancials(allocations, ledger);
    expect(summary).toEqual({
      allocationCount: 2,
      totalGrossFundingNaira: 15000,
      totalUserPoolNaira: 12000,
      totalAdminRevenueNaira: 3000,
      totalApprovedRewardsNaira: 600,
      totalPendingRewardsNaira: 0,
      totalRejectedRewardsNaira: 0,
      totalReversedRewardsNaira: 0,
      totalRemainingPoolNaira: 11400,
      approvedCount: 1,
      pendingCount: 0,
      rejectedCount: 0,
      reversedCount: 0,
    });
  });
});
