import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const {
  toastSuccessSpy,
  toastErrorSpy,
  mockWithdrawals,
} = vi.hoisted(() => ({
  toastSuccessSpy: vi.fn(),
  toastErrorSpy: vi.fn(),
  mockWithdrawals: [
    {
      id: "wd-1",
      user_id: "u-1",
      amount: 15000,
      credits_held: 30000,
      bank_name: "GTBank",
      account_number: "0123456789",
      account_name: "Adaeze Okafor",
      status: "pending",
      payout_mode: "manual_task_credit",
      withdrawal_source: "task_credits",
      created_at: "2026-12-06T08:00:00Z",
    },
  ],
}));

vi.mock("sonner", () => ({
  toast: {
    success: toastSuccessSpy,
    error: toastErrorSpy,
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: vi.fn((table: string) => {
      if (table === "withdrawal_requests") {
        return {
          select: vi.fn(() => ({
            order: vi.fn().mockResolvedValue({ data: mockWithdrawals, error: null }),
          })),
        };
      }
      if (table === "profiles") {
        return {
          select: vi.fn().mockResolvedValue({
            data: [{ user_id: "u-1", display_name: "Adaeze", email: "ada@example.com" }],
            error: null,
          }),
        };
      }
      return {
        select: vi.fn(() => ({
          order: vi.fn().mockResolvedValue({ data: [], error: null }),
        })),
      };
    }),
  },
}));

vi.mock("@/lib/supabaseAuthHeaders", () => ({
  getSupabaseAuthHeaders: vi.fn().mockResolvedValue({}),
}));

vi.mock("@/lib/supabaseRpc", () => ({
  callRpc: vi.fn().mockResolvedValue({ data: { success: true }, error: null }),
}));

import CopyAccountNumberButton from "@/components/admin/CopyAccountNumberButton";
import AdminTaskWithdrawals from "@/components/admin/AdminTaskWithdrawals";
import { SyndicatePayouts } from "@/components/admin/syndicate/SyndicatePayouts";

describe("Admin CopyAccountNumberButton & payout views", () => {
  const writeTextMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock.mockResolvedValue(undefined) },
      configurable: true,
    });
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({}),
    } as any);
  });

  it("renders null when account number is missing and copies full account number on click", async () => {
    const { container, rerender } = render(
      <CopyAccountNumberButton accountNumber="" recipientLabel="Adaeze" />
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <CopyAccountNumberButton accountNumber="0123456789" recipientLabel="Adaeze" compact />
    );

    const btn = screen.getByRole("button", { name: "Copy account number 0123456789" });
    fireEvent.click(btn);

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("0123456789");
      expect(toastSuccessSpy).toHaveBeenCalledWith(
        "Copied Adaeze's account number: 0123456789"
      );
      expect(screen.getByText("Copied")).toBeTruthy();
    });
  });

  it("lets admins copy the user account number from Task Withdrawals queue", async () => {
    render(<AdminTaskWithdrawals />);

    const copyBtn = await screen.findByRole("button", {
      name: "Copy account number 0123456789",
    });
    expect(screen.getByText("0123456789")).toBeTruthy();

    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("0123456789");
    });
  });

  it("lets admins copy the full unmasked account number from SyndicatePayouts ledger", async () => {
    render(
      <SyndicatePayouts
        payouts={[
          {
            id: "syn-wd-1",
            user_id: "u-2",
            amount_naira: 25000,
            bank_name: "Access Bank",
            account_number: "9876543210",
            account_name: "Chinedu Eze",
            status: "pending",
            payout_mode: "syndicate",
            created_at: "2026-12-06T09:00:00Z",
          },
        ]}
        onRefresh={vi.fn()}
        selectedDate="2026-12-06"
        onSelectDate={vi.fn()}
        payoutPct={70}
      />
    );

    expect(screen.getByText("•••• 3210")).toBeTruthy();
    const copyBtn = screen.getByRole("button", {
      name: "Copy account number 9876543210",
    });
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("9876543210");
    });
  });
});
