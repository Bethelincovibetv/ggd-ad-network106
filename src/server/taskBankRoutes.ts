import type { Express, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  calculateEligibleTaskCredits,
  extractScheduledFridayFromWithdrawal,
  formatScheduledFridayLabel,
  getNextLagosFridayDate,
  isPayoutProcessingDay,
  isTaskCreditWithdrawalRow,
  isTerminalWithdrawalStatus,
} from '../lib/withdrawalSchedule';

export interface ServerAuthResult {
  ok: boolean;
  userId?: string;
  email?: string;
  isAdmin?: boolean;
  token?: string;
  error?: string;
  status: number;
}

export interface TaskBankRouteDeps {
  verifyServerUserToken: (req: Request) => Promise<ServerAuthResult>;
  getServerSupabaseConfig: () => { url: string; key: string };
}

export interface ProfileBankRecord {
  user_id: string;
  bank_name: string;
  bank_code: string;
  account_number: string;
  account_name: string;
  bank_verified_at: string;
  updated_at: string;
}

export interface FallbackTaskWithdrawalRecord {
  id: string;
  user_id: string;
  amount: number;
  credits_held: number;
  exchange_rate: number;
  bank_name: string;
  bank_code?: string | null;
  account_number: string;
  account_name: string;
  status: string;
  payout_mode: string;
  withdrawal_source: 'task_credits';
  scheduled_payout_date: string;
  paystack_reference: string;
  rejection_reason?: string | null;
  admin_notes?: string | null;
  failure_reason?: string | null;
  processed_at?: string | null;
  processed_by?: string | null;
  created_at: string;
  updated_at: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'uploads');
const PROFILE_BANKS_FILE = path.join(DATA_DIR, '.task_profile_banks.json');
const TASK_WITHDRAWALS_FILE = path.join(DATA_DIR, '.task_credit_withdrawals.json');

let profileBanksCache: Record<string, ProfileBankRecord> | null = null;
let taskWithdrawalsCache: Record<string, FallbackTaskWithdrawalRecord> | null = null;

function ensureDataDir(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // Non-blocking
  }
}

function loadJsonMap<T>(filePath: string): Record<string, T> {
  ensureDataDir();
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, T>;
      }
    }
  } catch {
    // Return empty store if unreadable
  }
  return {};
}

function writeJsonMapAtomic(filePath: string, data: Record<string, any>): void {
  ensureDataDir();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function getProfileBanksStore(): Record<string, ProfileBankRecord> {
  if (!profileBanksCache) {
    profileBanksCache = loadJsonMap<ProfileBankRecord>(PROFILE_BANKS_FILE);
  }
  return profileBanksCache;
}

function saveProfileBankRecord(record: ProfileBankRecord): void {
  const store = getProfileBanksStore();
  store[record.user_id] = record;
  writeJsonMapAtomic(PROFILE_BANKS_FILE, store);
}

function getTaskWithdrawalsStore(): Record<string, FallbackTaskWithdrawalRecord> {
  if (!taskWithdrawalsCache) {
    taskWithdrawalsCache = loadJsonMap<FallbackTaskWithdrawalRecord>(TASK_WITHDRAWALS_FILE);
  }
  return taskWithdrawalsCache;
}

function saveTaskWithdrawalRecord(record: FallbackTaskWithdrawalRecord): void {
  const store = getTaskWithdrawalsStore();
  store[record.id] = record;
  writeJsonMapAtomic(TASK_WITHDRAWALS_FILE, store);
}

export function registerTaskBankRoutes(app: Express, deps: TaskBankRouteDeps): void {
  const { verifyServerUserToken, getServerSupabaseConfig } = deps;

  // ----------------------------------------------------
  // GET /api/profile/bank-details
  // ----------------------------------------------------
  app.get('/api/profile/bank-details', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId) {
      return res.status(auth.status).json({ success: false, error: auth.error || 'Unauthorized' });
    }

    const store = getProfileBanksStore();
    const saved = store[auth.userId] || null;
    return res.json({ success: true, bank: saved });
  });

  // ----------------------------------------------------
  // POST /api/profile/bank-details
  // ----------------------------------------------------
  app.post('/api/profile/bank-details', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId || !auth.token) {
      return res.status(auth.status).json({ success: false, error: auth.error || 'Unauthorized' });
    }

    const body = req.body || {};
    const bankName = String(body.bank_name || '').trim().slice(0, 120);
    const bankCode = String(body.bank_code || '').trim().slice(0, 20);
    const accountNumber = String(body.account_number || '').replace(/\D/g, '');
    const accountName = String(body.account_name || '').trim().slice(0, 160);
    const verifiedAt = String(body.bank_verified_at || '').trim() || new Date().toISOString();

    if (!bankName) {
      return res.status(400).json({ success: false, error: 'Please select your bank.' });
    }
    if (accountNumber.length !== 10) {
      return res.status(400).json({ success: false, error: 'Account number must be exactly 10 digits.' });
    }
    if (!accountName) {
      return res.status(400).json({ success: false, error: 'Verify this bank account with Paystack before saving.' });
    }

    const nowIso = new Date().toISOString();
    const record: ProfileBankRecord = {
      user_id: auth.userId,
      bank_name: bankName,
      bank_code: bankCode,
      account_number: accountNumber,
      account_name: accountName,
      bank_verified_at: verifiedAt,
      updated_at: nowIso,
    };

    try {
      saveProfileBankRecord(record);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to save bank details.' });
    }

    // Best-effort sync to Supabase profiles if schema already includes the columns
    let syncedToSupabase = false;
    try {
      const { url: supabaseUrl, key: supabaseKey } = getServerSupabaseConfig();
      const bearer = process.env.SUPABASE_SERVICE_ROLE_KEY || auth.token;
      const patchRes = await fetch(
        `${supabaseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(auth.userId)}`,
        {
          method: 'PATCH',
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${bearer}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            bank_name: record.bank_name,
            bank_code: record.bank_code || null,
            account_number: record.account_number,
            account_name: record.account_name,
            bank_verified_at: record.bank_verified_at,
          }),
        },
      );
      syncedToSupabase = patchRes.ok;
    } catch {
      // Ignore pre-migration schema-cache failures; server store persists safely
    }

    return res.json({
      success: true,
      bank: record,
      syncedToSupabase,
    });
  });

  // ----------------------------------------------------
  // GET /api/task-withdrawals/my
  // ----------------------------------------------------
  app.get('/api/task-withdrawals/my', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId) {
      return res.status(auth.status).json({ success: false, error: auth.error || 'Unauthorized' });
    }

    const store = getTaskWithdrawalsStore();
    const rows = Object.values(store)
      .filter((r) => r.user_id === auth.userId)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

    return res.json({ success: true, withdrawals: rows });
  });

  // ----------------------------------------------------
  // POST /api/task-withdrawals/request (fallback when Supabase RPC is not yet pushed)
  // ----------------------------------------------------
  app.post('/api/task-withdrawals/request', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId || !auth.token) {
      return res.status(auth.status).json({ success: false, error: auth.error || 'Unauthorized' });
    }

    const body = req.body || {};
    const amountCredits = Math.floor(Number(body.amount_credits) || 0);
    const bankName = String(body.bank_name || '').trim().slice(0, 120);
    const accountNumber = String(body.account_number || '').replace(/\D/g, '');
    const accountName = String(body.account_name || '').trim().slice(0, 160);

    if (amountCredits <= 0) {
      return res.status(400).json({ success: false, error: 'Enter a valid GGG Credit amount greater than 0.' });
    }
    if (!bankName || !accountName || accountNumber.length !== 10) {
      return res.status(400).json({
        success: false,
        error: 'Please verify your 10-digit bank account in your Profile before requesting a withdrawal.',
      });
    }

    const { url: supabaseUrl, key: supabaseKey } = getServerSupabaseConfig();
    const bearer = process.env.SUPABASE_SERVICE_ROLE_KEY || auth.token;

    try {
      // 1. Check duplicate active request in local store AND Supabase
      const localRows = Object.values(getTaskWithdrawalsStore()).filter((r) => r.user_id === auth.userId);
      const hasLocalActive = localRows.some((r) => !isTerminalWithdrawalStatus(r.status));
      if (hasLocalActive) {
        return res.status(409).json({
          success: false,
          error: 'You already have an active Daily Task withdrawal request awaiting Friday/Saturday payout processing.',
        });
      }

      const existingWdRes = await fetch(
        `${supabaseUrl}/rest/v1/withdrawal_requests?user_id=eq.${encodeURIComponent(auth.userId)}&select=*`,
        {
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${bearer}`,
          },
        },
      );
      if (existingWdRes.ok) {
        const wdRows = await existingWdRes.json();
        if (
          Array.isArray(wdRows) &&
          wdRows.some((r: any) => isTaskCreditWithdrawalRow(r) && !isTerminalWithdrawalStatus(r.status))
        ) {
          return res.status(409).json({
            success: false,
            error: 'You already have an active Daily Task withdrawal request awaiting Friday/Saturday payout processing.',
          });
        }
      }

      // 2. Fetch live profile balance and exchange rate
      const [profRes, rateRes] = await Promise.all([
        fetch(
          `${supabaseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(auth.userId)}&select=credits,login_bonus_credits&limit=1`,
          {
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${bearer}`,
            },
          },
        ),
        fetch(
          `${supabaseUrl}/rest/v1/app_settings?key=eq.credit_exchange_rate&select=value&limit=1`,
          {
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${bearer}`,
            },
          },
        ),
      ]);

      if (!profRes.ok) {
        return res.status(502).json({ success: false, error: 'Unable to load your profile balance.' });
      }
      const profList = await profRes.json();
      const profRow = Array.isArray(profList) ? profList[0] : null;
      if (!profRow) {
        return res.status(404).json({ success: false, error: 'User profile not found.' });
      }

      const breakdown = calculateEligibleTaskCredits(profRow.credits, profRow.login_bonus_credits);
      if (breakdown.eligibleCredits < amountCredits) {
        return res.status(400).json({
          success: false,
          error: `Insufficient eligible credits. You have ${breakdown.eligibleCredits.toLocaleString()} withdrawable GGG credits (${breakdown.loginBonusCredits.toLocaleString()} signup/login bonus credits cannot be withdrawn).`,
        });
      }

      let exchangeRate = 0.48;
      if (rateRes.ok) {
        const rateList = await rateRes.json();
        const parsedRate = parseFloat(String(rateList?.[0]?.value || ''));
        if (Number.isFinite(parsedRate) && parsedRate > 0) {
          exchangeRate = parsedRate;
        }
      }

      const nairaAmount = Number((amountCredits * exchangeRate).toFixed(2));
      if (nairaAmount <= 0) {
        return res.status(400).json({ success: false, error: 'Withdrawal Naira value must be greater than ₦0.' });
      }

      const scheduledFriday = getNextLagosFridayDate();
      const newCredits = Math.max(0, breakdown.totalCredits - amountCredits);

      // 3. Deduct credits on Supabase profiles with optimistic balance check
      const debitRes = await fetch(
        `${supabaseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(auth.userId)}&credits=eq.${encodeURIComponent(String(breakdown.totalCredits))}`,
        {
          method: 'PATCH',
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${bearer}`,
            'Content-Type': 'application/json',
            Prefer: 'return=representation',
          },
          body: JSON.stringify({ credits: newCredits }),
        },
      );

      if (!debitRes.ok) {
        const errTxt = await debitRes.text().catch(() => '');
        return res.status(400).json({
          success: false,
          error: errTxt || 'Could not hold credits from your profile balance.',
        });
      }

      const debitedRows = await debitRes.json().catch(() => []);
      if (!Array.isArray(debitedRows) || debitedRows.length === 0) {
        return res.status(409).json({
          success: false,
          error: 'Your balance changed while submitting. Please refresh and try again.',
        });
      }

      const requestId = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const paystackRef = `TASKCR-${scheduledFriday}-${requestId.slice(0, 8)}`;

      const record: FallbackTaskWithdrawalRecord = {
        id: requestId,
        user_id: auth.userId,
        amount: nairaAmount,
        credits_held: amountCredits,
        exchange_rate: exchangeRate,
        bank_name: bankName,
        account_number: accountNumber,
        account_name: accountName,
        status: 'pending',
        payout_mode: 'manual_task_credit',
        withdrawal_source: 'task_credits',
        scheduled_payout_date: scheduledFriday,
        paystack_reference: paystackRef,
        created_at: nowIso,
        updated_at: nowIso,
      };

      // Save in server fallback store first
      saveTaskWithdrawalRecord(record);

      // Also persist row into existing Supabase withdrawal_requests using guaranteed columns
      try {
        await fetch(`${supabaseUrl}/rest/v1/withdrawal_requests`, {
          method: 'POST',
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${bearer}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            id: requestId,
            user_id: auth.userId,
            amount: nairaAmount,
            bank_name: bankName,
            account_number: accountNumber,
            account_name: accountName,
            status: 'pending',
            payout_mode: 'manual_task_credit',
            credits_held: amountCredits,
            paystack_reference: paystackRef,
            updated_at: nowIso,
          }),
        });
      } catch {
        // Non-blocking: local store retains full record
      }

      return res.json({
        success: true,
        request_id: requestId,
        amount: nairaAmount,
        credits_held: amountCredits,
        exchange_rate: exchangeRate,
        scheduled_payout_date: scheduledFriday,
        new_credits: newCredits,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Withdrawal request failed.' });
    }
  });

  // ----------------------------------------------------
  // GET /api/admin/task-withdrawals (admin-only fallback store view)
  // ----------------------------------------------------
  app.get('/api/admin/task-withdrawals', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId) {
      return res.status(auth.status).json({ success: false, error: auth.error || 'Unauthorized' });
    }
    if (!auth.isAdmin) {
      return res.status(403).json({ success: false, error: 'Admin privileges required.' });
    }

    const rows = Object.values(getTaskWithdrawalsStore()).sort((a, b) =>
      String(b.created_at).localeCompare(String(a.created_at)),
    );
    return res.json({ success: true, withdrawals: rows });
  });

  // ----------------------------------------------------
  // POST /api/admin/task-withdrawals/process (admin-only fallback processor)
  // ----------------------------------------------------
  app.post('/api/admin/task-withdrawals/process', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId || !auth.token) {
      return res.status(auth.status).json({ success: false, error: auth.error || 'Unauthorized' });
    }
    if (!auth.isAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Admin privileges required.' });
    }

    const body = req.body || {};
    const requestId = String(body.request_id || '').trim();
    const approve = Boolean(body.approve);
    const rejectReason = String(body.reject_reason || '').trim();

    if (!requestId) {
      return res.status(400).json({ success: false, error: 'Missing request_id.' });
    }

    const { url: supabaseUrl, key: supabaseKey } = getServerSupabaseConfig();
    const bearer = process.env.SUPABASE_SERVICE_ROLE_KEY || auth.token;

    try {
      const store = getTaskWithdrawalsStore();
      let target: any = store[requestId] || null;

      // Also check Supabase withdrawal_requests in case record exists there
      const sbRes = await fetch(
        `${supabaseUrl}/rest/v1/withdrawal_requests?id=eq.${encodeURIComponent(requestId)}&select=*&limit=1`,
        {
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${bearer}`,
          },
        },
      );
      const sbRows = sbRes.ok ? await sbRes.json() : [];
      const sbRow = Array.isArray(sbRows) ? sbRows[0] : null;
      if (!target && sbRow) {
        target = sbRow;
      }

      if (!target) {
        return res.status(404).json({ success: false, error: 'Withdrawal request not found.' });
      }
      if (!isTaskCreditWithdrawalRow(target)) {
        return res.status(400).json({
          success: false,
          error: 'This request belongs to Syndicate Payouts, not Daily Task Withdrawals.',
        });
      }
      if (isTerminalWithdrawalStatus(target.status)) {
        return res.status(400).json({
          success: false,
          error: `Withdrawal has already reached terminal status: ${target.status}`,
        });
      }

      const nowIso = new Date().toISOString();
      const scheduledDate = extractScheduledFridayFromWithdrawal(target);

      if (approve) {
        if (!isPayoutProcessingDay()) {
          return res.status(400).json({
            success: false,
            error: `Manual payouts for Daily Task Credit Withdrawals are strictly enabled on Fridays and Saturdays (Africa/Lagos). Scheduled for Friday ${formatScheduledFridayLabel(scheduledDate)}.`,
          });
        }

        const updated: FallbackTaskWithdrawalRecord = {
          ...(target as FallbackTaskWithdrawalRecord),
          withdrawal_source: 'task_credits',
          payout_mode: target.payout_mode || 'manual_task_credit',
          scheduled_payout_date: scheduledDate,
          status: 'completed',
          processed_at: nowIso,
          processed_by: auth.userId,
          updated_at: nowIso,
        };
        saveTaskWithdrawalRecord(updated);

        if (sbRow) {
          await fetch(
            `${supabaseUrl}/rest/v1/withdrawal_requests?id=eq.${encodeURIComponent(requestId)}`,
            {
              method: 'PATCH',
              headers: {
                apikey: supabaseKey,
                Authorization: `Bearer ${bearer}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                status: 'completed',
                processed_at: nowIso,
                updated_at: nowIso,
              }),
            },
          );
        }

        return res.json({
          success: true,
          status: 'completed',
          request_id: requestId,
          amount: Number(target.amount || 0),
        });
      } else {
        if (!rejectReason) {
          return res.status(400).json({
            success: false,
            error: 'Please provide a rejection reason so the member knows what to fix.',
          });
        }

        const rate = Number(target.exchange_rate || 0) > 0 ? Number(target.exchange_rate) : 0.48;
        const refundCredits =
          Number(target.credits_held || 0) > 0
            ? Math.floor(Number(target.credits_held))
            : Math.ceil(Number(target.amount || 0) / rate);

        // Refund credits to member's profile
        const profFetch = await fetch(
          `${supabaseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(target.user_id)}&select=credits&limit=1`,
          {
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${bearer}`,
            },
          },
        );
        if (!profFetch.ok) {
          return res.status(502).json({ success: false, error: 'Failed to load member profile for refund.' });
        }
        const profData = await profFetch.json();
        const currentCredits = Number(profData?.[0]?.credits || 0);
        const refundPatch = await fetch(
          `${supabaseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(target.user_id)}`,
          {
            method: 'PATCH',
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${bearer}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ credits: currentCredits + refundCredits }),
          },
        );
        if (!refundPatch.ok) {
          return res.status(502).json({ success: false, error: 'Failed to refund GGG credits to member profile.' });
        }

        const updated: FallbackTaskWithdrawalRecord = {
          ...(target as FallbackTaskWithdrawalRecord),
          withdrawal_source: 'task_credits',
          payout_mode: target.payout_mode || 'manual_task_credit',
          scheduled_payout_date: scheduledDate,
          status: 'rejected',
          rejection_reason: rejectReason,
          admin_notes: rejectReason,
          failure_reason: rejectReason,
          processed_at: nowIso,
          processed_by: auth.userId,
          updated_at: nowIso,
        };
        saveTaskWithdrawalRecord(updated);

        if (sbRow) {
          await fetch(
            `${supabaseUrl}/rest/v1/withdrawal_requests?id=eq.${encodeURIComponent(requestId)}`,
            {
              method: 'PATCH',
              headers: {
                apikey: supabaseKey,
                Authorization: `Bearer ${bearer}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                status: 'rejected',
                admin_notes: rejectReason,
                failure_reason: rejectReason,
                processed_at: nowIso,
                updated_at: nowIso,
              }),
            },
          );
        }

        return res.json({
          success: true,
          status: 'rejected',
          request_id: requestId,
          refunded_credits: refundCredits,
        });
      }
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to process task withdrawal.' });
    }
  });
}
