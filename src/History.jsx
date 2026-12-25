import { useEffect, useState } from "react";
import { listTransactions } from "./db";
import { formatAmount, addDays, formatDate } from "./money";
import { TransactionRow, Empty } from "./components";

export default function History({
  cats,
  version,
  onEdit,
  initialFilters,
  onFiltersChange,
}) {
  const [f, setF] = useState(
    initialFilters ?? {
      from: "",
      to: "",
      categoryId: "",
      search: "",
      type: "all",
    },
  );
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const updateFilters = (next) => {
    setF(next);
    onFiltersChange?.(next);
  };
  const set = (k) => (e) => updateFilters({ ...f, [k]: e.target.value });

  useEffect(() => {
    let cancelled = false;
    if (f.from && f.to && f.from > f.to) {
      return () => {
        cancelled = true;
      };
    }
    listTransactions({
      from: f.from || undefined,
      to: f.to ? addDays(f.to, 1) : undefined, // "to" is inclusive in the UI
      categoryId: f.categoryId ? Number(f.categoryId) : undefined,
      search: f.search,
      type: f.type,
    })
      .then((r) => {
        if (!cancelled) {
          setRows(r);
          setError("");
        }
      })
      .catch((e) => {
        console.error("Failed to load history:", e);
        if (!cancelled) setError("Could not load history.");
      });
    return () => {
      cancelled = true;
    };
  }, [f, version]);

  // shareMinor = the part of each expense that matches the category filter
  // (a receipt only contributes its matching items), so filtered totals add up.
  const invalidRange = f.from && f.to && f.from > f.to;
  const visibleRows = invalidRange ? [] : rows;
  const total = visibleRows.reduce(
    (sum, x) => sum + (x.type === "income" ? x.amountMinor : x.shareMinor),
    0,
  );
  const filtered =
    f.from || f.to || f.categoryId || f.search || f.type !== "all";
  const period =
    f.from && f.to
      ? `${formatDate(f.from)} → ${formatDate(f.to)}`
      : f.from
        ? `From ${formatDate(f.from)}`
        : f.to
          ? `Through ${formatDate(f.to)}`
          : "All dates";
  const groups = visibleRows.reduce((map, row) => {
    const key = row.date;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
    return map;
  }, new Map());

  return (
    <>
      <section className="card filters">
        <input
          type="search"
          placeholder="Search titles, items and notes"
          value={f.search}
          onChange={set("search")}
        />
        <div className="two">
          <label>
            From
            <input type="date" value={f.from} onChange={set("from")} />
          </label>
          <label>
            To
            <input type="date" value={f.to} onChange={set("to")} />
          </label>
        </div>
        <select value={f.categoryId} onChange={set("categoryId")}>
          <option value="">All categories</option>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select value={f.type} onChange={set("type")}>
          <option value="all">All</option>
          <option value="expenses">Expenses</option>
          <option value="income">Income</option>
        </select>
        {filtered && (
          <button
            className="btn ghost small"
            onClick={() =>
              updateFilters({
                from: "",
                to: "",
                categoryId: "",
                search: "",
                type: "all",
              })
            }
          >
            Clear filters
          </button>
        )}
      </section>

      {(invalidRange || error) && (
        <p className="error" role="alert">
          {invalidRange ? "From date must not be after To date." : error}
        </p>
      )}

      <p className="summary-line">
        <strong>{formatAmount(total)}</strong> · {visibleRows.length}{" "}
        transaction{visibleRows.length === 1 ? "" : "s"} · {period}
      </p>

      {visibleRows.length === 0 ? (
        <Empty
          title={filtered ? "No matches" : "No expenses yet"}
          hint={
            filtered
              ? "Try loosening the filters."
              : "Tap + to record your first expense."
          }
        />
      ) : (
        <div className="day-list">
          {[...groups.entries()].map(([date, rows]) => {
            const dayTotal = rows.reduce(
              (sum, x) =>
                sum +
                (x.type === "income" ? x.amountMinor : x.shareMinor),
              0,
            );
            return (
              <section className="card" key={date}>
                <div className="day-head">
                  <strong>{formatDate(date)}</strong>
                  <span>{formatAmount(dayTotal)}</span>
                </div>
                <ul className="list">
                  {rows.map((x, i) => (
                    <TransactionRow
                      key={`${x.type}-${x.id}`}
                      x={x}
                      i={i}
                      onClick={onEdit}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
