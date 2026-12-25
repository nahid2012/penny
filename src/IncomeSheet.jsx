import { useCallback, useEffect, useState } from "react";
import { addIncome, updateIncome, deleteIncome, listDescriptions } from "./db";
import { parseAmount, todayLocal } from "./money";
import { CURRENCY, INCOME_SOURCES } from "./config";
import { success, warn } from "./haptics";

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
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    listDescriptions()
      .then(setSuggestions)
      .catch(() => setSuggestions([]));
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

  async function save(e) {
    e.preventDefault();
    if (saving) return;
    const amountMinor = parseAmount(f.amount);
    if (amountMinor === null) {
      warn();
      return setError("Enter a valid amount, e.g. 250 or 99.50");
    }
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
    const deleted = { ...income };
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
    }
  }

  return (
    <div
      className={`backdrop ${closing ? "closing" : ""}`}
      onClick={requestClose}
    >
      <form
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={income ? "Edit income" : "New income"}
        onClick={(e) => e.stopPropagation()}
        onSubmit={save}
      >
        <div className="sheet-handle" />
        <h2>{income ? "Edit income" : "New income"}</h2>
        <label className="amount-field">
          <span>{CURRENCY.symbol}</span>
          <input
            autoFocus
            inputMode="decimal"
            placeholder="0.00"
            value={f.amount}
            onChange={set("amount")}
          />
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
          {income ? "Save changes" : "Add income"}
        </button>
        {income && (
          <button className="btn danger" type="button" onClick={remove}>
            Delete
          </button>
        )}
        <button className="btn ghost" type="button" onClick={requestClose}>
          Cancel
        </button>
      </form>
    </div>
  );
}
