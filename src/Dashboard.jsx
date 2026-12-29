import { useEffect, useRef, useState } from "react";
import {
  monthSummary,
  listTransactions,
  listRecurringDue,
  postRecurringAsk,
  postRecurringEarly,
  skipRecurring,
} from "./db";
import {
  formatAmount,
  monthRange,
  shiftMonth,
  monthLabel,
  todayLocal,
  parseAmount,
} from "./money";
import { TransactionRow, Empty, CategoryIcon } from "./components";
import { useCountUp } from "./useCountUp";
import { CATEGORY_STYLE, CURRENCY } from "./config";
import { tap } from "./haptics";

export default function Dashboard({ version, onEdit, onCategory, onChanged }) {
  const [month, setMonth] = useState(() => todayLocal().slice(0, 7));
  const [s, setS] = useState(null);
  const [recent, setRecent] = useState([]);
  const [summaryError, setSummaryError] = useState("");
  const [recentError, setRecentError] = useState("");
  const [due, setDue] = useState([]);
  const [dueAmounts, setDueAmounts] = useState({});
  const [recurringError, setRecurringError] = useState("");
  const [payingEarlyId, setPayingEarlyId] = useState(null);
  const [previousSummary, setPreviousSummary] = useState(null);
  const previousMonth = useRef(month);

  const animatedTotal = useCountUp(s?.net ?? 0);

  useEffect(() => {
    let cancelled = false;

    const monthChanged = previousMonth.current !== month;
    previousMonth.current = month;
    if (monthChanged) {
      setS(null);
      setRecent([]);
      setSummaryError("");
      setRecentError("");
    }

    const { from, to } = monthRange(month);

    monthSummary(month)
      .then((summary) => {
        if (!cancelled) {
          setS(summary);
          setSummaryError("");
        }
      })
      .catch((error) => {
        console.error("Failed to load monthly summary:", error);
        if (!cancelled) setSummaryError("Could not load this month's summary.");
      });
    monthSummary(shiftMonth(month, -1))
      .then((summary) => {
        if (!cancelled) setPreviousSummary(summary);
      })
      .catch(() => {
        if (!cancelled) setPreviousSummary(null);
      });

    listTransactions({ from, to, limit: 5 })
      .then((expenses) => {
        if (!cancelled) {
          setRecent(expenses);
          setRecentError("");
        }
      })
      .catch((error) => {
        console.error("Failed to load recent expenses:", error);
        if (!cancelled) setRecentError("Could not load recent expenses.");
      });
    listRecurringDue()
      .then((rows) => {
        if (!cancelled) {
          setDue(rows);
          setDueAmounts((current) => {
            const next = { ...current };
            for (const item of rows) {
              if (next[item.id] === undefined && item.defaultAmountMinor != null)
                next[item.id] = (
                  item.defaultAmountMinor / CURRENCY.minorPerMajor
                ).toFixed(2);
            }
            return next;
          });
        }
      })
      .catch((error) => {
        console.error("Failed to load recurring items:", error);
      });

    return () => {
      cancelled = true;
    };
  }, [month, version]);

  const changeMonth = (delta) => {
    tap();
    setMonth((current) => shiftMonth(current, delta));
  };

  const postDue = async (item) => {
    const amountMinor = parseAmount(dueAmounts[item.id] ?? "");
    if (amountMinor === null) return;
    await postRecurringAsk(item.id, amountMinor);
    setDue((rows) => rows.filter((r) => r.id !== item.id));
  };

  const skipDue = async (item) => {
    await skipRecurring(item.id);
    setDue((rows) => rows.filter((r) => r.id !== item.id));
  };

  const payEarly = async (item) => {
    setRecurringError("");
    setPayingEarlyId(item.id);
    try {
      await postRecurringEarly(item.id);
      onChanged?.();
    } catch (error) {
      console.error("Failed to record early recurring payment:", error);
      setRecurringError(error.message || "Could not record the payment.");
    } finally {
      setPayingEarlyId(null);
    }
  };

  return (
    <>
      <div className="month-nav">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => changeMonth(-1)}
        >
          ‹
        </button>

        <input
          type="month"
          aria-label="Select month"
          value={month}
          onChange={(e) => {
            if (e.target.value) setMonth(e.target.value);
          }}
        />

        <button
          type="button"
          aria-label="Next month"
          onClick={() => changeMonth(1)}
        >
          ›
        </button>
      </div>

      {summaryError && (
        <p className="error" role="alert">
          {summaryError}
        </p>
      )}

      {s && (
        <div key={month} className="view">
          <section className="hero">
            <span className="hero-label">Net in {monthLabel(month)}</span>

            <span className="hero-amount">{formatAmount(animatedTotal)}</span>

            <span className="hero-sub">
              Income {formatAmount(s.income)} · Spent {formatAmount(s.total)}
              {previousSummary &&
                ` · Net ${formatAmount(s.net - previousSummary.net)} vs last month`}
            </span>
          </section>

          {due.length > 0 && (
            <section className="card">
              <h3>Due and upcoming</h3>
              {recurringError && (
                <p className="error" role="alert">
                  {recurringError}
                </p>
              )}
              {due.map((item) => (
                <div className="due-row" key={item.id}>
                  <div className="due-head">
                    <strong>{item.title}</strong>
                    <span className="muted">{item.nextDue}</span>
                  </div>
                  {item.mode === "ask" ? (
                    <>
                      <p className="muted">Variable · review each time</p>
                      <div className="due-actions">
                        <input
                          inputMode="decimal"
                          aria-label={`Amount for ${item.title}`}
                          placeholder="Amount"
                          value={dueAmounts[item.id] ?? ""}
                          onChange={(e) =>
                            setDueAmounts({
                              ...dueAmounts,
                              [item.id]: e.target.value,
                            })
                          }
                        />
                        <button
                          type="button"
                          className="btn primary small"
                          onClick={() => postDue(item)}
                        >
                          Add
                        </button>
                        <button
                          type="button"
                          className="btn ghost small"
                          onClick={() => skipDue(item)}
                        >
                          Skip
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="muted">Fixed · posts automatically</p>
                      <p className="muted">
                        {item.amountMinor != null
                          ? formatAmount(item.amountMinor)
                          : "Upcoming"}
                      </p>
                      {item.nextDue > todayLocal() && (
                        <button
                          type="button"
                          className="btn ghost small"
                          disabled={payingEarlyId === item.id}
                          onClick={() => payEarly(item)}
                        >
                          {payingEarlyId === item.id
                            ? "Recording…"
                            : "Record paid today"}
                        </button>
                      )}
                    </>
                  )}
                </div>
              ))}
            </section>
          )}

          {s.count === 0 && s.incomeCount === 0 ? (
            <Empty
              title="Nothing recorded this month"
              hint="Tap + to add income or an expense, or use ‹ › to look at another month."
            />
          ) : (
            <>
              {s.byCategory.length > 0 && (
                <section className="card">
                  <h3>By category</h3>

                  {s.byCategory.map((c) => {
                  const style =
                    CATEGORY_STYLE[c.category] ?? CATEGORY_STYLE.Other;

                  const percentage =
                    s.total > 0
                      ? Math.min(100, Math.max(0, (c.total / s.total) * 100))
                      : 0;

                  return (
                    <div
                      className="bar-row"
                      key={c.category}
                      style={{ "--h": style.hue }}
                      role="button"
                      tabIndex={0}
                      onClick={() => onCategory?.(c.categoryId, month)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          onCategory?.(c.categoryId, month);
                        }
                      }}
                    >
                      <div className="bar-head">
                        <span className="bar-name">
                          <CategoryIcon name={c.category} />
                          {c.category}
                        </span>

                        <span>{formatAmount(c.total)}</span>
                      </div>

                      <div className="bar">
                        <div style={{ width: `${percentage}%` }} />
                      </div>
                    </div>
                  );
                  })}
                </section>
              )}

              <section className="card">
                <h3>Recent</h3>

                {recent.length > 0 ? (
                  <ul className="list">
                    {recent.map((x, i) => (
                      <TransactionRow
                        key={`${x.type}-${x.id}`}
                        x={x}
                        i={i}
                        onClick={onEdit}
                      />
                    ))}
                  </ul>
                ) : (
                  <p>{recentError || "No recent expenses found."}</p>
                )}
              </section>
            </>
          )}
        </div>
      )}
    </>
  );
}
