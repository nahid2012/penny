import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";
import { CURRENCY, CATEGORIES } from "../shared/config";
import {
  monthRange,
  isRealDate,
  lineTotal,
  MAX_AMOUNT_MINOR,
  addDays,
  todayLocal,
} from "../shared/money";
import { primaryCategoryId } from "../domain/receipt";

const sqlite = new SQLiteConnection(CapacitorSQLite);
let db;

// Append new migrations; never edit old ones.
//
// Money model (migration 2):
//  - Every purchase is ONE row in `expenses`. `amount_minor` is always the
//    amount that counts toward totals.
//  - kind = 'simple'  -> a plain expense (rent, a payment, one lunch...).
//  - kind = 'receipt' -> an itemised shopping list. Its `amount_minor` is the
//    sum of its rows in `expense_items`, written in the same transaction.
//  - Totals (month, history) only ever sum `expenses.amount_minor`.
//  - Per-category numbers read the `expense_lines` view, which yields one line
//    per simple expense and one per receipt item (never the receipt row), so
//    a receipt can't be counted twice and category sums always add up to the
//    total.
const MIGRATIONS = [
  `CREATE TABLE categories (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL UNIQUE
   );
   CREATE TABLE expenses (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     description TEXT NOT NULL CHECK (length(trim(description)) > 0),
     amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
     category_id INTEGER NOT NULL REFERENCES categories(id),
     expense_date TEXT NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX idx_expenses_date ON expenses(expense_date);
   PRAGMA user_version = 1;`,

  `ALTER TABLE expenses ADD COLUMN kind TEXT NOT NULL DEFAULT 'simple'
     CHECK (kind IN ('simple', 'receipt'));
   ALTER TABLE expenses ADD COLUMN notes TEXT;
   CREATE TABLE expense_items (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
     position INTEGER NOT NULL,
     name TEXT NOT NULL CHECK (length(trim(name)) > 0),
     category_id INTEGER NOT NULL REFERENCES categories(id),
     unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor > 0),
     quantity_milli INTEGER NOT NULL CHECK (quantity_milli > 0),
     line_total_minor INTEGER NOT NULL CHECK (line_total_minor > 0)
   );
   CREATE INDEX idx_items_expense ON expense_items(expense_id);
   CREATE INDEX idx_items_category ON expense_items(category_id);
   CREATE VIEW expense_lines AS
     SELECT e.id AS expense_id, e.expense_date AS expense_date,
            e.category_id AS category_id, e.amount_minor AS amount_minor
       FROM expenses e WHERE e.kind = 'simple'
     UNION ALL
     SELECT i.expense_id, e.expense_date, i.category_id, i.line_total_minor
       FROM expense_items i JOIN expenses e ON e.id = i.expense_id;
   PRAGMA user_version = 2;`,

  `CREATE TABLE income (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     description TEXT NOT NULL CHECK (length(trim(description)) > 0),
     amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
     source TEXT NOT NULL,
     income_date TEXT NOT NULL,
     notes TEXT,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX idx_income_date ON income(income_date);
   PRAGMA user_version = 3;`,

  `CREATE TABLE meta (
     key TEXT PRIMARY KEY,
     value TEXT
   );
   PRAGMA user_version = 4;`,

  `CREATE TABLE presets (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     label TEXT NOT NULL CHECK (length(trim(label)) > 0),
     category_id INTEGER NOT NULL REFERENCES categories(id),
     unit_price_minor INTEGER CHECK (unit_price_minor > 0),
     quantity_milli INTEGER NOT NULL DEFAULT 1000 CHECK (quantity_milli > 0),
     position INTEGER NOT NULL
   );
   CREATE INDEX idx_presets_position ON presets(position);
   PRAGMA user_version = 5;`,

  `CREATE TABLE recurring (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
     title TEXT NOT NULL CHECK (length(trim(title)) > 0),
     amount_minor INTEGER CHECK (amount_minor > 0),
     category_id INTEGER REFERENCES categories(id),
     source TEXT,
     mode TEXT NOT NULL CHECK (mode IN ('auto', 'ask')),
     frequency TEXT NOT NULL CHECK (frequency IN ('weekly', 'monthly', 'yearly')),
     anchor_date TEXT NOT NULL,
     next_due TEXT NOT NULL,
     remind_days_before INTEGER NOT NULL DEFAULT 0,
     active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
     CHECK (
       (kind = 'expense' AND category_id IS NOT NULL AND source IS NULL)
       OR (kind = 'income' AND source IS NOT NULL AND category_id IS NULL)
     ),
     CHECK (
       (mode = 'ask' AND amount_minor IS NULL)
       OR (mode = 'auto' AND amount_minor IS NOT NULL)
     )
   );
   CREATE INDEX idx_recurring_due ON recurring(next_due);
   PRAGMA user_version = 6;`,

  `ALTER TABLE recurring ADD COLUMN default_amount_minor INTEGER
     CHECK (default_amount_minor IS NULL OR default_amount_minor > 0);
   PRAGMA user_version = 7;`,
];

let initPromise;

export async function initDb() {
  if (db) return;
  if (!initPromise) {
    initPromise = initializeDb().catch((error) => {
      initPromise = null;
      throw error;
    });
  }
  await initPromise;
}

async function initializeDb() {
  let connection;
  try {
    connection = await sqlite.retrieveConnection("penny", false);
  } catch {
    connection = await sqlite.createConnection("penny", false, "no-encryption", 1, false);
  }

  if (typeof connection.isDBOpen === "function") {
    const open = await connection.isDBOpen();
    if (!open.result) await connection.open();
  } else {
    await connection.open();
  }
  await connection.execute("PRAGMA foreign_keys = ON;", false);

  const res = await connection.query("PRAGMA user_version;");
  const current = res.values?.[0]?.user_version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    await connection.execute(MIGRATIONS[v]);
  }

  for (const name of CATEGORIES) {
    await connection.run("INSERT OR IGNORE INTO categories (name) VALUES (?)", [name]);
  }
  db = connection;
}

function validate({ description, amountMinor, categoryId, date }) {
  if (!description?.trim()) throw new Error("Description is required.");
  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor <= 0 ||
    amountMinor > MAX_AMOUNT_MINOR
  )
    throw new Error("Amount must be greater than zero.");
  if (!Number.isInteger(categoryId)) throw new Error("Choose a category.");
  if (!isRealDate(date)) throw new Error("Date is invalid.");
}

export async function getMeta(key) {
  const row = (await db.query("SELECT value FROM meta WHERE key = ?", [key])).values?.[0];
  return row?.value ?? null;
}

export async function setMeta(key, value) {
  await db.run(
    "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [key, value == null ? null : String(value)],
  );
}

// A receipt is { title, date, notes, items: [{ name, categoryId,
// unitPriceMinor, quantityMilli }] }. Line totals and the grand total are
// always recomputed here, so a caller can't store numbers that disagree.
function buildReceipt({ title, date, items }) {
  if (!title?.trim()) throw new Error("Title is required.");
  if (!isRealDate(date)) throw new Error("Date is invalid.");
  if (!Array.isArray(items) || items.length === 0)
    throw new Error("Add at least one item.");

  const lines = items.map((it, i) => {
    const at = `Item ${i + 1}`;
    if (!it.name?.trim()) throw new Error(`${at}: name is required.`);
    if (!Number.isInteger(it.categoryId)) throw new Error(`${at}: choose a category.`);
    if (
      !Number.isSafeInteger(it.unitPriceMinor) ||
      it.unitPriceMinor <= 0 ||
      it.unitPriceMinor > MAX_AMOUNT_MINOR
    )
      throw new Error(`${at}: price must be greater than zero.`);
    if (!Number.isInteger(it.quantityMilli) || it.quantityMilli <= 0)
      throw new Error(`${at}: quantity must be greater than zero.`);
    const lineTotalMinor = lineTotal(it.unitPriceMinor, it.quantityMilli);
    if (lineTotalMinor === null) throw new Error(`${at}: total is too large.`);
    if (lineTotalMinor <= 0) throw new Error(`${at}: total is too small.`);
    return {
      name: it.name.trim(),
      categoryId: it.categoryId,
      unitPriceMinor: it.unitPriceMinor,
      quantityMilli: it.quantityMilli,
      lineTotalMinor,
    };
  });
  const total = lines.reduce((s, l) => s + l.lineTotalMinor, 0);
  if (!Number.isSafeInteger(total) || total > MAX_AMOUNT_MINOR)
    throw new Error("Receipt total is too large.");
  return { lines, total, headerCategoryId: primaryCategoryId(lines) };
}

// expenseId === null means "the expense inserted just before in this set":
// ids only grow (AUTOINCREMENT), so after the header insert it is MAX(id).
function itemInserts(lines, expenseId) {
  const idSql = expenseId === null ? "(SELECT MAX(id) FROM expenses)" : "?";
  return lines.map((l, i) => ({
    statement: `INSERT INTO expense_items
      (expense_id, position, name, category_id, unit_price_minor,
       quantity_milli, line_total_minor)
      VALUES (${idSql}, ?, ?, ?, ?, ?, ?)`,
    values: [
      ...(expenseId === null ? [] : [expenseId]),
      i,
      l.name,
      l.categoryId,
      l.unitPriceMinor,
      l.quantityMilli,
      l.lineTotalMinor,
    ],
  }));
}

export async function listCategories() {
  return (await db.query("SELECT id, name FROM categories ORDER BY id")).values;
}

export async function listDescriptions() {
  const rows = (
    await db.query(
      `SELECT description FROM expenses
       UNION
       SELECT description FROM income
       ORDER BY description COLLATE NOCASE
       LIMIT 100`,
    )
  ).values;
  return rows.map((r) => r.description);
}

export async function listPresets() {
  return (
    await db.query(
      `SELECT p.id, p.label, p.category_id AS categoryId,
              c.name AS category, p.unit_price_minor AS unitPriceMinor,
              p.quantity_milli AS quantityMilli, p.position
       FROM presets p JOIN categories c ON c.id = p.category_id
       ORDER BY p.position, p.id`,
    )
  ).values;
}

export async function addPreset(p) {
  if (!p.label?.trim()) throw new Error("Preset name is required.");
  if (!Number.isInteger(p.categoryId)) throw new Error("Choose a category.");
  if (
    p.unitPriceMinor != null &&
    (!Number.isSafeInteger(p.unitPriceMinor) ||
      p.unitPriceMinor <= 0 ||
      p.unitPriceMinor > MAX_AMOUNT_MINOR)
  )
    throw new Error("Price must be greater than zero.");
  if (!Number.isInteger(p.quantityMilli) || p.quantityMilli <= 0)
    throw new Error("Quantity must be greater than zero.");
  const pos = (
    await db.query("SELECT COALESCE(MAX(position) + 1, 0) AS position FROM presets")
  ).values[0].position;
  await db.run(
    `INSERT INTO presets
      (label, category_id, unit_price_minor, quantity_milli, position)
     VALUES (?, ?, ?, ?, ?)`,
    [p.label.trim(), p.categoryId, p.unitPriceMinor ?? null, p.quantityMilli, pos],
  );
}

export async function updatePreset(id, p) {
  if (!p.label?.trim()) throw new Error("Preset name is required.");
  if (!Number.isInteger(p.categoryId)) throw new Error("Choose a category.");
  if (
    p.unitPriceMinor != null &&
    (!Number.isSafeInteger(p.unitPriceMinor) ||
      p.unitPriceMinor <= 0 ||
      p.unitPriceMinor > MAX_AMOUNT_MINOR)
  )
    throw new Error("Price must be greater than zero.");
  if (!Number.isInteger(p.quantityMilli) || p.quantityMilli <= 0)
    throw new Error("Quantity must be greater than zero.");
  const r = await db.run(
    `UPDATE presets SET label = ?, category_id = ?,
       unit_price_minor = ?, quantity_milli = ?
     WHERE id = ?`,
    [p.label.trim(), p.categoryId, p.unitPriceMinor ?? null, p.quantityMilli, id],
  );
  if (!r.changes?.changes) throw new Error("Preset not found.");
}

export async function deletePreset(id) {
  await db.executeSet(
    [{ statement: "DELETE FROM presets WHERE id = ?", values: [id] }],
    true,
  );
}

export async function reorderPresets(ids) {
  await db.executeSet(
    ids.map((id, position) => ({
      statement: "UPDATE presets SET position = ? WHERE id = ?",
      values: [position, id],
    })),
    true,
  );
}

export async function addExpense(e) {
  validate(e);
  await db.run(
    `INSERT INTO expenses (description, amount_minor, category_id, expense_date)
     VALUES (?, ?, ?, ?)`,
    [e.description.trim(), e.amountMinor, e.categoryId, e.date],
  );
}

export async function updateExpense(id, e) {
  validate(e);
  const r = await db.run(
    `UPDATE expenses SET description = ?, amount_minor = ?, category_id = ?,
       expense_date = ?, updated_at = datetime('now')
     WHERE id = ? AND kind = 'simple'`,
    [e.description.trim(), e.amountMinor, e.categoryId, e.date, id],
  );
  if (!r.changes?.changes) throw new Error("Expense not found.");
}

// Works for both kinds. Items are removed explicitly (not only via CASCADE)
// and in the same transaction, so nothing can be left behind.
export async function deleteExpense(id) {
  await db.executeSet(
    [
      {
        statement: "DELETE FROM expense_items WHERE expense_id = ?",
        values: [id],
      },
      { statement: "DELETE FROM expenses WHERE id = ?", values: [id] },
    ],
    true,
  );
}

function validateIncome({ description, amountMinor, source, date }) {
  if (!description?.trim()) throw new Error("Description is required.");
  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor <= 0 ||
    amountMinor > MAX_AMOUNT_MINOR
  )
    throw new Error("Amount must be greater than zero.");
  if (!source?.trim()) throw new Error("Choose a source.");
  if (!isRealDate(date)) throw new Error("Date is invalid.");
}

export async function addIncome(i) {
  validateIncome(i);
  await db.run(
    `INSERT INTO income (description, amount_minor, source, income_date, notes)
     VALUES (?, ?, ?, ?, ?)`,
    [
      i.description.trim(),
      i.amountMinor,
      i.source.trim(),
      i.date,
      i.notes?.trim() || null,
    ],
  );
}

export async function updateIncome(id, i) {
  validateIncome(i);
  const r = await db.run(
    `UPDATE income SET description = ?, amount_minor = ?, source = ?,
       income_date = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ?`,
    [
      i.description.trim(),
      i.amountMinor,
      i.source.trim(),
      i.date,
      i.notes?.trim() || null,
      id,
    ],
  );
  if (!r.changes?.changes) throw new Error("Income not found.");
}

export async function deleteIncome(id) {
  const r = await db.run("DELETE FROM income WHERE id = ?", [id]);
  if (!r.changes?.changes) throw new Error("Income not found.");
}

export async function addReceipt(r) {
  const { lines, total, headerCategoryId } = buildReceipt(r);
  await db.executeSet(
    [
      {
        statement: `INSERT INTO expenses
          (description, amount_minor, category_id, expense_date, kind, notes)
          VALUES (?, ?, ?, ?, 'receipt', ?)`,
        values: [
          r.title.trim(),
          total,
          headerCategoryId,
          r.date,
          r.notes?.trim() || null,
        ],
      },
      ...itemInserts(lines, null),
    ],
    true,
  );
}

export async function updateReceipt(id, r) {
  const { lines, total, headerCategoryId } = buildReceipt(r);
  const exists = (
    await db.query("SELECT 1 AS ok FROM expenses WHERE id = ? AND kind = 'receipt'", [id])
  ).values;
  if (!exists?.length) throw new Error("Receipt not found.");
  await db.executeSet(
    [
      {
        statement: `UPDATE expenses SET description = ?, amount_minor = ?,
          category_id = ?, expense_date = ?, notes = ?,
          updated_at = datetime('now') WHERE id = ?`,
        values: [
          r.title.trim(),
          total,
          headerCategoryId,
          r.date,
          r.notes?.trim() || null,
          id,
        ],
      },
      {
        statement: "DELETE FROM expense_items WHERE expense_id = ?",
        values: [id],
      },
      ...itemInserts(lines, id),
    ],
    true,
  );
}

export async function getReceipt(id) {
  const head = (
    await db.query(
      `SELECT id, description AS title, amount_minor AS amountMinor,
              expense_date AS date, notes
       FROM expenses WHERE id = ? AND kind = 'receipt'`,
      [id],
    )
  ).values?.[0];
  if (!head) return null;
  const items = (
    await db.query(
      `SELECT i.id, i.name, i.category_id AS categoryId, c.name AS category,
              i.unit_price_minor AS unitPriceMinor,
              i.quantity_milli AS quantityMilli,
              i.line_total_minor AS lineTotalMinor
       FROM expense_items i JOIN categories c ON c.id = i.category_id
       WHERE i.expense_id = ? ORDER BY i.position`,
      [id],
    )
  ).values;
  return { ...head, items };
}

const like = (s) => `%${s.trim().replace(/[\\%_]/g, "\\$&")}%`;

// All filters optional and combined with AND. `to` is exclusive.
// Each row has `amountMinor` (the whole expense) and `shareMinor` (the part
// that matches the category filter: whole amount for simple expenses, only
// the matching items for a receipt). Sum `shareMinor` for filtered totals.
export async function listExpenses({ from, to, categoryId, search, limit } = {}) {
  const where = [];
  const args = [];
  const selectArgs = [];

  let share = "e.amount_minor";
  if (categoryId) {
    share = `CASE WHEN e.kind = 'simple' THEN e.amount_minor
      ELSE (SELECT COALESCE(SUM(i.line_total_minor), 0) FROM expense_items i
            WHERE i.expense_id = e.id AND i.category_id = ?) END`;
    selectArgs.push(categoryId);
    where.push(`(CASE WHEN e.kind = 'simple' THEN e.category_id = ?
      ELSE EXISTS (SELECT 1 FROM expense_items i
                   WHERE i.expense_id = e.id AND i.category_id = ?) END)`);
    args.push(categoryId, categoryId);
  }
  if (from) {
    where.push("e.expense_date >= ?");
    args.push(from);
  }
  if (to) {
    where.push("e.expense_date < ?");
    args.push(to);
  }
  if (search?.trim()) {
    const q = like(search);
    where.push(`(e.description LIKE ? ESCAPE '\\'
      OR e.notes LIKE ? ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM expense_items i
                 WHERE i.expense_id = e.id AND i.name LIKE ? ESCAPE '\\'))`);
    args.push(q, q, q);
  }

  let sql = `SELECT e.id, e.description, e.amount_minor AS amountMinor,
               ${share} AS shareMinor,
               e.category_id AS categoryId, c.name AS category,
               e.expense_date AS date, e.kind,
               (SELECT COUNT(*) FROM expense_items i
                 WHERE i.expense_id = e.id) AS itemCount,
               (SELECT COUNT(DISTINCT i.category_id) FROM expense_items i
                 WHERE i.expense_id = e.id) AS categoryCount
             FROM expenses e JOIN categories c ON c.id = e.category_id`;
  if (where.length) sql += " WHERE " + where.join(" AND ");
  sql += " ORDER BY e.expense_date DESC, e.id DESC";
  const all = [...selectArgs, ...args];
  if (limit) {
    sql += " LIMIT ?";
    all.push(limit);
  }
  return (await db.query(sql, all)).values;
}

export async function getIncome(id) {
  return (
    (
      await db.query(
        `SELECT id, description, amount_minor AS amountMinor,
              source, income_date AS date, notes
       FROM income WHERE id = ?`,
        [id],
      )
    ).values?.[0] ?? null
  );
}

export async function listIncome({ from, to, search, limit } = {}) {
  const where = [];
  const args = [];
  if (from) {
    where.push("income_date >= ?");
    args.push(from);
  }
  if (to) {
    where.push("income_date < ?");
    args.push(to);
  }
  if (search?.trim()) {
    const q = like(search);
    where.push(`(description LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\')`);
    args.push(q, q);
  }
  let sql = `SELECT id, description, amount_minor AS amountMinor,
                    amount_minor AS shareMinor, source, income_date AS date,
                    notes, 'income' AS type
             FROM income`;
  if (where.length) sql += " WHERE " + where.join(" AND ");
  sql += " ORDER BY income_date DESC, id DESC";
  if (limit) {
    sql += " LIMIT ?";
    args.push(limit);
  }
  return (await db.query(sql, args)).values;
}

// One history list, with type in the key and category filtering expense-only.
export async function listTransactions({
  from,
  to,
  categoryId,
  search,
  type = "all",
  limit,
} = {}) {
  const expenseRows =
    type === "all" || type === "expenses"
      ? await listExpenses({ from, to, categoryId, search })
      : [];
  const incomeRows =
    type === "all" || type === "income"
      ? categoryId
        ? []
        : await listIncome({ from, to, search })
      : [];

  const combined = [
    ...expenseRows.map((x) => ({ ...x, type: "expense" })),
    ...incomeRows,
  ].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      String(b.type).localeCompare(String(a.type)) ||
      b.id - a.id,
  );
  return limit ? combined.slice(0, limit) : combined;
}

export async function hasTransactions() {
  const row = (
    await db.query(
      `SELECT EXISTS (SELECT 1 FROM expenses)
       OR EXISTS (SELECT 1 FROM income) AS has_transactions`,
    )
  ).values?.[0];
  return Boolean(row?.has_transactions);
}

export async function monthSummary(ym) {
  const { from, to } = monthRange(ym);
  const total = (
    await db.query(
      `SELECT COALESCE(SUM(amount_minor), 0) AS total, COUNT(*) AS count
     FROM expenses WHERE expense_date >= ? AND expense_date < ?`,
      [from, to],
    )
  ).values[0];
  const income = (
    await db.query(
      `SELECT COALESCE(SUM(amount_minor), 0) AS total, COUNT(*) AS count
       FROM income WHERE income_date >= ? AND income_date < ?`,
      [from, to],
    )
  ).values[0];
  // Lines, not expense rows: receipts contribute their items per category.
  const byCategory = (
    await db.query(
      `SELECT c.id AS categoryId, c.name AS category, SUM(l.amount_minor) AS total
     FROM expense_lines l JOIN categories c ON c.id = l.category_id
     WHERE l.expense_date >= ? AND l.expense_date < ?
     GROUP BY c.id ORDER BY total DESC`,
      [from, to],
    )
  ).values;
  return {
    total: total.total,
    count: total.count,
    income: income.total,
    incomeCount: income.count,
    net: income.total - total.total,
    byCategory,
  };
}

function addPresetInSet(set, i, p) {
  if (!p.label?.trim()) throw new Error("Preset name is required.");
  if (
    p.unitPriceMinor != null &&
    (!Number.isSafeInteger(p.unitPriceMinor) ||
      p.unitPriceMinor <= 0 ||
      p.unitPriceMinor > MAX_AMOUNT_MINOR)
  )
    throw new Error("Price must be greater than zero.");
  if (!Number.isInteger(p.quantityMilli) || p.quantityMilli <= 0)
    throw new Error("Quantity must be greater than zero.");
  set.push({
    statement: `INSERT INTO presets
      (label, category_id, unit_price_minor, quantity_milli, position)
      VALUES (?, ?, ?, ?, ?)`,
    values: [
      p.label.trim(),
      p.categoryId,
      p.unitPriceMinor ?? null,
      p.quantityMilli,
      Number.isInteger(p.position) ? p.position : i,
    ],
  });
}

function clampMonthlyDate(year, month, day) {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (n) => String(n).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(Math.min(day, last))}`;
}

function addRecurringDate(current, frequency, anchorDate) {
  if (frequency === "weekly") {
    const d = new Date(current + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + 7);
    return d.toISOString().slice(0, 10);
  }
  if (frequency === "yearly") {
    const d = new Date(current + "T00:00:00Z");
    d.setUTCFullYear(d.getUTCFullYear() + 1);
    return d.toISOString().slice(0, 10);
  }
  const [y, m] = current.split("-").map(Number);
  const anchorDay = Number(anchorDate.slice(-2));
  const next = new Date(Date.UTC(y, m, 1));
  return clampMonthlyDate(next.getUTCFullYear(), next.getUTCMonth() + 1, anchorDay);
}

function validateRecurring(r) {
  if (!r.title?.trim()) throw new Error("Title is required.");
  if (!["expense", "income"].includes(r.kind))
    throw new Error("Choose a recurring type.");
  if (!["auto", "ask"].includes(r.mode)) throw new Error("Choose an auto or ask mode.");
  if (!["weekly", "monthly", "yearly"].includes(r.frequency))
    throw new Error("Choose a frequency.");
  if (!isRealDate(r.anchorDate) || !isRealDate(r.nextDue))
    throw new Error("Date is invalid.");
  if (
    r.mode === "auto" &&
    (!Number.isSafeInteger(r.amountMinor) ||
      r.amountMinor <= 0 ||
      r.amountMinor > MAX_AMOUNT_MINOR)
  )
    throw new Error("Amount must be greater than zero.");
  if (
    r.mode === "ask" &&
    r.defaultAmountMinor != null &&
    (!Number.isSafeInteger(r.defaultAmountMinor) ||
      r.defaultAmountMinor <= 0 ||
      r.defaultAmountMinor > MAX_AMOUNT_MINOR)
  )
    throw new Error("Default amount must be greater than zero.");
  if (r.kind === "expense" && !Number.isInteger(r.categoryId))
    throw new Error("Choose a category.");
  if (r.kind === "income" && !r.source?.trim()) throw new Error("Choose a source.");
  if (!Number.isInteger(r.remindDaysBefore) || r.remindDaysBefore < 0)
    throw new Error("Reminder days are invalid.");
}

export async function listRecurring() {
  return (
    await db.query(
      `SELECT r.id, r.kind, r.title,
              r.amount_minor AS amountMinor,
              r.default_amount_minor AS defaultAmountMinor,
              r.category_id AS categoryId,
              c.name AS category,
              r.source, r.mode, r.frequency,
              r.anchor_date AS anchorDate,
              r.next_due AS nextDue,
              r.remind_days_before AS remindDaysBefore,
              r.active
       FROM recurring r LEFT JOIN categories c ON c.id = r.category_id
       ORDER BY r.active DESC, r.next_due, r.id`,
    )
  ).values;
}

export async function addRecurring(r) {
  validateRecurring(r);
  await db.run(
    `INSERT INTO recurring
      (kind, title, amount_minor, default_amount_minor, category_id, source,
       mode, frequency, anchor_date, next_due, remind_days_before, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      r.kind,
      r.title.trim(),
      r.mode === "auto" ? r.amountMinor : null,
      r.mode === "ask" ? (r.defaultAmountMinor ?? null) : null,
      r.kind === "expense" ? r.categoryId : null,
      r.kind === "income" ? r.source.trim() : null,
      r.mode,
      r.frequency,
      r.anchorDate,
      r.nextDue,
      r.remindDaysBefore,
      r.active === false ? 0 : 1,
    ],
  );
}

export async function updateRecurring(id, r) {
  validateRecurring(r);
  const result = await db.run(
    `UPDATE recurring SET kind = ?, title = ?, amount_minor = ?,
       default_amount_minor = ?, category_id = ?, source = ?, mode = ?, frequency = ?,
       anchor_date = ?, next_due = ?, remind_days_before = ?, active = ?
     WHERE id = ?`,
    [
      r.kind,
      r.title.trim(),
      r.mode === "auto" ? r.amountMinor : null,
      r.mode === "ask" ? (r.defaultAmountMinor ?? null) : null,
      r.kind === "expense" ? r.categoryId : null,
      r.kind === "income" ? r.source.trim() : null,
      r.mode,
      r.frequency,
      r.anchorDate,
      r.nextDue,
      r.remindDaysBefore,
      r.active === false ? 0 : 1,
      id,
    ],
  );
  if (!result.changes?.changes) throw new Error("Recurring item not found.");
}

export async function deleteRecurring(id) {
  await db.run("DELETE FROM recurring WHERE id = ?", [id]);
}

let catchUpPromise = null;
export async function catchUpRecurring(today = todayLocal()) {
  if (catchUpPromise) return catchUpPromise;
  catchUpPromise = (async () => {
    const rows = (
      await db.query(
        `SELECT * FROM recurring
         WHERE active = 1 AND mode = 'auto' AND next_due <= ?`,
        [today],
      )
    ).values;
    let posted = 0;
    for (const r of rows) {
      let due = r.next_due;
      while (due <= today) {
        const set = [];
        if (r.kind === "expense") {
          set.push({
            statement: `INSERT INTO expenses
              (description, amount_minor, category_id, expense_date, kind)
              VALUES (?, ?, ?, ?, 'simple')`,
            values: [r.title, r.amount_minor, r.category_id, due],
          });
        } else {
          set.push({
            statement: `INSERT INTO income
              (description, amount_minor, source, income_date)
              VALUES (?, ?, ?, ?)`,
            values: [r.title, r.amount_minor, r.source, due],
          });
        }
        const next = addRecurringDate(due, r.frequency, r.anchor_date);
        set.push({
          statement: "UPDATE recurring SET next_due = ? WHERE id = ?",
          values: [next, r.id],
        });
        await db.executeSet(set, true);
        posted++;
        due = next;
      }
    }
    return posted;
  })().finally(() => {
    catchUpPromise = null;
  });
  return catchUpPromise;
}

export async function listRecurringDue(today = todayLocal()) {
  const upcoming = addDays(today, 7);
  return (
    await db.query(
      `SELECT r.id, r.kind, r.title,
              r.amount_minor AS amountMinor,
              r.default_amount_minor AS defaultAmountMinor,
              r.category_id AS categoryId,
              c.name AS category, r.source, r.mode, r.frequency,
              r.anchor_date AS anchorDate, r.next_due AS nextDue,
              r.remind_days_before AS remindDaysBefore
       FROM recurring r LEFT JOIN categories c ON c.id = r.category_id
       WHERE r.active = 1 AND r.next_due <= ?
       ORDER BY r.next_due, r.id`,
      [upcoming],
    )
  ).values;
}

export async function skipRecurring(id) {
  const r = (
    await db.query(
      "SELECT frequency, anchor_date AS anchorDate, next_due AS nextDue FROM recurring WHERE id = ?",
      [id],
    )
  ).values?.[0];
  if (!r) throw new Error("Recurring item not found.");
  const next = addRecurringDate(r.nextDue, r.frequency, r.anchorDate);
  await db.run("UPDATE recurring SET next_due = ? WHERE id = ?", [next, id]);
}

export async function postRecurringAsk(id, amountMinor) {
  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor <= 0 ||
    amountMinor > MAX_AMOUNT_MINOR
  )
    throw new Error("Amount must be greater than zero.");
  const r = (
    await db.query(
      `SELECT * FROM recurring WHERE id = ? AND active = 1 AND mode = 'ask'`,
      [id],
    )
  ).values?.[0];
  if (!r) throw new Error("Recurring item not found.");
  const set = [];
  if (r.kind === "expense") {
    set.push({
      statement: `INSERT INTO expenses
        (description, amount_minor, category_id, expense_date, kind)
        VALUES (?, ?, ?, ?, 'simple')`,
      values: [r.title, amountMinor, r.category_id, r.next_due],
    });
  } else {
    set.push({
      statement: `INSERT INTO income
        (description, amount_minor, source, income_date)
        VALUES (?, ?, ?, ?)`,
      values: [r.title, amountMinor, r.source, r.next_due],
    });
  }
  const next = addRecurringDate(r.next_due, r.frequency, r.anchor_date);
  set.push({
    statement: "UPDATE recurring SET next_due = ? WHERE id = ?",
    values: [next, r.id],
  });
  await db.executeSet(set, true);
}

export async function postRecurringEarly(id, paidDate = todayLocal()) {
  if (!isRealDate(paidDate)) throw new Error("Enter a valid payment date.");
  const r = (
    await db.query(
      `SELECT * FROM recurring
       WHERE id = ? AND active = 1 AND mode = 'auto' AND next_due > ?`,
      [id, paidDate],
    )
  ).values?.[0];
  if (!r) throw new Error("Recurring item is not scheduled for early payment.");

  const next = addRecurringDate(r.next_due, r.frequency, r.anchor_date);
  const set = [];
  if (r.kind === "expense") {
    set.push({
      statement: `INSERT INTO expenses
        (description, amount_minor, category_id, expense_date, kind)
        VALUES (?, ?, ?, ?, 'simple')`,
      values: [r.title, r.amount_minor, r.category_id, paidDate],
    });
  } else {
    set.push({
      statement: `INSERT INTO income
        (description, amount_minor, source, income_date)
        VALUES (?, ?, ?, ?)`,
      values: [r.title, r.amount_minor, r.source, paidDate],
    });
  }
  set.push({
    statement: "UPDATE recurring SET next_due = ? WHERE id = ?",
    values: [next, r.id],
  });
  await db.executeSet(set, true);
}

export async function exportAll() {
  const rows = (
    await db.query(
      `SELECT e.id AS id, e.kind, e.description, e.amount_minor AS amountMinor,
              c.name AS category, e.expense_date AS date, e.notes,
              e.created_at AS createdAt
     FROM expenses e JOIN categories c ON c.id = e.category_id ORDER BY e.id`,
    )
  ).values;
  const items = (
    await db.query(
      `SELECT i.expense_id AS expenseId, i.name, c.name AS category,
              i.unit_price_minor AS unitPriceMinor,
              i.quantity_milli AS quantityMilli,
              i.line_total_minor AS lineTotalMinor
     FROM expense_items i JOIN categories c ON c.id = i.category_id
     ORDER BY i.expense_id, i.position`,
    )
  ).values;
  const byExpense = new Map();
  for (const { expenseId, ...it } of items) {
    if (!byExpense.has(expenseId)) byExpense.set(expenseId, []);
    byExpense.get(expenseId).push(it);
  }
  const incomes = (
    await db.query(
      `SELECT id, description, amount_minor AS amountMinor, source,
              income_date AS date, notes,
              created_at AS createdAt
       FROM income ORDER BY id`,
    )
  ).values;
  const presets = await listPresets();
  const recurring = (
    await db.query(
      `SELECT r.id, r.kind, r.title, r.amount_minor AS amountMinor,
              r.default_amount_minor AS defaultAmountMinor,
              c.name AS category, r.source, r.mode, r.frequency,
              r.anchor_date AS anchorDate, r.next_due AS nextDue,
              r.remind_days_before AS remindDaysBefore, r.active
       FROM recurring r LEFT JOIN categories c ON c.id = r.category_id
       ORDER BY r.id`,
    )
  ).values;
  return {
    app: "penny",
    version: 6,
    currency: CURRENCY.code,
    exportedAt: new Date().toISOString(),
    expenses: rows.map(({ id, ...x }) =>
      x.kind === "receipt" ? { ...x, items: byExpense.get(id) ?? [] } : x,
    ),
    income: incomes.map((x) => ({
      description: x.description,
      amountMinor: x.amountMinor,
      source: x.source,
      date: x.date,
      notes: x.notes,
      createdAt: x.createdAt,
    })),
    presets: presets.map((p) => ({
      label: p.label,
      category: p.category,
      unitPriceMinor: p.unitPriceMinor,
      quantityMilli: p.quantityMilli,
      position: p.position,
    })),
    recurring: recurring.map((r) => ({
      kind: r.kind,
      title: r.title,
      amountMinor: r.amountMinor,
      defaultAmountMinor: r.defaultAmountMinor,
      category: r.category,
      source: r.source,
      mode: r.mode,
      frequency: r.frequency,
      anchorDate: r.anchorDate,
      nextDue: r.nextDue,
      remindDaysBefore: r.remindDaysBefore,
      active: r.active,
    })),
  };
}

// Replaces all expenses. Everything is validated BEFORE anything is deleted,
// and the writes run in one transaction, so a bad file changes nothing.
// Accepts backup versions 1 through 6.
export async function importAll(data) {
  if (data?.app !== "penny" || !Array.isArray(data.expenses))
    throw new Error("This is not a Penny backup file.");
  const version = Object.hasOwn(data, "version") ? data.version : 1;
  if (!Number.isInteger(version) || version < 1)
    throw new Error("This backup has an invalid version.");
  if (version > 6) throw new Error("This backup was made by a newer version of Penny.");
  if (version >= 3 && !Array.isArray(data.income))
    throw new Error("This backup is missing income data.");
  if (version === 4 && !Array.isArray(data.presets))
    throw new Error("This backup is missing preset data.");
  if (version >= 5 && (!Array.isArray(data.presets) || !Array.isArray(data.recurring)))
    throw new Error("This backup is missing preset or recurring data.");

  const byName = new Map((await listCategories()).map((c) => [c.name, c.id]));
  const set = [
    { statement: "DELETE FROM expense_items", values: [] },
    { statement: "DELETE FROM expenses", values: [] },
    { statement: "DELETE FROM income", values: [] },
    { statement: "DELETE FROM presets", values: [] },
    { statement: "DELETE FROM recurring", values: [] },
  ];

  for (const [i, x] of data.expenses.entries()) {
    const id = i + 1; // explicit ids so items can point at their receipt
    const createdAt =
      x.createdAt ?? new Date().toISOString().slice(0, 19).replace("T", " ");
    try {
      if ((x.kind ?? "simple") === "receipt") {
        const { lines, total, headerCategoryId } = buildReceipt({
          title: x.description,
          date: x.date,
          items: (x.items ?? []).map((it) => ({
            name: it.name,
            categoryId: byName.get(it.category),
            unitPriceMinor: it.unitPriceMinor,
            quantityMilli: it.quantityMilli,
          })),
        });
        if (total !== x.amountMinor) throw new Error("total does not match its items.");
        set.push({
          statement: `INSERT INTO expenses
            (id, description, amount_minor, category_id, expense_date, kind, notes, created_at)
            VALUES (?, ?, ?, ?, ?, 'receipt', ?, ?)`,
          values: [
            id,
            x.description.trim(),
            total,
            headerCategoryId,
            x.date,
            x.notes?.trim() || null,
            createdAt,
          ],
        });
        set.push(...itemInserts(lines, id));
      } else {
        const categoryId = byName.get(x.category);
        validate({
          description: x.description,
          amountMinor: x.amountMinor,
          categoryId,
          date: x.date,
        });
        set.push({
          statement: `INSERT INTO expenses
            (id, description, amount_minor, category_id, expense_date, kind, notes, created_at)
            VALUES (?, ?, ?, ?, ?, 'simple', ?, ?)`,
          values: [
            id,
            x.description.trim(),
            x.amountMinor,
            categoryId,
            x.date,
            x.notes?.trim() || null,
            createdAt,
          ],
        });
      }
    } catch (e) {
      throw new Error(`Row ${i + 1}: ${e.message}`, { cause: e });
    }
  }
  if (version >= 3) {
    for (const [i, x] of data.income.entries()) {
      try {
        validateIncome({
          description: x.description,
          amountMinor: x.amountMinor,
          source: x.source,
          date: x.date,
        });
        set.push({
          statement: `INSERT INTO income
            (description, amount_minor, source, income_date, notes, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
          values: [
            x.description.trim(),
            x.amountMinor,
            x.source.trim(),
            x.date,
            x.notes?.trim() || null,
            x.createdAt ?? new Date().toISOString().slice(0, 19).replace("T", " "),
          ],
        });
      } catch (e) {
        throw new Error(`Income row ${i + 1}: ${e.message}`, { cause: e });
      }
    }
  }
  if (version >= 4) {
    for (const [i, x] of data.presets.entries()) {
      try {
        const categoryId = byName.get(x.category);
        if (!categoryId) throw new Error("category is invalid.");
        addPresetInSet(set, i, {
          label: x.label,
          categoryId,
          unitPriceMinor: x.unitPriceMinor,
          quantityMilli: x.quantityMilli,
          position: x.position,
        });
      } catch (e) {
        throw new Error(`Preset row ${i + 1}: ${e.message}`, { cause: e });
      }
    }
  }
  if (version >= 5) {
    for (const [i, x] of data.recurring.entries()) {
      try {
        const categoryId = x.kind === "expense" ? byName.get(x.category) : null;
        if (x.kind === "expense" && !categoryId) throw new Error("category is invalid.");
        validateRecurring({
          title: x.title,
          kind: x.kind,
          mode: x.mode,
          frequency: x.frequency,
          anchorDate: x.anchorDate,
          nextDue: x.nextDue,
          amountMinor: x.amountMinor,
          defaultAmountMinor: x.defaultAmountMinor,
          categoryId,
          source: x.source,
          remindDaysBefore: x.remindDaysBefore,
        });
        set.push({
          statement: `INSERT INTO recurring
            (kind, title, amount_minor, default_amount_minor, category_id,
             source, mode, frequency, anchor_date, next_due,
             remind_days_before, active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          values: [
            x.kind,
            x.title.trim(),
            x.mode === "auto" ? x.amountMinor : null,
            x.mode === "ask" ? (x.defaultAmountMinor ?? null) : null,
            categoryId,
            x.kind === "income" ? x.source.trim() : null,
            x.mode,
            x.frequency,
            x.anchorDate,
            x.nextDue,
            x.remindDaysBefore,
            x.active === false || x.active === 0 ? 0 : 1,
          ],
        });
      } catch (e) {
        throw new Error(`Recurring row ${i + 1}: ${e.message}`, { cause: e });
      }
    }
  }
  await db.executeSet(set, true);
  return data.expenses.length;
}
