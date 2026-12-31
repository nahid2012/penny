import { describe, expect, it } from "vitest";
import { summarizeTransactions } from "./history-summary";

describe("summarizeTransactions", () => {
  it("keeps income, expenses, and net separate", () => {
    expect(
      summarizeTransactions([
        { type: "income", amountMinor: 25000 },
        { type: "expense", amountMinor: 10000, shareMinor: 4000 },
        { type: "expense", amountMinor: 5000 },
      ]),
    ).toEqual({ income: 25000, expenses: 9000, net: 16000 });
  });

  it("returns zero totals for an empty result", () => {
    expect(summarizeTransactions([])).toEqual({
      income: 0,
      expenses: 0,
      net: 0,
    });
  });
});
