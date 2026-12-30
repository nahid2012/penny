import { useCallback, useEffect, useRef, useState } from "react";
import { addExpense, updateExpense, deleteExpense, listDescriptions } from "../../data/db";
import { formatAmount, parseAmount, todayLocal, lineTotal } from "../../shared/money";
import { CURRENCY } from "../../shared/config";
import { success, warn } from "../../shared/haptics";
import { useModalFocus } from "../../shared/useModalFocus";

export default function ExpenseSheet({
  cats,
  expense,
  prefill,
  onClose,
  onSaved,
  onRegisterBackHandler,
}) {
  const initialAmount = expense
    ? (expense.amountMinor / CURRENCY.minorPerMajor).toFixed(2)
    : prefill?.unitPriceMinor != null
      ? ((lineTotal(prefill.unitPriceMinor, prefill.quantityMilli) ?? 0) /
          CURRENCY.minorPerMajor).toFixed(2)
    : "";
  const initialCategoryId =
    expense?.categoryId ?? prefill?.categoryId ?? cats[0].id;
  const initialDate = expense?.date ?? todayLocal();
  const initialDescription = expense?.description ?? prefill?.label ?? "";
  const [f, setF] = useState(
    expense
      ? {
          description: expense.description,
          amount: initialAmount,
          categoryId: initialCategoryId,
          date: initialDate,
        }
      : {
          description: initialDescription,
          amount: initialAmount,
          categoryId: initialCategoryId,
          date: initialDate,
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
        console.error("Failed to load expense descriptions:", error);
        setSuggestionsError("Saved descriptions are unavailable.");
      });
  }, []);

  const dismiss = useCallback((after) => {
    // play the slide-down, then tell the parent
    setClosing(true);
    setTimeout(after, 200);
  }, []);

  const dirty = expense
    ? f.description !== expense.description ||
      f.amount !== initialAmount ||
      Number(f.categoryId) !== expense.categoryId ||
      f.date !== expense.date
    : prefill
      ? f.description !== initialDescription ||
        f.amount !== initialAmount ||
        Number(f.categoryId) !== initialCategoryId ||
        f.date !== initialDate
      : Boolean(f.description.trim() || f.amount.trim());

  const requestClose = useCallback(() => {
    if (
      dirty &&
      !window.confirm("Discard this expense? Your changes won't be saved.")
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
      categoryId: Number(f.categoryId),
      date: f.date,
    };
    try {
      expense
        ? await updateExpense(expense.id, payload)
        : await addExpense(payload);
      success();
      dismiss(() => onSaved(expense ? "Changes saved" : "Expense added"));
    } catch (err) {
      warn();
      setError(err.message);
      setSaving(false);
    }
  }

  async function remove() {
    if (
      !window.confirm(
        `Delete “${expense.description}” (${formatAmount(expense.amountMinor)})? An Undo option will appear after deletion.`,
      )
    )
      return;
    const deleted = { ...expense };
    setSaving(true);
    try {
      await deleteExpense(expense.id);
      success();
      dismiss(() =>
        onSaved("Expense deleted", () =>
          addExpense({
            description: deleted.description,
            amountMinor: deleted.amountMinor,
            categoryId: deleted.categoryId,
            date: deleted.date,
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
        aria-label={expense ? "Edit expense" : "New expense"}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onSubmit={save}
      >
        <div className="sheet-handle" />
        <h2>{expense ? "Edit expense" : "New expense"}</h2>

        <label className="amount-field">
          <span className="sr-only">Amount</span>
          <span>{CURRENCY.symbol}</span>
          <input
            ref={amountRef}
            autoFocus
            inputMode="decimal"
            aria-invalid={amountInvalid}
            aria-describedby={amountInvalid ? "expense-amount-error" : undefined}
            placeholder="0.00"
            value={f.amount}
            onChange={set("amount")}
          />
          {amountInvalid && (
            <span className="field-error" id="expense-amount-error">
              Enter a valid amount, e.g. 250 or 99.50
            </span>
          )}
        </label>
        <label>
          Description
          <input
            value={f.description}
            onChange={set("description")}
            placeholder="Lunch, rickshaw, …"
            list="expense-description-suggestions"
          />
          <datalist id="expense-description-suggestions">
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
            Category
            <select value={f.categoryId} onChange={set("categoryId")}>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Date
            <input type="date" value={f.date} onChange={set("date")} />
          </label>
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary" type="submit" disabled={saving}>
          {saving ? "Saving…" : expense ? "Save changes" : "Add expense"}
        </button>
        {expense && (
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
