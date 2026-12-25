import { useState } from "react";
import { tap } from "./haptics";

// The "+" button opens this: pick a quick expense or an itemised receipt.
export default function AddChooser({ presets = [], onPick, onClose }) {
  const [closing, setClosing] = useState(false);
  const dismiss = (after) => {
    setClosing(true);
    setTimeout(after, 200);
  };
  const pick = (kind) => {
    tap();
    dismiss(() => onPick(kind));
  };

  return (
    <div
      className={`backdrop ${closing ? "closing" : ""}`}
      onClick={() => dismiss(onClose)}
    >
      <div
        className="sheet"
        role="dialog"
        aria-label="Add"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-handle" />
        <h2>Add</h2>
        <button className="choice" onClick={() => pick("expense")}>
          <span className="icon" style={{ "--h": 160 }} aria-hidden>
            💸
          </span>
          <span className="choice-text">
            <strong>Expense</strong>
            <small>One amount: rent, a payment, a single purchase</small>
          </span>
        </button>
        <button className="choice" onClick={() => pick("receipt")}>
          <span className="icon" style={{ "--h": 215 }} aria-hidden>
            🧾
          </span>
          <span className="choice-text">
            <strong>Receipt</strong>
            <small>Shopping list with items, prices and quantities</small>
          </span>
        </button>
        <button className="choice" onClick={() => pick("income")}>
          <span className="icon" style={{ "--h": 145 }} aria-hidden>
            +
          </span>
          <span className="choice-text">
            <strong>Income</strong>
            <small>Salary, freelance work, gifts or other income</small>
          </span>
        </button>
        {presets.length > 0 && (
          <div className="preset-chips" aria-label="Expense presets">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="preset-chip"
                onClick={() => pick("expense", preset)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}
        <button
          className="btn ghost"
          type="button"
          onClick={() => dismiss(onClose)}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
