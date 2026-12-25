import { useEffect, useRef, useState } from "react";
import {
  shareBackup,
  restoreFromFile,
  saveBackupToDevice,
  getBackupStatus,
  parseRestoreFile,
} from "./backup";
import { CURRENCY } from "./config";
import {
  addPreset,
  updatePreset,
  deletePreset,
  reorderPresets,
  listPresets,
} from "./db";
import { parseAmount, parseQuantity } from "./money";

export default function Settings({ cats = [], presets = [], onChanged }) {
  const fileRef = useRef();
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [backupStatus, setBackupStatus] = useState(null);
  const [remindSharedCopy, setRemindSharedCopy] = useState(true);
  const [presetRows, setPresetRows] = useState(presets);
  const [editingPresetId, setEditingPresetId] = useState(null);
  const [presetForm, setPresetForm] = useState({
    label: "",
    categoryId: cats[0]?.id ?? "",
    price: "",
    quantity: "1",
  });

  useEffect(() => {
    getBackupStatus()
      .then((status) => {
        setBackupStatus(status);
        setRemindSharedCopy(
          !status.lastShared ||
            Date.now() - new Date(status.lastShared).getTime() >
              14 * 24 * 60 * 60 * 1000,
        );
      })
      .catch(() => setBackupStatus(null));
  }, [msg, err]);

  async function run(fn) {
    setMsg("");
    setErr("");
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    }
  }

  const backup = () =>
    run(async () => {
      const count = await shareBackup();
      setMsg(
        count === null
          ? "Backup cancelled."
          : `Backed up ${count} expenses.`,
      );
    });

  const saveToDevice = () =>
    run(async () => {
      const result = await saveBackupToDevice();
      setMsg(`Saved ${result.count} expenses to Documents: ${result.path}`);
    });

  const restore = (e) =>
    run(async () => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      const { data, preview } = await parseRestoreFile(file);
      const version = data.version ?? 1;
      const date = preview.exportedAt
        ? new Date(preview.exportedAt).toLocaleString()
        : "Unknown backup date";
      if (
        !window.confirm(
          `${date}\n${preview.expenses} expenses (${preview.receipts} receipts), ${preview.income} income entries.\n` +
            (version === 1 || version === 2
              ? "Restoring replaces ALL current expenses and income. This backup is v1/v2 and will clear income. Continue?"
              : "Restoring replaces ALL current expenses and income with the backup. Continue?"),
        )
      )
        return;
      setMsg(`Restored ${await restoreFromFile(data)} expenses.`);
      onChanged();
    });

  const resetPresetForm = () => {
    setEditingPresetId(null);
    setPresetForm({
      label: "",
      categoryId: cats[0]?.id ?? "",
      price: "",
      quantity: "1",
    });
  };

  const savePreset = () =>
    run(async () => {
      const unitPriceMinor = presetForm.price.trim()
        ? parseAmount(presetForm.price)
        : null;
      if (presetForm.price.trim() && unitPriceMinor === null)
        throw new Error("Enter a valid preset price.");
      const quantityMilli = parseQuantity(presetForm.quantity);
      if (quantityMilli === null)
        throw new Error("Enter a valid preset quantity.");
      const payload = {
        label: presetForm.label,
        categoryId: Number(presetForm.categoryId),
        unitPriceMinor,
        quantityMilli,
      };
      if (editingPresetId)
        await updatePreset(editingPresetId, payload);
      else await addPreset(payload);
      setPresetRows(await listPresets());
      resetPresetForm();
      setMsg(editingPresetId ? "Preset updated." : "Preset added.");
      onChanged();
    });

  const editPreset = (preset) => {
    setEditingPresetId(preset.id);
    setPresetForm({
      label: preset.label,
      categoryId: preset.categoryId,
      price:
        preset.unitPriceMinor != null
          ? (preset.unitPriceMinor / CURRENCY.minorPerMajor).toFixed(2)
          : "",
      quantity: String(preset.quantityMilli / 1000),
    });
  };

  const removePreset = (preset) =>
    run(async () => {
      if (!window.confirm(`Delete preset "${preset.label}"?`)) return;
      await deletePreset(preset.id);
      setPresetRows((rows) => rows.filter((p) => p.id !== preset.id));
      if (editingPresetId === preset.id) resetPresetForm();
      setMsg("Preset deleted.");
      onChanged();
    });

  const movePreset = (index, delta) =>
    run(async () => {
      const next = [...presetRows];
      const target = index + delta;
      if (target < 0 || target >= next.length) return;
      [next[index], next[target]] = [next[target], next[index]];
      await reorderPresets(next.map((p) => p.id));
      setPresetRows(next);
      onChanged();
    });

  return (
    <>
      <section className="card">
        <h3>Backup</h3>
        <p className="muted">
          Your data lives only on this phone. Back up regularly and keep a copy
          somewhere else (Drive, email, another device).
        </p>
        <button className="btn primary" onClick={backup}>
          Share backup
        </button>
        <button className="btn ghost" onClick={saveToDevice}>
          Save to device
        </button>
        <button className="btn ghost" onClick={() => fileRef.current.click()}>
          Restore from file
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={restore}
        />
        {backupStatus?.lastShared && (
          <p className="muted">
            Last shared: {new Date(backupStatus.lastShared).toLocaleString()}
          </p>
        )}
        {backupStatus?.lastSavedAt && (
          <p className="muted">
            Last saved to device:{" "}
            {new Date(backupStatus.lastSavedAt).toLocaleString()}
          </p>
        )}
        {backupStatus?.lastAutoAt && (
          <p className="muted">
            Last auto-backup:{" "}
            {new Date(backupStatus.lastAutoAt).toLocaleString()}
          </p>
        )}
        {backupStatus?.lastAutoError && (
          <p className="error" role="alert">
            Auto-backup failed: {backupStatus.lastAutoError}
          </p>
        )}
        {remindSharedCopy && (
          <p className="muted">
            A shared copy protects data outside this phone. Keep it somewhere
            safe.
          </p>
        )}
        {msg && <p className="ok">{msg}</p>}
        {err && (
          <p className="error" role="alert">
            {err}
          </p>
        )}
      </section>
      <section className="card">
        <h3>Expense presets</h3>
        <label>
          Name
          <input
            value={presetForm.label}
            onChange={(e) =>
              setPresetForm({ ...presetForm, label: e.target.value })
            }
            placeholder="Office rickshaw, both ways"
          />
        </label>
        <div className="two">
          <label>
            Category
            <select
              value={presetForm.categoryId}
              onChange={(e) =>
                setPresetForm({
                  ...presetForm,
                  categoryId: e.target.value,
                })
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
            Fixed price (optional)
            <input
              inputMode="decimal"
              value={presetForm.price}
              onChange={(e) =>
                setPresetForm({ ...presetForm, price: e.target.value })
              }
              placeholder="0.00"
            />
          </label>
        </div>
        <label>
          Quantity
          <input
            inputMode="decimal"
            value={presetForm.quantity}
            onChange={(e) =>
              setPresetForm({ ...presetForm, quantity: e.target.value })
            }
          />
        </label>
        <button className="btn primary" onClick={savePreset}>
          {editingPresetId ? "Save preset" : "Add preset"}
        </button>
        {editingPresetId && (
          <button className="btn ghost" onClick={resetPresetForm}>
            Cancel edit
          </button>
        )}
        {presetRows.length > 0 && (
          <ul className="list preset-list">
            {presetRows.map((preset, index) => (
              <li key={preset.id}>
                <div className="preset-row">
                  <button
                    type="button"
                    className="preset-edit"
                    onClick={() => editPreset(preset)}
                  >
                    {preset.label}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Move preset up"
                    disabled={index === 0}
                    onClick={() => movePreset(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Move preset down"
                    disabled={index === presetRows.length - 1}
                    onClick={() => movePreset(index, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Delete preset"
                    onClick={() => removePreset(preset)}
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card">
        <h3>About</h3>
        <p className="muted">
          Currency: {CURRENCY.code} ({CURRENCY.symbol}). Penny works fully
          offline.
        </p>
      </section>
    </>
  );
}
