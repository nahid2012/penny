import { useCallback, useEffect, useRef, useState } from "react";
import { addIncome, updateIncome, deleteIncome, listDescriptions } from "../../data/db";
import { formatAmount, parseAmount, todayLocal } from "../../shared/money";
import { CURRENCY, INCOME_SOURCES } from "../../shared/config";
import { success, warn } from "../../shared/haptics";
import { useModalFocus } from "../../shared/useModalFocus";

export default function IncomeSheet({
  income,
  onClose,
  onSaved,
  onRegisterBackHandler,
}) {
  const initialAmount = income
    ? (income.amountMinor / CURRENCY.minorPerMajor).toFixed(2)
    : "";
  const initialSource = income?.source ?? INCOME_SOURCES[0];
  const initialDate = income?.date ?? todayLocal();
  const [f, setF] = useState(
    income
      ? {
          description: income.description,
          amount: initialAmount,
          source: initialSource,
          date: initialDate,
          notes: income.notes ?? "",
        }
      : {
          description: "",
          amount: "",
          source: initialSource,
          date: initialDate,
          notes: "",
        },
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsError, setSuggestionsError] = useState("");
  const dialogRef = useRef(null);
  const amountRef = useRef(null);
  const [amountInvalid, setAmountInvalid] = useState(false);
  const set = (k) => (e) => {
    setF((current) => ({ ...current, [k]: e.target.value }));
    if (k === "amount") {
      setAmountInvalid(false);
      setError("");
    }
  };

  useEffect(() => {
    listDescriptions()
      .then((items) => {
        setSuggestions(items);
        setSuggestionsError("");
      })
      .catch((error) => {
        console.error("Failed to load income descriptions:", error);
        setSuggestionsError("Saved descriptions are unavailable.");
      });
  }, []);

  const dismiss = useCallback((after) => {
    setClosing(true);
    setTimeout(after, 200);
  }, []);

  const dirty = income
    ? f.description !== income.description ||
      f.amount !== initialAmount ||
      f.source !== income.source ||
      f.date !== income.date ||
      f.notes !== (income.notes ?? "")
    : Boolean(f.description.trim() || f.amount.trim() || f.notes.trim());

  const requestClose = useCallback(() => {
    if (
      dirty &&
      !window.confirm("Discard this income? Your changes won't be saved.")
    )
      return;
    dismiss(onClose);
  }, [dirty, dismiss, onClose]);

  useEffect(
    () => onRegisterBackHandler?.(requestClose),
    [onRegisterBackHandler, requestClose],
  );
  useModalFocus(dialogRef, requestClose);

  async function save(e) {
    e.preventDefault();
    if (saving) return;
    const amountMinor = parseAmount(f.amount);
    if (amountMinor === null) {
      warn();
      setAmountInvalid(true);
      requestAnimationFrame(() => amountRef.current?.focus());
      return setError("Enter a valid amount, e.g. 250 or 99.50");
    }
    setAmountInvalid(false);
    setError("");
    setSaving(true);
    const payload = {
      description: f.description,
      amountMinor,
      source: f.source,
      date: f.date,
      notes: f.notes,
    };
    try {
      income
        ? await updateIncome(income.id, payload)
        : await addIncome(payload);
      success();
      dismiss(() => onSaved(income ? "Changes saved" : "Income added"));
    } catch (err) {
      warn();
      setError(err.message);
      setSaving(false);
    }
  }

  async function remove() {
    if (
      !window.confirm(
        `Delete “${income.description}” (${formatAmount(income.amountMinor)})? An Undo option will appear after deletion.`,
      )
    )
      return;
    const deleted = { ...income };
    setSaving(true);
    try {
      await deleteIncome(income.id);
      success();
      dismiss(() =>
        onSaved("Income deleted", () =>
          addIncome({
            description: deleted.description,
            amountMinor: deleted.amountMinor,
            source: deleted.source,
            date: deleted.date,
            notes: deleted.notes,
          }),
        ),
      );
    } catch (err) {
      warn();
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <div
      className={`backdrop ${closing ? "closing" : ""}`}
      onClick={requestClose}
    >
      <form
        className="sheet"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={income ? "Edit income" : "New income"}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onSubmit={save}
      >
        <div className="sheet-handle" />
        <h2>{income ? "Edit income" : "New income"}</h2>
        <label className="amount-field">
          <span className="sr-only">Amount</span>
          <span>{CURRENCY.symbol}</span>
          <input
            ref={amountRef}
            autoFocus
            inputMode="decimal"
            aria-invalid={amountInvalid}
            aria-describedby={amountInvalid ? "income-amount-error" : undefined}
            placeholder="0.00"
            value={f.amount}
            onChange={set("amount")}
          />
          {amountInvalid && (
            <span className="field-error" id="income-amount-error">
              Enter a valid amount, e.g. 250 or 99.50
            </span>
          )}
        </label>
        <label>
          Description
          <input
            value={f.description}
            onChange={set("description")}
            placeholder="Salary, project payment, gift…"
            list="income-description-suggestions"
          />
          <datalist id="income-description-suggestions">
            {suggestions.map((description) => (
              <option key={description} value={description} />
            ))}
          </datalist>
          {suggestionsError && (
            <span className="muted" role="status">{suggestionsError}</span>
          )}
        </label>
        <div className="two">
          <label>
            Source
            <select value={f.source} onChange={set("source")}>
              {INCOME_SOURCES.map((source) => (
                <option key={source} value={source}>
                  {source}
                </option>
              ))}
            </select>
          </label>
          <label>
            Date
            <input type="date" value={f.date} onChange={set("date")} />
          </label>
        </div>
        <label>
          Notes
          <input value={f.notes} onChange={set("notes")} placeholder="Optional" />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary" type="submit" disabled={saving}>
          {saving ? "Saving…" : income ? "Save changes" : "Add income"}
        </button>
        {income && (
          <button
            className="btn danger"
            type="button"
            onClick={remove}
            disabled={saving}
          >
            {saving ? "Deleting…" : "Delete"}
          </button>
        )}
        <button className="btn ghost" type="button" onClick={requestClose}>
          Cancel
        </button>
      </form>
    </div>
  );
}
