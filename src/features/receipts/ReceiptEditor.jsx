import { useCallback, useEffect, useRef, useState } from "react";
import { addReceipt, updateReceipt, getReceipt, deleteExpense } from "../../data/db";
import {
  formatAmount,
  formatQuantity,
  parseQuantity,
  parseAmount,
  todayLocal,
  QTY_SCALE,
} from "../../shared/money";
import { evaluateReceipt, newItem } from "../../domain/receipt";
import { useCountUp } from "../../shared/useCountUp";
import { CATEGORY_STYLE, CURRENCY } from "../../shared/config";
import { success, warn, tap } from "../../shared/haptics";
import { useModalFocus } from "../../shared/useModalFocus";
import { PresetChip } from "../../shared/components";

// Compare drafts without the React-only `key`, to know if anything changed.
const snapshot = (d) =>
  JSON.stringify({
    ...d,
    items: d.items.map((it) => [it.name, it.categoryId, it.price, it.qty]),
  });

const blank = (cats) => ({
  title: "",
  date: todayLocal(),
  notes: "",
  items: [newItem(cats[0].id)],
});

const toDraft = (r) => ({
  title: r.title,
  date: r.date,
  notes: r.notes ?? "",
  items: r.items.map((it) => ({
    ...newItem(it.categoryId),
    name: it.name,
    price: (it.unitPriceMinor / CURRENCY.minorPerMajor).toFixed(2),
    qty: formatQuantity(it.quantityMilli),
  })),
});

// Full-screen editor for creating or editing a receipt (id = null -> new).
export default function ReceiptEditor({
  cats,
  id,
  presets = [],
  onClose,
  onSaved,
  onRegisterBackHandler,
}) {
  const [state, setState] = useState(() => {
    if (id) return null; // editing: wait for the receipt to load
    const d = blank(cats);
    return { draft: d, base: snapshot(d) };
  });
  const [loadRetry, setLoadRetry] = useState(0);
  const [loadResult, setLoadResult] = useState(null);
  const requestKey = `${id}:${loadRetry}`;
  const currentLoadResult =
    loadResult?.requestKey === requestKey ? loadResult : null;
  const loadError = currentLoadResult?.error ?? "";
  const loadMissing = currentLoadResult?.missing ?? false;
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [focusKey, setFocusKey] = useState(null);
  const bodyRef = useRef(null);
  const dialogRef = useRef(null);

  const draft = state?.draft;
  const ev = draft ? evaluateReceipt(draft) : null;
  const animatedTotal = useCountUp(ev?.totalMinor ?? 0, 350);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    getReceipt(id)
      .then((r) => {
        if (cancelled) return;
        if (!r) {
          setLoadResult({ requestKey, missing: true });
          return;
        }
        const d = toDraft(r);
        setState({ draft: d, base: snapshot(d) });
        setLoadResult({ requestKey });
      })
      .catch((e) => {
        if (cancelled) return;
        console.error("Failed to load receipt for editing:", e);
        setLoadResult({
          requestKey,
          error: e.message || "Could not load this receipt.",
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

  const update = (fn) => setState((s) => ({ ...s, draft: fn(s.draft) }));
  const setField = (k) => (e) => update((d) => ({ ...d, [k]: e.target.value }));
  const setItem = (key, patch) =>
    update((d) => ({
      ...d,
      items: d.items.map((it) => (it.key === key ? { ...it, ...patch } : it)),
    }));

  const addItem = () => {
    tap();
    const last = draft.items[draft.items.length - 1];
    const it = newItem(last?.categoryId ?? cats[0].id); // same category as the last item
    setFocusKey(it.key);
    update((d) => ({ ...d, items: [...d.items, it] }));
  };

  const applyPreset = (preset) => {
    tap();
    const item = {
      ...newItem(preset.categoryId),
      name: preset.label,
      categoryId: preset.categoryId,
      price:
        preset.unitPriceMinor != null
          ? (preset.unitPriceMinor / CURRENCY.minorPerMajor).toFixed(2)
          : "",
      qty: formatQuantity(preset.quantityMilli),
    };
    update((d) => {
      const onlyBlank =
        d.items.length === 1 &&
        !d.items[0].name.trim() &&
        !d.items[0].price.trim();
      return {
        ...d,
        items: onlyBlank ? [item] : [...d.items, item],
      };
    });
  };

  const removeItem = (key) => {
    if (draft.items.length === 1) return;
    tap();
    update((d) => ({ ...d, items: d.items.filter((it) => it.key !== key) }));
  };

  const bump = (it, delta) => {
    const next = (parseQuantity(it.qty) ?? QTY_SCALE) + delta * QTY_SCALE;
    if (next <= 0) return;
    tap();
    setItem(it.key, { qty: formatQuantity(next) });
  };

  const dirty = draft && snapshot(draft) !== state.base;

  const requestClose = useCallback(() => {
    if (
      dirty &&
      !window.confirm("Discard this receipt? Your changes won't be saved.")
    )
      return;
    dismiss(onClose);
  }, [dirty, dismiss, onClose]);

  useEffect(
    () => onRegisterBackHandler?.(requestClose),
    [onRegisterBackHandler, requestClose],
  );
  useModalFocus(dialogRef, requestClose);

  async function save() {
    setShowErrors(true);
    setError("");
    if (!ev.ok) {
      warn();
      setError("Fix the highlighted fields to save.");
      requestAnimationFrame(() => {
        const firstInvalid = bodyRef.current?.querySelector(".bad");
        firstInvalid?.scrollIntoView({
          block: "center",
          behavior: "smooth",
        });
        firstInvalid?.focus();
      });
      return;
    }
    setSaving(true);
    try {
      if (id) await updateReceipt(id, ev.value);
      else await addReceipt(ev.value);
      success();
      dismiss(() => onSaved(id ? "Receipt updated" : "Receipt saved"));
    } catch (err) {
      warn();
      setError(err.message);
      setSaving(false);
    }
  }

  async function remove() {
    if (
      !window.confirm(
        `Delete receipt “${draft.title}”? An Undo option will appear after deletion.`,
      )
    )
      return;
    setSaving(true);
    try {
      const deleted = await getReceipt(id);
      if (!deleted) throw new Error("This receipt no longer exists.");
      await deleteExpense(id);
      success();
      dismiss(() =>
        onSaved("Receipt deleted", () =>
          addReceipt({
            title: deleted.title,
            date: deleted.date,
            notes: deleted.notes,
            items: deleted.items.map((item) => ({
              name: item.name,
              categoryId: item.categoryId,
              unitPriceMinor: item.unitPriceMinor,
              quantityMilli: item.quantityMilli,
            })),
          }),
        ),
      );
    } catch (err) {
      warn();
      setError(err.message);
      setSaving(false);
    }
  }

  const cls = `screen ${closing ? "closing" : ""}`;
  const title = id ? "Edit receipt" : "New receipt";

  if (!draft) {
    return (
      <div
        className={cls}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className="screen-bar">
          <button
            className="icon-btn"
            aria-label="Close"
            onClick={() => dismiss(onClose)}
          >
            ✕
          </button>
          <h2>{title}</h2>
          <span />
        </div>
        <div className="screen-body">
          {loadError ? (
            <>
              <p className="error" role="alert">{loadError}</p>
              <button
                type="button"
                className="btn ghost"
                onClick={() => setLoadRetry((value) => value + 1)}
              >
                Retry
              </button>
            </>
          ) : loadMissing ? (
            <p className="error" role="alert">This receipt no longer exists.</p>
          ) : (
            <p className="muted" role="status">Loading receipt…</p>
          )}
        </div>
      </div>
    );
  }

  const fieldErr = (msg, id) =>
    showErrors && msg && (
      <p className="field-error" id={id}>
        {msg}
      </p>
    );
  const bad = (msg) => (showErrors && msg ? "bad" : "");
  const count = draft.items.length;

  return (
    <div
      className={cls}
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
    >
      <div className="screen-bar">
        <button className="icon-btn" aria-label="Close" onClick={requestClose}>
          ✕
        </button>
        <h2>{title}</h2>
        <span />
      </div>

      <div className="screen-body" ref={bodyRef}>
        <section className="card stack">
          <label>
            Title
            <input
              autoFocus={!id}
              className={bad(ev.errors.title)}
              aria-invalid={Boolean(showErrors && ev.errors.title)}
              aria-describedby={
                showErrors && ev.errors.title ? "receipt-title-error" : undefined
              }
              value={draft.title}
              onChange={setField("title")}
              placeholder="Bazar, Shwapno, pharmacy…"
            />
            {fieldErr(ev.errors.title, "receipt-title-error")}
          </label>
          <label>
            Date
            <input
              type="date"
              className={bad(ev.errors.date)}
              aria-invalid={Boolean(showErrors && ev.errors.date)}
              aria-describedby={
                showErrors && ev.errors.date ? "receipt-date-error" : undefined
              }
              value={draft.date}
              onChange={setField("date")}
            />
            {fieldErr(ev.errors.date, "receipt-date-error")}
          </label>
          <label>
            Notes (optional)
            <textarea
              rows={2}
              value={draft.notes}
              onChange={setField("notes")}
              placeholder="Anything worth remembering"
            />
          </label>
        </section>

        <div className="items-head">
          <h3>Items</h3>
          <span className="muted">
            {count} item{count === 1 ? "" : "s"}
          </span>
        </div>

        {draft.items.map((it, i) => {
          const row = ev.rows[i];
          const style =
            CATEGORY_STYLE[
              cats.find((c) => String(c.id) === String(it.categoryId))?.name
            ] ?? CATEGORY_STYLE.Other;
          const qty = parseQuantity(it.qty);
          const price = parseAmount(it.price);
          return (
            <div
              className="item-card"
              key={it.key}
              style={{ "--h": style.hue }}
            >
              <div className="item-top">
                <input
                  autoFocus={it.key === focusKey}
                  className={bad(row.errors.name)}
                  aria-invalid={Boolean(showErrors && row.errors.name)}
                  aria-describedby={
                    showErrors && row.errors.name
                      ? `receipt-item-name-error-${i}`
                      : undefined
                  }
                  value={it.name}
                  onChange={(e) => setItem(it.key, { name: e.target.value })}
                  placeholder={`Item ${i + 1}, e.g. Rice 5 kg`}
                  aria-label={`Item ${i + 1} name`}
                />
                <button
                  type="button"
                  className="icon-btn remove-btn"
                  aria-label={`Remove item ${i + 1}`}
                  disabled={count === 1}
                  onClick={() => removeItem(it.key)}
                >
                  ✕
                </button>
              </div>
              {fieldErr(row.errors.name, `receipt-item-name-error-${i}`)}

              <div className="item-grid">
                <label className="span2">
                  Category
                  <select
                    value={it.categoryId}
                    onChange={(e) =>
                      setItem(it.key, { categoryId: e.target.value })
                    }
                  >
                    {cats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Price each
                  <input
                    inputMode="decimal"
                    className={bad(row.errors.price)}
                    aria-invalid={Boolean(showErrors && row.errors.price)}
                    aria-describedby={
                      showErrors && row.errors.price
                        ? `receipt-item-price-error-${i}`
                        : undefined
                    }
                    value={it.price}
                    onChange={(e) => setItem(it.key, { price: e.target.value })}
                    placeholder="0.00"
                  />
                  {fieldErr(row.errors.price, `receipt-item-price-error-${i}`)}
                </label>
                <div className="field">
                  Quantity
                  <div className="stepper">
                    <button
                      type="button"
                      aria-label={`Decrease quantity for item ${i + 1}`}
                      onClick={() => bump(it, -1)}
                    >
                      −
                    </button>
                    <input
                      inputMode="decimal"
                      className={bad(row.errors.qty)}
                      aria-invalid={Boolean(showErrors && row.errors.qty)}
                      aria-describedby={
                        showErrors && row.errors.qty
                          ? `receipt-item-quantity-error-${i}`
                          : undefined
                      }
                      value={it.qty}
                      onChange={(e) => setItem(it.key, { qty: e.target.value })}
                      aria-label={`Quantity for item ${i + 1}`}
                    />
                    <button
                      type="button"
                      aria-label={`Increase quantity for item ${i + 1}`}
                      onClick={() => bump(it, 1)}
                    >
                      +
                    </button>
                  </div>
                  {fieldErr(row.errors.qty, `receipt-item-quantity-error-${i}`)}
                </div>
              </div>

              <div className="item-total">
                <span>
                  {qty !== null && price !== null
                    ? `${formatQuantity(qty)} × ${formatAmount(price)}`
                    : "Price × quantity"}
                </span>
                <strong>
                  {row.lineTotalMinor !== null
                    ? formatAmount(row.lineTotalMinor)
                    : "—"}
                </strong>
              </div>
            </div>
          );
        })}

        {presets.length > 0 && (
          <div className="preset-chips" role="group" aria-label="Receipt presets">
            {presets.map((preset) => (
              <PresetChip
                key={preset.id}
                preset={preset}
                cats={cats}
                receipt
                onClick={() => applyPreset(preset)}
              />
            ))}
          </div>
        )}
        <button type="button" className="btn add-item" onClick={addItem}>
          + Add item
        </button>

        {id && (
          <button
            type="button"
            className="btn danger"
            onClick={remove}
            disabled={saving}
          >
            {saving ? "Deleting…" : "Delete receipt"}
          </button>
        )}
      </div>

      <div className="screen-foot">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="foot-total">
          <span className="muted">
            Total · {count} item{count === 1 ? "" : "s"}
          </span>
          <strong>{formatAmount(animatedTotal)}</strong>
        </div>
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : id ? "Save changes" : "Save receipt"}
        </button>
      </div>
    </div>
  );
}
