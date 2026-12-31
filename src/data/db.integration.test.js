import { describe, it, expect, beforeAll } from "vitest";
import { todayLocal } from "../shared/money.js";

// Pre-existing v1 database (migration 1 applied + data) to prove the upgrade.
globalThis.__seed = (raw) => {
  raw.exec(`
    CREATE TABLE categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE);
    CREATE TABLE expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      description TEXT NOT NULL CHECK (length(trim(description)) > 0),
      amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      expense_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE INDEX idx_expenses_date ON expenses(expense_date);
    PRAGMA user_version = 1;
    INSERT INTO categories (name) VALUES ('Food'),('Transport'),('Education'),('Shopping');
    INSERT INTO expenses (description, amount_minor, category_id, expense_date)
      VALUES ('Rent', 1000000, 4, '2026-10-01'), ('Rickshaw', 5000, 2, '2026-10-03');
  `);
};

const db = await import("./db.js");
const ym = "2026-10";
const cats = {};

beforeAll(async () => {
  await db.initDb();
  for (const c of await db.listCategories()) cats[c.name] = c.id;
});

const receipt = (over = {}) => ({
  title: "Bazar",
  date: "2026-10-10",
  notes: "weekly",
  items: [
    {
      name: "Rice 5kg",
      categoryId: cats.Food,
      unitPriceMinor: 36000,
      quantityMilli: 1000,
    },
    {
      name: "Onion",
      categoryId: cats.Food,
      unitPriceMinor: 6000,
      quantityMilli: 1500,
    },
    {
      name: "Notebook",
      categoryId: cats.Education,
      unitPriceMinor: 4500,
      quantityMilli: 3000,
    },
  ],
  ...over,
});

describe("receipts", () => {
  it("reports whether the database contains transactions", async () => {
    expect(await db.hasTransactions()).toBe(true);
  });

  it("keeps old expenses after the upgrade", async () => {
    const rows = await db.listExpenses();
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.kind === "simple" && r.itemCount === 0)).toBe(true);
  });

  it("tracks income separately and computes net without changing spending totals", async () => {
    await db.addIncome({
      description: "Freelance project",
      amountMinor: 250000,
      source: "Freelance",
      date: "2026-10-21",
      notes: "website",
    });
    const spendingBefore = await db.monthSummary(ym);
    await db.addIncome({
      description: "Gift",
      amountMinor: 50000,
      source: "Gift",
      date: "2026-10-22",
    });
    const s = await db.monthSummary(ym);
    expect(s.income).toBe(300000);
    expect(s.incomeCount).toBe(2);
    expect(s.net).toBe(300000 - s.total);
    expect(s.total).toBe(spendingBefore.total);
  });

  it("stores backup metadata outside exported data", async () => {
    await db.setMeta("lastSharedAt", "2026-10-21T10:00:00.000Z");
    expect(await db.getMeta("lastSharedAt")).toBe("2026-10-21T10:00:00.000Z");
    const dump = await db.exportAll();
    expect(dump.meta).toBeUndefined();
  });

  it("adds, updates, reorders and restores presets", async () => {
    await db.addPreset({
      label: "Office rickshaw",
      categoryId: cats.Transport,
      unitPriceMinor: 6000,
      quantityMilli: 2000,
    });
    await db.addPreset({
      label: "Variable recharge",
      categoryId: cats.Other,
      unitPriceMinor: null,
      quantityMilli: 1000,
    });
    let presets = await db.listPresets();
    expect(presets.map((p) => p.label)).toEqual(["Office rickshaw", "Variable recharge"]);
    await db.reorderPresets(presets.map((p) => p.id).reverse());
    presets = await db.listPresets();
    expect(presets[0].label).toBe("Variable recharge");
    await db.updatePreset(presets[0].id, {
      label: "Mobile recharge",
      categoryId: cats.Bills,
      unitPriceMinor: null,
      quantityMilli: 1000,
    });
    const dump = await db.exportAll();
    expect(dump.version).toBe(6);
    expect(dump.presets.length).toBe(2);
  });

  it("catches up missed monthly recurring items once", async () => {
    await db.addRecurring({
      kind: "expense",
      title: "Rent",
      amountMinor: 100000,
      categoryId: cats.Bills,
      source: null,
      mode: "auto",
      frequency: "monthly",
      anchorDate: "2026-01-31",
      nextDue: "2026-01-31",
      remindDaysBefore: 3,
      active: true,
    });
    expect(await db.catchUpRecurring("2026-03-31")).toBe(3);
    expect(await db.catchUpRecurring("2026-03-31")).toBe(0);
    const rentRows = (await db.listExpenses()).filter(
      (x) => x.description === "Rent" && x.amountMinor === 100000,
    );
    expect(rentRows).toHaveLength(3);
  });

  it("lists overdue recurring items and items due within the next seven days", async () => {
    const items = [
      ["Window overdue", "2026-10-09", true],
      ["Window today", "2026-10-10", true],
      ["Window day seven", "2026-10-17", true],
      ["Window day eight", "2026-10-18", true],
      ["Window inactive", "2026-10-11", false],
    ];
    for (const [title, nextDue, active] of items) {
      await db.addRecurring({
        kind: "expense",
        title,
        amountMinor: 10000,
        categoryId: cats.Bills,
        source: null,
        mode: "auto",
        frequency: "monthly",
        anchorDate: nextDue,
        nextDue,
        remindDaysBefore: 0,
        active,
      });
    }

    const visible = (await db.listRecurringDue("2026-10-10"))
      .filter((item) => item.title.startsWith("Window "))
      .map((item) => item.title);

    expect(visible).toEqual(["Window overdue", "Window today", "Window day seven"]);
  });

  it("records a fixed recurring payment early without shifting its schedule", async () => {
    await db.addRecurring({
      kind: "expense",
      title: "Early rent",
      amountMinor: 100000,
      categoryId: cats.Bills,
      source: null,
      mode: "auto",
      frequency: "monthly",
      anchorDate: "2099-12-20",
      nextDue: "2099-12-20",
      remindDaysBefore: 0,
      active: true,
    });
    const rent = (await db.listRecurring()).find((item) => item.title === "Early rent");

    await db.postRecurringEarly(rent.id, "2099-12-03");

    const payment = (await db.listExpenses()).find(
      (item) => item.description === "Early rent",
    );
    expect(payment.date).toBe("2099-12-03");
    expect(payment.amountMinor).toBe(100000);
    expect((await db.listRecurring()).find((item) => item.id === rent.id).nextDue).toBe(
      "2100-01-20",
    );
    await expect(db.postRecurringEarly(rent.id, "2100-01-20")).rejects.toThrow(
      /not scheduled for early payment/,
    );
  });

  it("stores a receipt as ONE expense equal to the sum of its items", async () => {
    await db.addReceipt(receipt());
    const rows = await db.listExpenses();
    const r = rows.find((x) => x.kind === "receipt");
    expect(r.amountMinor).toBe(36000 + 9000 + 13500);
    expect(r.itemCount).toBe(3);
    expect(r.categoryCount).toBe(2);
    expect(r.category).toBe("Food");
    const full = await db.getReceipt(r.id);
    expect(full.items.map((i) => i.name)).toEqual(["Rice 5kg", "Onion", "Notebook"]);
    expect(full.notes).toBe("weekly");
  });

  it("never double counts: month total = simple + receipts = sum of categories", async () => {
    const s = await db.monthSummary(ym);
    expect(s.count).toBe(3);
    expect(s.total).toBe(1000000 + 5000 + 58500);
    expect(s.byCategory.reduce((a, c) => a + c.total, 0)).toBe(s.total);
    const food = s.byCategory.find((c) => c.category === "Food").total;
    expect(food).toBe(36000 + 9000);
    expect(s.byCategory.find((c) => c.category === "Education").total).toBe(13500);
  });

  it("category filter returns receipts with a matching item and only their share", async () => {
    const rows = await db.listExpenses({ categoryId: cats.Education });
    expect(rows).toHaveLength(1);
    expect(rows[0].amountMinor).toBe(58500);
    expect(rows[0].shareMinor).toBe(13500);
    const food = await db.listExpenses({ categoryId: cats.Food });
    expect(food.reduce((s, x) => s + x.shareMinor, 0)).toBe(45000);
    const transport = await db.listExpenses({ categoryId: cats.Transport });
    expect(transport.map((x) => x.description)).toEqual(["Rickshaw"]);
  });

  it("search matches item names, notes and titles; combines with filters", async () => {
    expect(
      (await db.listExpenses({ search: "onion" })).map((x) => x.description),
    ).toEqual(["Bazar"]);
    expect(await db.listExpenses({ search: "weekly" })).toHaveLength(1);
    expect(
      await db.listExpenses({ search: "onion", categoryId: cats.Education }),
    ).toHaveLength(1);
    expect(await db.listExpenses({ search: "100%" })).toHaveLength(0);
    expect(
      await db.listExpenses({
        search: "onion",
        limit: 1,
        from: "2026-10-01",
        to: "2026-11-01",
      }),
    ).toHaveLength(1);
  });

  it("editing replaces items and recomputes the total atomically", async () => {
    const id = (await db.listExpenses()).find((x) => x.kind === "receipt").id;
    await db.updateReceipt(
      id,
      receipt({
        items: [
          {
            name: "Milk",
            categoryId: cats.Food,
            unitPriceMinor: 9000,
            quantityMilli: 2000,
          },
        ],
      }),
    );
    const s = await db.monthSummary(ym);
    expect(s.total).toBe(1000000 + 5000 + 18000);
    expect(s.byCategory.reduce((a, c) => a + c.total, 0)).toBe(s.total);
    expect((await db.getReceipt(id)).items).toHaveLength(1);
  });

  it("rejects invalid receipts without writing anything", async () => {
    const before = (await db.listExpenses()).length;
    await expect(db.addReceipt(receipt({ items: [] }))).rejects.toThrow(/at least one/);
    await expect(db.addReceipt(receipt({ title: " " }))).rejects.toThrow(/Title/);
    await expect(
      db.addReceipt(
        receipt({
          items: [
            {
              name: "x",
              categoryId: cats.Food,
              unitPriceMinor: 0,
              quantityMilli: 1000,
            },
          ],
        }),
      ),
    ).rejects.toThrow(/Item 1/);
    expect((await db.listExpenses()).length).toBe(before);
  });

  it("plain-expense update cannot touch a receipt", async () => {
    const id = (await db.listExpenses()).find((x) => x.kind === "receipt").id;
    await expect(
      db.updateExpense(id, {
        description: "x",
        amountMinor: 1,
        categoryId: cats.Food,
        date: "2026-10-01",
      }),
    ).rejects.toThrow(/not found/);
  });

  it("backup round-trips receipts and still reads v1 files", async () => {
    await db.addReceipt(receipt());
    await db.addIncome({
      description: "Salary",
      amountMinor: 500000,
      source: "Salary",
      date: "2026-10-20",
      notes: "October",
    });
    const before = await db.monthSummary(ym);
    const dump = JSON.parse(JSON.stringify(await db.exportAll()));
    expect(dump.version).toBe(6);
    expect(dump.income.length).toBeGreaterThanOrEqual(1);
    await db.importAll(dump);
    expect(await db.monthSummary(ym)).toEqual(before);
    const rec = (await db.listExpenses()).find((x) => x.kind === "receipt");
    expect((await db.getReceipt(rec.id)).items.length).toBeGreaterThan(0);

    await db.importAll({
      app: "penny",
      version: 1,
      expenses: [
        {
          description: "Old",
          amountMinor: 1234,
          category: "Food",
          date: "2026-10-05",
        },
      ],
    });
    expect((await db.monthSummary(ym)).total).toBe(1234);
    expect(await db.listIncome()).toHaveLength(0);

    await db.importAll({
      app: "penny",
      version: 2,
      expenses: [
        {
          description: "V2 expense",
          amountMinor: 4321,
          category: "Food",
          date: "2026-10-06",
        },
      ],
    });
    expect(await db.listIncome()).toHaveLength(0);

    await expect(
      db.importAll({
        ...dump,
        expenses: dump.expenses.map((x) =>
          x.kind === "receipt" ? { ...x, amountMinor: x.amountMinor + 1 } : x,
        ),
      }),
    ).rejects.toThrow(/does not match/);
    expect((await db.monthSummary(ym)).total).toBe(4321); // bad file changed nothing
  });

  it("rejects invalid backup versions without replacing data", async () => {
    await db.addExpense({
      description: "Version validation expense",
      amountMinor: 1000,
      categoryId: cats.Food,
      date: "2026-10-25",
    });
    await db.addIncome({
      description: "Version validation income",
      amountMinor: 2000,
      source: "Salary",
      date: "2026-10-25",
    });
    await db.addPreset({
      label: "Version validation preset",
      categoryId: cats.Transport,
      unitPriceMinor: 1000,
      quantityMilli: 1000,
    });
    await db.addRecurring({
      kind: "expense",
      title: "Version validation recurring",
      amountMinor: null,
      defaultAmountMinor: null,
      categoryId: cats.Bills,
      source: null,
      mode: "ask",
      frequency: "monthly",
      anchorDate: todayLocal(),
      nextDue: todayLocal(),
      remindDaysBefore: 0,
      active: true,
    });
    const before = await db.exportAll();

    for (const version of [0, -1, 1.5, "6", "unknown", null, undefined]) {
      await expect(db.importAll({ ...before, version })).rejects.toThrow(
        "This backup has an invalid version.",
      );
      const after = await db.exportAll();
      expect(after.expenses).toEqual(before.expenses);
      expect(after.income).toEqual(before.income);
      expect(after.presets).toEqual(before.presets);
      expect(after.recurring).toEqual(before.recurring);
    }

    await expect(db.importAll({ ...before, version: 7 })).rejects.toThrow(
      "This backup was made by a newer version of Penny.",
    );
    const afterFutureVersion = await db.exportAll();
    expect(afterFutureVersion.expenses).toEqual(before.expenses);
    expect(afterFutureVersion.income).toEqual(before.income);
    expect(afterFutureVersion.presets).toEqual(before.presets);
    expect(afterFutureVersion.recurring).toEqual(before.recurring);
  });

  it("continues to treat a missing backup version as v1", async () => {
    await db.importAll({
      app: "penny",
      expenses: [
        {
          description: "Versionless legacy expense",
          amountMinor: 1234,
          category: "Food",
          date: "2026-10-28",
        },
      ],
    });

    expect((await db.listExpenses()).map((expense) => expense.description)).toEqual([
      "Versionless legacy expense",
    ]);
  });

  it("deleting a receipt removes its items and its spending", async () => {
    await db.addReceipt(receipt());
    const id = (await db.listExpenses()).find((x) => x.kind === "receipt").id;
    const before = await db.monthSummary(ym);
    await db.deleteExpense(id);
    expect(await db.getReceipt(id)).toBeNull();
    const s = await db.monthSummary(ym);
    expect(s.total).toBeLessThan(before.total);
    expect(s.byCategory.reduce((a, c) => a + c.total, 0)).toBe(s.total);
  });

  it("saves editable Ask defaults and preserves them in backups", async () => {
    const today = todayLocal();
    await db.addRecurring({
      kind: "expense",
      title: "Electricity",
      amountMinor: null,
      defaultAmountMinor: 12500,
      categoryId: cats.Bills,
      source: null,
      mode: "ask",
      frequency: "monthly",
      anchorDate: today,
      nextDue: today,
      remindDaysBefore: 0,
      active: true,
    });
    let electricity = (await db.listRecurring()).find(
      (item) => item.title === "Electricity",
    );
    expect(electricity.amountMinor).toBeNull();
    expect(electricity.defaultAmountMinor).toBe(12500);
    expect(
      (await db.listRecurringDue()).find((item) => item.title === "Electricity")
        .defaultAmountMinor,
    ).toBe(12500);

    await db.updateRecurring(electricity.id, {
      kind: "expense",
      title: "Electricity",
      amountMinor: null,
      defaultAmountMinor: 15000,
      categoryId: cats.Bills,
      source: null,
      mode: "ask",
      frequency: "monthly",
      anchorDate: today,
      nextDue: today,
      remindDaysBefore: 0,
      active: true,
    });
    const backup = JSON.parse(JSON.stringify(await db.exportAll()));
    expect(backup.version).toBe(6);
    expect(
      backup.recurring.find((item) => item.title === "Electricity").defaultAmountMinor,
    ).toBe(15000);
    await db.importAll(backup);
    electricity = (await db.listRecurring()).find((item) => item.title === "Electricity");
    expect(electricity.defaultAmountMinor).toBe(15000);

    await db.importAll({
      ...backup,
      version: 5,
      recurring: backup.recurring.map((item) => {
        const oldItem = { ...item };
        delete oldItem.defaultAmountMinor;
        return oldItem;
      }),
    });
    electricity = (await db.listRecurring()).find((item) => item.title === "Electricity");
    expect(electricity.defaultAmountMinor).toBeNull();
  });

  it("reports no transactions after all transaction data is cleared", async () => {
    const backup = await db.exportAll();
    try {
      await db.importAll({
        ...backup,
        expenses: [],
        income: [],
        presets: [],
        recurring: [],
      });
      expect(await db.hasTransactions()).toBe(false);
    } finally {
      await db.importAll(backup);
    }
  });
});
