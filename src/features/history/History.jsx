import { useEffect, useState } from "react";
import { listTransactions } from "../../data/db";
import { formatAmount, addDays, formatDate } from "../../shared/money";
import { TransactionRow, Empty } from "../../shared/components";
import { summarizeTransactions } from "./history-summary";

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
  const [retry, setRetry] = useState(0);
  const [queryState, setQueryState] = useState({ key: "", error: "" });
  const queryKey = JSON.stringify([f, version, retry]);
  const invalidRange = f.from && f.to && f.from > f.to;
  const requestPending = !invalidRange && queryState.key !== queryKey;
  const error = queryState.key === queryKey ? queryState.error : "";
  const updateFilters = (next) => {
    setF(next);
    onFiltersChange?.(next);
  };
  const set = (k) => (e) => {
    const value = e.target.value;
    updateFilters({
      ...f,
      [k]: value,
      ...(k === "type" && value === "income" ? { categoryId: "" } : {}),
    });
  };

  useEffect(() => {
    let cancelled = false;
    if (invalidRange) {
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
          setQueryState({ key: queryKey, error: "" });
        }
      })
      .catch((e) => {
        console.error("Failed to load history:", e);
        if (!cancelled) {
          setRows([]);
          setQueryState({ key: queryKey, error: "Could not load history." });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [f, version, retry, invalidRange, queryKey]);

  // shareMinor = the part of each expense that matches the category filter
  // (a receipt only contributes its matching items), so filtered totals add up.
  const visibleRows = invalidRange || requestPending || error ? [] : rows;
  const totals = summarizeTransactions(visibleRows);
  const filtered = f.from || f.to || f.categoryId || f.search || f.type !== "all";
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
      <h2 className="view-heading">History</h2>
      <section className="card filters">
        <label>
          Search
          <input
            type="search"
            placeholder="Titles, items and notes"
            value={f.search}
            onChange={set("search")}
          />
        </label>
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
        <label>
          Category
          <select
            value={f.categoryId}
            onChange={set("categoryId")}
            disabled={f.type === "income"}
          >
            <option value="">All categories</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Transaction type
          <select value={f.type} onChange={set("type")}>
            <option value="all">All</option>
            <option value="expenses">Expenses</option>
            <option value="income">Income</option>
          </select>
        </label>
        {f.type === "income" && (
          <p className="muted">Categories apply to expenses only.</p>
        )}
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

      {error && (
        <button
          type="button"
          className="btn ghost small"
          onClick={() => setRetry((value) => value + 1)}
        >
          Retry
        </button>
      )}

      {requestPending ? (
        <p className="muted" role="status">
          Loading transactions…
        </p>
      ) : (
        !invalidRange &&
        !error && (
          <>
            <section className="history-summary" aria-label="Filtered totals">
              <div className="history-net">
                <span>Net</span>
                <strong>{formatAmount(totals.net)}</strong>
              </div>
              <div className="history-totals">
                <span>
                  Income <strong>{formatAmount(totals.income)}</strong>
                </span>
                <span>
                  Expenses <strong>{formatAmount(totals.expenses)}</strong>
                </span>
                <span>
                  {visibleRows.length} transaction{visibleRows.length === 1 ? "" : "s"}
                </span>
              </div>
              <p className="summary-period">{period}</p>
            </section>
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
                  const dayTotals = summarizeTransactions(rows);
                  return (
                    <section className="card" key={date}>
                      <div className="day-head">
                        <strong>{formatDate(date)}</strong>
                        <span>
                          Income {formatAmount(dayTotals.income)} · Expenses{" "}
                          {formatAmount(dayTotals.expenses)} · Net{" "}
                          {formatAmount(dayTotals.net)}
                        </span>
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
        )
      )}
    </>
  );
}
