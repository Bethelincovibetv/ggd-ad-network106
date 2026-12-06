export type DailyTaskRewardResult =
  | {
      success: true;
      creditsAwarded: number;
      newBalance?: number;
    }
  | {
      success: false;
      error: string;
    };

export function parseDailyTaskRewardResult(value: unknown): DailyTaskRewardResult {
  if (!value || typeof value !== "object") {
    return { success: false, error: "The task reward response was invalid." };
  }

  const response = value as Record<string, unknown>;
  if (response.success !== true) {
    return {
      success: false,
      error: typeof response.error === "string" && response.error.trim()
        ? response.error
        : "The task reward could not be confirmed.",
    };
  }

  const creditsAwarded = Number(response.credits_awarded);
  if (!Number.isSafeInteger(creditsAwarded) || creditsAwarded <= 0) {
    return { success: false, error: "The task reward amount was invalid; no balance was updated." };
  }

  const newBalance = Number(response.new_balance);
  return {
    success: true,
    creditsAwarded,
    ...(Number.isSafeInteger(newBalance) && newBalance >= 0 ? { newBalance } : {}),
  };
}