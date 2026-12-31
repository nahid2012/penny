import { useCallback, useEffect, useRef, useState } from "react";
import { getReceipt } from "../../data/db";
import { formatAmount, formatQuantity, formatDate } from "../../shared/money";
import { categoryTotals } from "../../domain/receipt";
import { CATEGORY_STYLE } from "../../shared/config";
import { CategoryIcon } from "../../shared/components";
import { useCountUp } from "../../shared/useCountUp";
import { useModalFocus } from "../../shared/useModalFocus";

// Read-only view of a saved receipt. Editing happens in ReceiptEditor.
export default function ReceiptView({ id, onClose, onEdit }) {
  const [retry, setRetry] = useState(0);
  const [loadResult, setLoadResult] = useState(null);
  const requestKey = `${id}:${retry}`;
  const currentResult = loadResult?.requestKey === requestKey ? loadResult : null;
  const loadState = currentResult?.state ?? "loading";
  const loadError = currentResult?.error ?? "";
  const r = currentResult?.receipt ?? null;
  const [closing, setClosing] = useState(false);
  const dialogRef = useRef(null);
  const total = useCountUp(r?.amountMinor ?? 0);

  useEffect(() => {
    let cancelled = false;
    getReceipt(id)
      .then((x) => {
        if (cancelled) return;
        setLoadResult({
          requestKey,
          state: x ? "loaded" : "missing",
          receipt: x,
        });
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Failed to load receipt:", error);
        setLoadResult({
          requestKey,
          state: "error",
          error: error.message || "Could not load this receipt.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [id, requestKey]);

  const dismiss = useCallback((after) => {
    setClosing(true);
    setTimeout(after, 200);
  }, []);
  const requestClose = useCallback(() => dismiss(onClose), [dismiss, onClose]);
  useModalFocus(dialogRef, requestClose);

  const groups =
    loadState === "loaded" && r
      ? categoryTotals(r.items).map((g) => ({
          ...g,
          name: r.items.find((i) => i.categoryId === g.categoryId).category,
        }))
      : [];

  return (
    <div
      className={`screen ${closing ? "closing" : ""}`}
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Receipt"
      tabIndex={-1}
    >
      <div className="screen-bar">
        <button className="icon-btn" aria-label="Close" onClick={requestClose}>
          ✕
        </button>
        <h2>Receipt</h2>
        <span />
      </div>

      <div className="screen-body">
        {loadState === "loading" && (
          <p className="muted" role="status">
            Loading receipt…
          </p>
        )}
        {loadState === "missing" && (
          <p className="error" role="alert">
            This receipt no longer exists.
          </p>
        )}
        {loadState === "error" && (
          <>
            <p className="error" role="alert">
              {loadError}
            </p>
            <button
              type="button"
              className="btn ghost"
              onClick={() => setRetry((value) => value + 1)}
            >
              Retry
            </button>
          </>
        )}

        {loadState === "loaded" && r && (
          <>
            <section className="hero">
              <span className="hero-label">{r.title}</span>
              <span className="hero-amount">{formatAmount(total)}</span>
              <span className="hero-sub">
                {formatDate(r.date)} · {r.items.length} item
                {r.items.length === 1 ? "" : "s"}
              </span>
            </section>

            {r.notes && (
              <section className="card">
                <h3>Notes</h3>
                <p className="note-text">{r.notes}</p>
              </section>
            )}

            <section className="card">
              <h3>Items</h3>
              <ul className="list">
                {r.items.map((it) => (
                  <li className="line" key={it.id}>
                    <CategoryIcon name={it.category} />
                    <span className="line-main">
                      <span className="line-name">{it.name}</span>
                      <span className="line-sub">
                        {formatQuantity(it.quantityMilli)} ×{" "}
                        {formatAmount(it.unitPriceMinor)} · {it.category}
                      </span>
                    </span>
                    <span className="line-amount">{formatAmount(it.lineTotalMinor)}</span>
                  </li>
                ))}
              </ul>
            </section>

            {groups.length > 1 && (
              <section className="card">
                <h3>By category</h3>
                {groups.map((g) => {
                  const style = CATEGORY_STYLE[g.name] ?? CATEGORY_STYLE.Other;
                  const pct = Math.min(100, (g.total / r.amountMinor) * 100);
                  return (
                    <div
                      className="bar-row"
                      key={g.categoryId}
                      style={{ "--h": style.hue }}
                    >
                      <div className="bar-head">
                        <span className="bar-name">
                          <CategoryIcon name={g.name} />
                          {g.name}
                        </span>
                        <span>{formatAmount(g.total)}</span>
                      </div>
                      <div className="bar">
                        <div style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </section>
            )}
          </>
        )}
      </div>

      {loadState === "loaded" && r && (
        <div className="screen-foot">
          <button className="btn primary" onClick={() => onEdit(r.id)}>
            Edit receipt
          </button>
        </div>
      )}
    </div>
  );
}
