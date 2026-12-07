import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const {
  toastErrorSpy,
  toastSuccessSpy,
  callRpcMock,
  fetchPublicTaskActorsMock,
  mockSubmissionRows,
} = vi.hoisted(() => ({
  toastErrorSpy: vi.fn(),
  toastSuccessSpy: vi.fn(),
  callRpcMock: vi.fn(),
  fetchPublicTaskActorsMock: vi.fn(),
  mockSubmissionRows: [
    {
      id: "sub-active",
      task_id: "task-1",
      user_id: "user-active",
      status: "pending",
      created_at: "2026-12-06T09:00:00Z",
      expires_at: "2026-12-08T09:00:00Z",
      proof_text: "Posted on WhatsApp status",
      tasks: { title: "Share Brand Flyer", reward_credits: 10 },
    },
    {
      id: "sub-deleted",
      task_id: "task-1",
      user_id: "user-deleted",
      status: "pending",
      created_at: "2026-12-06T08:00:00Z",
      expires_at: "2026-12-08T08:00:00Z",
      proof_text: "Orphaned submission from deleted user",
      tasks: { title: "Share Brand Flyer", reward_credits: 10 },
    },
  ],
}));

vi.mock("sonner", () => ({
  toast: {
    error: toastErrorSpy,
    success: toastSuccessSpy,
  },
}));

vi.mock("@/lib/supabaseRpc", () => ({
  callRpc: callRpcMock,
}));

vi.mock("@/lib/taskAnalytics", async () => {
  const actual = await vi.importActual<typeof import("@/lib/taskAnalytics")>("@/lib/taskAnalytics");
  return {
    ...actual,
    fetchPublicTaskActors: fetchPublicTaskActorsMock,
  };
});

vi.mock("@/services/pushNotificationService", () => ({
  notifyTaskStatusPush: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: mockSubmissionRows, error: null }),
          })),
        })),
      })),
    })),
  },
}));

import TaskProofReviewList from "@/components/taskproof/TaskProofReviewList";

describe("TaskProofReviewList deleted user & FK error resilience", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchPublicTaskActorsMock.mockResolvedValue({
      "user-active": {
        userId: "user-active",
        creatorType: "individual",
        displayName: "Active Performer",
        avatarUrl: null,
        isVerified: false,
        businessSlug: null,
        businessCategory: null,
        state: "Lagos",
        profileHref: "/user/user-active",
        identityLabel: "Individual Creator",
      },
    });
  });

  it("hides submissions from deleted user accounts and removes rows gracefully on foreign key error", async () => {
    callRpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === "auto_approve_expired_task_proofs") {
        return { data: null, error: null };
      }
      if (fnName === "review_task_proof") {
        return {
          data: null,
          error: {
            message:
              'insert or update on table "notifications" violates foreign key constraint "notifications_user_id_fkey" - Key (user_id)=(...) is not present in table "users"',
          },
        };
      }
      return { data: null, error: null };
    });

    render(
      <MemoryRouter>
        <TaskProofReviewList />
      </MemoryRouter>
    );

    // Active submission appears, deleted user submission is filtered out
    expect(await screen.findByText("Posted on WhatsApp status")).toBeTruthy();
    expect(screen.getByText("Active Performer")).toBeTruthy();
    expect(screen.queryByText("Orphaned submission from deleted user")).toBeNull();

    // Approving an active submission that subsequently triggers a FK error removes it cleanly
    const approveBtn = screen.getByRole("button", { name: /Approve & Pay/i });
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(toastErrorSpy).toHaveBeenCalledWith(
        "This earner account is no longer active. Removing submission from view."
      );
      expect(screen.queryByText("Posted on WhatsApp status")).toBeNull();
    });
  });
});
