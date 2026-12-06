import { describe, expect, it } from "vitest";
import { parseDailyTaskRewardResult } from "./dailyTaskRewards";

describe("parseDailyTaskRewardResult", () => {
  it("accepts a confirmed daily-task reward and balance", () => {
    expect(parseDailyTaskRewardResult({
      success: true,
      credits_awarded: 5,
      new_balance: 25,
    })).toEqual({
      success: true,
      creditsAwarded: 5,
      newBalance: 25,
    });
  });

  it("rejects a null reward instead of treating it as a credit", () => {
    expect(parseDailyTaskRewardResult({
      success: true,
      credits_awarded: null,
      new_balance: 25,
    })).toEqual({
      success: false,
      error: "The task reward amount was invalid; no balance was updated.",
    });
  });

  it("does not report repeated completion as a successful reward", () => {
    expect(parseDailyTaskRewardResult({
      success: false,
      error: "Task already completed by you",
    })).toEqual({
      success: false,
      error: "Task already completed by you",
    });
  });
});