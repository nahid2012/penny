import { useEffect, useRef, useState } from "react";
import {
  shareBackup,
  restoreFromFile,
  saveBackupToDevice,
  getBackupStatus,
  chooseBackupFolder,
  runAutoBackup,
  parseRestoreFile,
} from "./backup";
import { CURRENCY, INCOME_SOURCES } from "./config";
import {
  addPreset,
  updatePreset,
  deletePreset,
  reorderPresets,
  listPresets,
  listRecurring,
  addRecurring,
  updateRecurring,
  deleteRecurring,
} from "./db";
import { parseAmount, parseQuantity } from "./money";
import { remindersEnabled, enableReminders, disableReminders } from "./notifications";

export default function Settings({ cats = [], presets = [], onChanged }) {
  const fileRef = useRef();
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [backupStatus, setBackupStatus] = useState(null);
  const [backupFolder, setBackupFolder] = useState(null);
  const [remindSharedCopy, setRemindSharedCopy] = useState(true);
  const [presetRows, setPresetRows] = useState(presets);
  const [editingPresetId, setEditingPresetId] = useState(null);
  const [presetForm, setPresetForm] = useState({
    label: "",
    categoryId: cats[0]?.id ?? "",
    price: "",
    quantity: "1",
  });
  const [recurringRows, setRecurringRows] = useState([]);
  const [reminders, setReminders] = useState(false);
  const [editingRecurringId, setEditingRecurringId] = useState(null);
  const [recurringForm, setRecurringForm] = useState({
    kind: "expense",
    title: "",
    amount: "",
    categoryId: cats[0]?.id ?? "",
    source: "Salary",
    mode: "auto",
    frequency: "monthly",
    anchorDate: new Date().toISOString().slice(0, 10),
    nextDue: new Date().toISOString().slice(0, 10),
    remindDaysBefore: 0,
    active: true,
  });

  useEffect(() => {
    listRecurring().then(setRecurringRows).catch(() => setRecurringRows([]));
    remindersEnabled().then(setReminders).catch(() => setReminders(false));
  }, [msg, err]);

  useEffect(() => {
    getBackupStatus()
      .then((status) => {
        setBackupStatus(status);
        setBackupFolder({
          configured: status.backupFolderConfigured,
          location: status.backupFolderConfigured ? "Documents/Penny" : null,
        });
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
      setMsg(`Saved ${result.count} expenses to Documents/Penny: ${result.path}`);
    });

  const chooseDocumentsFolder = () =>
    run(async () => {
      const selected = await chooseBackupFolder();
      if (selected.cancelled) {
        setMsg("Folder selection cancelled.");
        return;
      }
      if (!selected.configured)
        throw new Error("Could not enable Documents/Penny backups.");
      setBackupFolder(selected);
      const result = await runAutoBackup();
      setBackupStatus(await getBackupStatus());
      setMsg(
        result.weeklyRan
          ? "Documents/Penny selected and weekly backup created."
          : "Documents/Penny selected for weekly backups.",
      );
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

  const resetRecurring = () => {
    const today = new Date().toISOString().slice(0, 10);
    setEditingRecurringId(null);
    setRecurringForm({
      kind: "expense",
      title: "",
      amount: "",
      categoryId: cats[0]?.id ?? "",
      source: "Salary",
      mode: "auto",
      frequency: "monthly",
      anchorDate: today,
      nextDue: today,
      remindDaysBefore: 0,
      active: true,
    });
  };

  const saveRecurring = () =>
    run(async () => {
      const amountMinor =
        recurringForm.mode === "auto" ? parseAmount(recurringForm.amount) : null;
      if (recurringForm.mode === "auto" && amountMinor === null)
        throw new Error("Enter a valid recurring amount.");
      const defaultAmountMinor =
        recurringForm.mode === "ask" && recurringForm.amount.trim()
          ? parseAmount(recurringForm.amount)
          : null;
      if (
        recurringForm.mode === "ask" &&
        recurringForm.amount.trim() &&
        defaultAmountMinor === null
      )
        throw new Error("Enter a valid default amount.");
      const payload = {
        kind: recurringForm.kind,
        title: recurringForm.title,
        amountMinor,
        defaultAmountMinor,
        categoryId:
          recurringForm.kind === "expense"
            ? Number(recurringForm.categoryId)
            : null,
        source:
          recurringForm.kind === "income" ? recurringForm.source : null,
        mode: recurringForm.mode,
        frequency: recurringForm.frequency,
        anchorDate: recurringForm.anchorDate,
        nextDue: recurringForm.nextDue,
        remindDaysBefore: Number(recurringForm.remindDaysBefore),
        active: recurringForm.active,
      };
      if (editingRecurringId)
        await updateRecurring(editingRecurringId, payload);
      else await addRecurring(payload);
      setRecurringRows(await listRecurring());
      resetRecurring();
      setMsg(editingRecurringId ? "Recurring item updated." : "Recurring item added.");
      onChanged();
    });

  const editRecurring = (r) => {
    setEditingRecurringId(r.id);
    const amountMinor =
      r.mode === "auto" ? r.amountMinor : r.defaultAmountMinor;
    setRecurringForm({
      kind: r.kind,
      title: r.title,
      amount:
        amountMinor != null
          ? (amountMinor / CURRENCY.minorPerMajor).toFixed(2)
          : "",
      categoryId: r.categoryId ?? cats[0]?.id ?? "",
      source: r.source ?? "Salary",
      mode: r.mode,
      frequency: r.frequency,
      anchorDate: r.anchorDate,
      nextDue: r.nextDue,
      remindDaysBefore: r.remindDaysBefore,
      active: r.active === 1,
    });
  };

  const removeRecurring = (r) =>
    run(async () => {
      if (!window.confirm(`Delete recurring "${r.title}"?`)) return;
      await deleteRecurring(r.id);
      setRecurringRows(await listRecurring());
      if (editingRecurringId === r.id) resetRecurring();
      setMsg("Recurring item deleted.");
      onChanged();
    });

  const toggleReminders = () =>
    run(async () => {
      if (reminders) {
        await disableReminders();
        setReminders(false);
        setMsg("Reminders disabled.");
      } else {
        const granted = await enableReminders();
        setReminders(granted);
        setMsg(granted ? "Reminders enabled." : "Notification permission denied.");
      }
    });

  return (
    <>
      <section className="card">
        <h3>Backup</h3>
        <p className="muted">
          Daily snapshots stay in app-private storage and are deleted if Penny
          is uninstalled. Weekly and device-saved backups use shared
          Documents/Penny after you choose Documents once. If unavailable,
          Penny asks monthly about making a manual backup.
        </p>
        <button className="btn primary" onClick={backup}>
          Share backup
        </button>
        <button className="btn ghost" onClick={chooseDocumentsFolder}>
          {backupFolder?.configured
            ? "Change Documents backup folder"
            : "Choose Documents backup folder"}
        </button>
        <button
          className="btn ghost"
          onClick={saveToDevice}
          disabled={!backupFolder?.configured}
        >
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
            Last manual device backup:{" "}
            {new Date(backupStatus.lastSavedAt).toLocaleString()}
          </p>
        )}
        {backupStatus?.lastDailyAt && (
          <p className="muted">
            Last daily private backup:{" "}
            {new Date(backupStatus.lastDailyAt).toLocaleString()}
          </p>
        )}
        {backupStatus?.lastDailyError && (
          <p className="error" role="alert">
            Daily backup failed: {backupStatus.lastDailyError}
          </p>
        )}
        {backupStatus?.lastWeeklyAt && (
          <p className="muted">
            Last weekly public backup:{" "}
            {new Date(backupStatus.lastWeeklyAt).toLocaleString()}
          </p>
        )}
        {backupStatus?.lastWeeklyError && (
          <p className="error" role="alert">
            Weekly backup unavailable: {backupStatus.lastWeeklyError}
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
        <h3>Recurring</h3>
        <button
          type="button"
          className={reminders ? "btn ghost" : "btn primary"}
          onClick={toggleReminders}
        >
          {reminders ? "Disable reminders" : "Enable reminders"}
        </button>
        <label>
          Title
          <input
            value={recurringForm.title}
            onChange={(e) =>
              setRecurringForm({ ...recurringForm, title: e.target.value })
            }
            placeholder="Rent, internet, electricity…"
          />
        </label>
        <div className="two">
          <label>
            Type
            <select
              value={recurringForm.kind}
              onChange={(e) =>
                setRecurringForm({ ...recurringForm, kind: e.target.value })
              }
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </label>
          <label>
            Mode
            <select
              value={recurringForm.mode}
              onChange={(e) =>
                setRecurringForm({ ...recurringForm, mode: e.target.value })
              }
            >
              <option value="auto">Auto — fixed, post automatically</option>
              <option value="ask">Ask — variable, review each time</option>
            </select>
          </label>
        </div>
        {recurringForm.mode === "ask" && (
          <p className="muted">
            Enter an optional default to prefill the amount when this item is
            due. You can change it before adding each occurrence.
          </p>
        )}
        <label>
          {recurringForm.mode === "auto"
            ? "Fixed amount"
            : "Default amount (optional)"}
          <input
            inputMode="decimal"
            value={recurringForm.amount}
            onChange={(e) =>
              setRecurringForm({ ...recurringForm, amount: e.target.value })
            }
            placeholder="0.00"
          />
        </label>
        {recurringForm.mode === "auto" && (
          <p className="muted">Automatically posted at this amount each time.</p>
        )}
        {recurringForm.kind === "expense" ? (
          <label>
            Category
            <select
              value={recurringForm.categoryId}
              onChange={(e) =>
                setRecurringForm({
                  ...recurringForm,
                  categoryId: e.target.value,
                })
              }
            >
              {cats.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            Source
            <select
              value={recurringForm.source}
              onChange={(e) =>
                setRecurringForm({ ...recurringForm, source: e.target.value })
              }
            >
              {INCOME_SOURCES.map((source) => (
                <option key={source} value={source}>{source}</option>
              ))}
            </select>
          </label>
        )}
        <div className="two">
          <label>
            Frequency
            <select
              value={recurringForm.frequency}
              onChange={(e) =>
                setRecurringForm({
                  ...recurringForm,
                  frequency: e.target.value,
                })
              }
            >
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
          </label>
          <label>
            Next due
            <input
              type="date"
              value={recurringForm.nextDue}
              onChange={(e) =>
                setRecurringForm({
                  ...recurringForm,
                  nextDue: e.target.value,
                  anchorDate: e.target.value,
                })
              }
            />
          </label>
        </div>
        <label>
          Remind days before
          <input
            type="number"
            min="0"
            value={recurringForm.remindDaysBefore}
            onChange={(e) =>
              setRecurringForm({
                ...recurringForm,
                remindDaysBefore: e.target.value,
              })
            }
          />
        </label>
        <button className="btn primary" onClick={saveRecurring}>
          {editingRecurringId ? "Save recurring item" : "Add recurring item"}
        </button>
        {editingRecurringId && (
          <button className="btn ghost" onClick={resetRecurring}>
            Cancel edit
          </button>
        )}
        {recurringRows.length > 0 && (
          <ul className="list preset-list">
            {recurringRows.map((r) => (
              <li key={r.id}>
                <div className="preset-row">
                  <button
                    type="button"
                    className="preset-edit"
                    onClick={() => editRecurring(r)}
                  >
                    {r.title} · {r.nextDue}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Delete recurring item"
                    onClick={() => removeRecurring(r)}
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
