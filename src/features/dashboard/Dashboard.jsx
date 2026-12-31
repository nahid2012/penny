import { useEffect, useRef, useState } from "react";
import {
  monthSummary,
  hasTransactions,
  listTransactions,
  listRecurringDue,
  postRecurringAsk,
  postRecurringEarly,
  skipRecurring,
} from "../../data/db";
import {
  formatAmount,
  monthRange,
  shiftMonth,
  monthLabel,
  todayLocal,
  parseAmount,
} from "../../shared/money";
import { TransactionRow, Empty, CategoryIcon } from "../../shared/components";
import { useCountUp } from "../../shared/useCountUp";
import { CATEGORY_STYLE, CURRENCY } from "../../shared/config";
import { tap } from "../../shared/haptics";
import "./dashboard.css";

export default function Dashboard({
  version,
  onEdit,
  onCategory,
  onChanged,
  onAdd,
  onRecover,
}) {
  const [month, setMonth] = useState(() => todayLocal().slice(0, 7));
  const [s, setS] = useState(null);
  const [summaryFor, setSummaryFor] = useState({ month: "", version: -1 });
  const [summaryRetry, setSummaryRetry] = useState(0);
  const [recent, setRecent] = useState([]);
  const [recentFor, setRecentFor] = useState({ month: "", version: -1 });
  const [recentRetry, setRecentRetry] = useState(0);
  const [summaryError, setSummaryError] = useState("");
  const [recentError, setRecentError] = useState("");
  const [due, setDue] = useState([]);
  const [dueLoading, setDueLoading] = useState(true);
  const [dueError, setDueError] = useState("");
  const [dueRetry, setDueRetry] = useState(0);
  const [dueAmounts, setDueAmounts] = useState({});
  const [dueAmountErrors, setDueAmountErrors] = useState({});
  const [recurringError, setRecurringError] = useState("");
  const [recurringMessage, setRecurringMessage] = useState("");
  const [dueActionId, setDueActionId] = useState(null);
  const [payingEarlyId, setPayingEarlyId] = useState(null);
  const [previousSummary, setPreviousSummary] = useState(null);
  const [previousSummaryError, setPreviousSummaryError] = useState("");
  const [transactionCheck, setTransactionCheck] = useState({
    version: -1,
    hasAny: null,
    error: "",
  });
  const [transactionCheckRetry, setTransactionCheckRetry] = useState(0);
  const previousMonth = useRef(month);
  const currentTransactionCheck =
    transactionCheck.version === version ? transactionCheck : { hasAny: null, error: "" };

  const currentSummary =
    summaryFor.month === month && summaryFor.version === version ? s : null;
  const animatedTotal = useCountUp(currentSummary?.net ?? 0);

  useEffect(() => {
    let cancelled = false;

    const monthChanged = previousMonth.current !== month;
    previousMonth.current = month;
    if (monthChanged) {
      setS(null);
      setRecent([]);
      setSummaryError("");
      setRecentError("");
      setPreviousSummaryError("");
    }

    const { from, to } = monthRange(month);

    monthSummary(month)
      .then((summary) => {
        if (!cancelled) {
          setS(summary);
          setSummaryFor({ month, version });
          setSummaryError("");
        }
      })
      .catch((error) => {
        console.error("Failed to load monthly summary:", error);
        if (!cancelled) setSummaryError("Could not load this month's summary.");
      });
    monthSummary(shiftMonth(month, -1))
      .then((summary) => {
        if (!cancelled) {
          setPreviousSummary(summary);
          setPreviousSummaryError("");
        }
      })
      .catch((error) => {
        console.error("Failed to load previous month's summary:", error);
        if (!cancelled) {
          setPreviousSummary(null);
          setPreviousSummaryError("Last month's comparison is unavailable.");
        }
      });

    listTransactions({ from, to, limit: 5 })
      .then((expenses) => {
        if (!cancelled) {
          setRecent(expenses);
          setRecentFor({ month, version });
          setRecentError("");
        }
      })
      .catch((error) => {
        console.error("Failed to load recent expenses:", error);
        if (!cancelled) {
          setRecentFor({ month, version });
          setRecentError("Could not load recent transactions.");
        }
      });
    listRecurringDue()
      .then((rows) => {
        if (!cancelled) {
          setDue(rows);
          setDueError("");
          setDueLoading(false);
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
        if (!cancelled) {
          setDueError("Could not load recurring items.");
          setDueLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [month, version, dueRetry, summaryRetry, recentRetry]);

  useEffect(() => {
    let cancelled = false;
    hasTransactions()
      .then((hasAny) => {
        if (!cancelled) setTransactionCheck({ version, hasAny, error: "" });
      })
      .catch((error) => {
        console.error("Failed to check for saved transactions:", error);
        if (!cancelled) {
          setTransactionCheck({
            version,
            hasAny: null,
            error: "Could not check for saved transactions.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [version, transactionCheckRetry]);

  const changeMonth = (delta) => {
    tap();
    setMonth((current) => shiftMonth(current, delta));
  };

  const postDue = async (item) => {
    const amountMinor = parseAmount(dueAmounts[item.id] ?? "");
    if (amountMinor === null) {
      setDueAmountErrors((errors) => ({
        ...errors,
        [item.id]: "Enter a valid amount greater than zero.",
      }));
      return;
    }
    setRecurringError("");
    setRecurringMessage("");
    setDueAmountErrors((errors) => ({ ...errors, [item.id]: "" }));
    setDueActionId(item.id);
    setDueLoading(true);
    try {
      await postRecurringAsk(item.id, amountMinor);
      setRecurringMessage(`${item.title} added.`);
      onChanged?.();
    } catch (error) {
      console.error("Failed to add recurring item:", error);
      setRecurringError(error.message || "Could not add this recurring item.");
      setDueLoading(false);
    } finally {
      setDueActionId(null);
    }
  };

  const skipDue = async (item) => {
    setRecurringError("");
    setRecurringMessage("");
    setDueActionId(item.id);
    setDueLoading(true);
    try {
      await skipRecurring(item.id);
      setRecurringMessage(`${item.title} skipped.`);
      onChanged?.();
    } catch (error) {
      console.error("Failed to skip recurring item:", error);
      setRecurringError(error.message || "Could not skip this recurring item.");
      setDueLoading(false);
    } finally {
      setDueActionId(null);
    }
  };

  const payEarly = async (item) => {
    setRecurringError("");
    setRecurringMessage("");
    setPayingEarlyId(item.id);
    setDueLoading(true);
    try {
      await postRecurringEarly(item.id);
      setRecurringMessage(`${item.title} recorded as paid today.`);
      onChanged?.();
    } catch (error) {
      console.error("Failed to record early recurring payment:", error);
      setRecurringError(error.message || "Could not record the payment.");
      setDueLoading(false);
    } finally {
      setPayingEarlyId(null);
    }
  };

  return (
    <>
      <h2 className="view-heading">Overview</h2>
      <div className="month-nav">
        <button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)}>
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

        <button type="button" aria-label="Next month" onClick={() => changeMonth(1)}>
          ›
        </button>
      </div>

      {summaryError && (
        <div>
          <p className="error" role="alert">
            {summaryError}
          </p>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => {
              setSummaryError("");
              setSummaryRetry((retry) => retry + 1);
            }}
          >
            Retry summary
          </button>
        </div>
      )}

      {!currentSummary && !summaryError && (
        <p className="muted" role="status">
          Loading monthly summary…
        </p>
      )}

      {(dueLoading ||
        dueError ||
        recurringError ||
        recurringMessage ||
        due.length > 0) && (
        <section className="card">
          <h3>Overdue and due in the next 7 days</h3>
          {dueLoading && (
            <p className="muted" role="status">
              Loading recurring items…
            </p>
          )}
          {dueError && (
            <div>
              <p className="error" role="alert">
                {dueError}
              </p>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => {
                  setDueError("");
                  setDueLoading(true);
                  setDueRetry((retry) => retry + 1);
                }}
              >
                Retry
              </button>
            </div>
          )}
          {recurringError && (
            <p className="error" role="alert">
              {recurringError}
            </p>
          )}
          {recurringMessage && (
            <p className="ok" role="status">
              {recurringMessage}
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
                    <label className="due-amount">
                      Amount for {item.title}
                      <input
                        inputMode="decimal"
                        aria-invalid={Boolean(dueAmountErrors[item.id])}
                        aria-describedby={
                          dueAmountErrors[item.id] ? `due-error-${item.id}` : undefined
                        }
                        placeholder="Amount"
                        value={dueAmounts[item.id] ?? ""}
                        disabled={dueLoading || dueActionId === item.id}
                        onChange={(e) => {
                          setDueAmounts({
                            ...dueAmounts,
                            [item.id]: e.target.value,
                          });
                          setDueAmountErrors((errors) => ({
                            ...errors,
                            [item.id]: "",
                          }));
                        }}
                      />
                      {dueAmountErrors[item.id] && (
                        <span className="field-error" id={`due-error-${item.id}`}>
                          {dueAmountErrors[item.id]}
                        </span>
                      )}
                    </label>
                    <button
                      type="button"
                      className="btn primary small"
                      disabled={dueLoading || dueActionId === item.id}
                      onClick={() => postDue(item)}
                    >
                      {dueActionId === item.id ? "Adding…" : "Add"}
                    </button>
                    <button
                      type="button"
                      className="btn ghost small"
                      disabled={dueLoading || dueActionId === item.id}
                      onClick={() => skipDue(item)}
                    >
                      {dueActionId === item.id ? "Working…" : "Skip"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="muted">
                    Fixed · posts automatically when Penny opens or resumes after the due
                    date. It does not run while the app is closed.
                  </p>
                  <p className="muted">
                    {item.amountMinor != null
                      ? formatAmount(item.amountMinor)
                      : "Upcoming"}
                  </p>
                  {item.nextDue > todayLocal() && (
                    <button
                      type="button"
                      className="btn ghost small"
                      disabled={payingEarlyId === item.id || dueLoading}
                      onClick={() => payEarly(item)}
                    >
                      {payingEarlyId === item.id ? "Recording…" : "Record paid today"}
                    </button>
                  )}
                </>
              )}
            </div>
          ))}
        </section>
      )}

      {currentSummary && (
        <div key={month} className="view">
          <section className="hero">
            <span className="hero-label">Net in {monthLabel(month)}</span>

            <span className="hero-amount">{formatAmount(animatedTotal)}</span>

            <span className="hero-sub">
              Income {formatAmount(currentSummary.income)} · Spent{" "}
              {formatAmount(currentSummary.total)}
            </span>
            {previousSummary && (
              <span className="hero-sub">
                Net change vs last month:{" "}
                {currentSummary.net > previousSummary.net ? "+" : ""}
                {formatAmount(currentSummary.net - previousSummary.net)}
              </span>
            )}
            {previousSummaryError && (
              <span className="hero-sub" role="status">
                {previousSummaryError}
              </span>
            )}
          </section>

          {currentSummary.count === 0 && currentSummary.incomeCount === 0 ? (
            <>
              <Empty
                title="Nothing recorded this month"
                hint={
                  currentTransactionCheck.hasAny === false
                    ? "Add an expense, itemized receipt, or income to get started."
                    : "Use ‹ › to look at another month, or tap + to add a transaction."
                }
              />
              {currentTransactionCheck.hasAny === false && (
                <div className="first-run-actions">
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => {
                      tap();
                      onAdd?.();
                    }}
                  >
                    Add first transaction
                  </button>
                  <p className="muted">
                    Penny works offline. Your data is stored on this device.
                  </p>
                  <button
                    type="button"
                    className="recovery-link"
                    onClick={() => onRecover?.()}
                  >
                    Used Penny before? Check for a backup
                  </button>
                </div>
              )}
              {currentTransactionCheck.error && (
                <div>
                  <p className="error" role="alert">
                    {currentTransactionCheck.error}
                  </p>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => setTransactionCheckRetry((retry) => retry + 1)}
                  >
                    Retry
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              {currentSummary.byCategory.length > 0 && (
                <section className="card">
                  <h3>By category</h3>
                  <p className="muted">Tap a category to see matching transactions.</p>

                  {currentSummary.byCategory.map((c) => {
                    const style = CATEGORY_STYLE[c.category] ?? CATEGORY_STYLE.Other;

                    const percentage =
                      currentSummary.total > 0
                        ? Math.min(
                            100,
                            Math.max(0, (c.total / currentSummary.total) * 100),
                          )
                        : 0;

                    return (
                      <button
                        type="button"
                        className="bar-row category-button"
                        key={c.category}
                        style={{ "--h": style.hue }}
                        onClick={() => onCategory?.(c.categoryId, month)}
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
                      </button>
                    );
                  })}
                </section>
              )}

              <section className="card">
                <h3>Recent</h3>

                {recentFor.month !== month || recentFor.version !== version ? (
                  <p className="muted" role="status">
                    Loading recent transactions…
                  </p>
                ) : recentError ? (
                  <>
                    <p className="error" role="alert">
                      {recentError}
                    </p>
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => setRecentRetry((retry) => retry + 1)}
                    >
                      Retry
                    </button>
                  </>
                ) : recent.length > 0 ? (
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
                  <p>No transactions this month.</p>
                )}
              </section>
            </>
          )}
        </div>
      )}
    </>
  );
}
