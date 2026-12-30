import { useRef, useState } from "react";
import { tap } from "../../shared/haptics";
import { useModalFocus } from "../../shared/useModalFocus";
import { PresetChip } from "../../shared/components";

// The "+" button opens this: pick a quick expense or an itemised receipt.
export default function AddChooser({ presets = [], cats = [], onPick, onClose }) {
  const [closing, setClosing] = useState(false);
  const dialogRef = useRef(null);
  const dismiss = (after) => {
    setClosing(true);
    setTimeout(after, 200);
  };
  const pick = (kind, preset) => {
    tap();
    dismiss(() => onPick(kind, preset));
  };
  const requestClose = () => dismiss(onClose);
  useModalFocus(dialogRef, requestClose);

  return (
    <div
      className={`backdrop ${closing ? "closing" : ""}`}
      onClick={requestClose}
    >
      <div
        className="sheet"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Add"
        tabIndex={-1}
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
          <div className="preset-chips" role="group" aria-label="Expense presets">
            {presets.map((preset) => (
              <PresetChip
                key={preset.id}
                preset={preset}
                cats={cats}
                onClick={() => pick("expense", preset)}
              />
            ))}
          </div>
        )}
        <button
          className="btn ghost"
          type="button"
          onClick={requestClose}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
