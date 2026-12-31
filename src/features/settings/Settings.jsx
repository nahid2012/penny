import { useCallback, useEffect, useRef, useState } from "react";
import {
  shareBackup,
  restoreFromFile,
  restoreSafetyBackup,
  getSafetyBackups,
  saveBackupToDevice,
  getBackupStatus,
  parseRestoreFile,
} from "../../services/backup";
import { CURRENCY, INCOME_SOURCES } from "../../shared/config";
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
} from "../../data/db";
import {
  formatAmount,
  isRealDate,
  parseAmount,
  parseQuantity,
  todayLocal,
} from "../../shared/money";
import {
  remindersEnabled,
  enableReminders,
  disableReminders,
} from "../../services/notifications";

export default function Settings({ cats = [], presets = [], onChanged }) {
  const fileRef = useRef();
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [statusSection, setStatusSection] = useState("backup");
  const [busySection, setBusySection] = useState("");
  const [loadErrors, setLoadErrors] = useState({});
  const [recurringLoading, setRecurringLoading] = useState(true);
  const [recurringRetry, setRecurringRetry] = useState(0);
  const [backupStatus, setBackupStatus] = useState(null);
  const [safetyBackups, setSafetyBackups] = useState([]);
  const [safetyBackupError, setSafetyBackupError] = useState("");
  const [restoringSafetyBackup, setRestoringSafetyBackup] = useState(false);
  const [remindSharedCopy, setRemindSharedCopy] = useState(true);
  const [presetRows, setPresetRows] = useState(presets);
  const [editingPresetId, setEditingPresetId] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const recurringEditorRef = useRef(null);
  const recurringHeadingRef = useRef(null);
  const presetEditorRef = useRef(null);
  const presetHeadingRef = useRef(null);
  const recurringTitleRef = useRef(null);
  const recurringAmountRef = useRef(null);
  const recurringDateRef = useRef(null);
  const remindDaysRef = useRef(null);
  const presetNameRef = useRef(null);
  const presetPriceRef = useRef(null);
  const presetQuantityRef = useRef(null);
  const [presetForm, setPresetForm] = useState({
    label: "",
    categoryId: cats[0]?.id ?? "",
    price: "",
    quantity: "1",
  });
  const [recurringRows, setRecurringRows] = useState([]);
  const [reminders, setReminders] = useState(false);
  const [editingRecurringId, setEditingRecurringId] = useState(null);
  const [recurringForm, setRecurringForm] = useState(() => {
    const today = todayLocal();
    return {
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
    };
  });

  useEffect(() => {
    let active = true;
    listRecurring()
      .then((rows) => {
        if (active) {
          setRecurringRows(rows);
          setRecurringLoading(false);
          setLoadErrors((errors) => ({ ...errors, recurring: "" }));
        }
      })
      .catch((error) => {
        console.error("Failed to load recurring settings:", error);
        if (active) {
          setRecurringLoading(false);
          setLoadErrors((errors) => ({
            ...errors,
            recurring: error.message || "Could not load recurring items.",
          }));
        }
      });
    remindersEnabled()
      .then((enabled) => {
        if (active) {
          setReminders(enabled);
          setLoadErrors((errors) => ({ ...errors, reminders: "" }));
        }
      })
      .catch((error) => {
        console.error("Failed to load reminder settings:", error);
        if (active)
          setLoadErrors((errors) => ({
            ...errors,
            reminders: error.message || "Could not load reminder settings.",
          }));
      });
    return () => {
      active = false;
    };
  }, [recurringRetry]);

  useEffect(() => {
    if (editingRecurringId) {
      recurringEditorRef.current?.scrollIntoView({
        block: "start",
        behavior: "smooth",
      });
      recurringHeadingRef.current?.focus({ preventScroll: true });
    }
  }, [editingRecurringId]);

  useEffect(() => {
    if (editingPresetId) {
      presetEditorRef.current?.scrollIntoView({
        block: "start",
        behavior: "smooth",
      });
      presetHeadingRef.current?.focus({ preventScroll: true });
    }
  }, [editingPresetId]);

  const loadSafetyBackups = useCallback(async () => {
    try {
      setSafetyBackups(await getSafetyBackups());
      setSafetyBackupError("");
    } catch (error) {
      setSafetyBackupError(error.message || "Could not load pre-restore backups.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    getSafetyBackups()
      .then((backups) => {
        if (active) {
          setSafetyBackups(backups);
          setSafetyBackupError("");
        }
      })
      .catch((error) => {
        if (active)
          setSafetyBackupError(error.message || "Could not load pre-restore backups.");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    getBackupStatus()
      .then((status) => {
        setBackupStatus(status);
        setLoadErrors((errors) => ({ ...errors, backup: "" }));
        setRemindSharedCopy(
          !status.lastShared ||
            Date.now() - new Date(status.lastShared).getTime() > 14 * 24 * 60 * 60 * 1000,
        );
      })
      .catch((error) => {
        console.error("Failed to load backup status:", error);
        setLoadErrors((errors) => ({
          ...errors,
          backup: error.message || "Could not load backup status.",
        }));
      });
  }, [msg, err]);

  async function run(fn, section = "backup") {
    if (busySection) return;
    setMsg("");
    setErr("");
    setStatusSection(section);
    setBusySection(section);
    try {
      await fn();
    } catch (e) {
      setErr(e.message || "The action could not be completed.");
    } finally {
      setBusySection("");
    }
  }

  const backup = () =>
    run(async () => {
      const count = await shareBackup();
      setMsg(count === null ? "Backup cancelled." : "Shared backup with all Penny data.");
    }, "backup");

  const saveToDevice = () =>
    run(async () => {
      const result = await saveBackupToDevice();
      if (!result) {
        setMsg("Backup cancelled.");
        return;
      }
      setMsg(
        "Saved a backup with all Penny data to the Penny folder in internal storage.",
      );
    }, "backup");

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
      const missingData = [
        ...(version < 3 ? ["income"] : []),
        ...(version < 4 ? ["presets"] : []),
        ...(version < 5 ? ["recurring templates"] : []),
      ];
      const contents =
        `${preview.expenses} expenses (${preview.receipts} receipts), ` +
        `${preview.income} income entries, ${preview.presets} presets, ` +
        `${preview.recurring} recurring templates.`;
      if (
        !window.confirm(
          `${date}\n${contents}\n` +
            "Restoring replaces all current expenses, income, presets, and recurring templates. " +
            (missingData.length
              ? `This older backup has no ${missingData.join(", ")} data; those records will be cleared. `
              : "") +
            "Make sure you have a separate copy of anything important. Continue?",
        )
      )
        return;
      await restoreFromFile(data);
      setMsg("Restored all data included in the selected backup.");
      onChanged();
      loadSafetyBackups();
    }, "backup");

  const restoreSafety = () =>
    run(async () => {
      const name = safetyBackups[0];
      if (!name) throw new Error("No pre-restore backup is available.");
      if (
        !window.confirm(
          `Restore the pre-restore backup ${name}? This replaces all current expenses, income, presets, and recurring templates. Penny will save the current data as another recovery copy first. Continue?`,
        )
      )
        return;
      setRestoringSafetyBackup(true);
      try {
        await restoreSafetyBackup(name);
        setMsg("Restored all data from the pre-restore backup.");
        onChanged();
        await loadSafetyBackups();
      } finally {
        setRestoringSafetyBackup(false);
      }
    }, "backup");

  const resetPresetForm = () => {
    setEditingPresetId(null);
    setFieldErrors({});
    setPresetForm({
      label: "",
      categoryId: cats[0]?.id ?? "",
      price: "",
      quantity: "1",
    });
  };

  const savePreset = () => {
    const errors = {};
    if (!presetForm.label.trim()) errors.presetName = "Enter a name for this preset.";
    const unitPriceMinor = presetForm.price.trim() ? parseAmount(presetForm.price) : null;
    if (presetForm.price.trim() && unitPriceMinor === null)
      errors.presetPrice = "Enter a valid preset price.";
    const quantityMilli = parseQuantity(presetForm.quantity);
    if (quantityMilli === null) errors.presetQuantity = "Enter a valid preset quantity.";
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      requestAnimationFrame(() => {
        const target = errors.presetName
          ? presetNameRef
          : errors.presetPrice
            ? presetPriceRef
            : presetQuantityRef;
        target.current?.focus();
      });
      return;
    }
    return run(async () => {
      const payload = {
        label: presetForm.label,
        categoryId: Number(presetForm.categoryId),
        unitPriceMinor,
        quantityMilli,
      };
      if (editingPresetId) await updatePreset(editingPresetId, payload);
      else await addPreset(payload);
      setPresetRows(await listPresets());
      resetPresetForm();
      setMsg(editingPresetId ? "Preset updated." : "Preset added.");
      onChanged();
    }, "presets");
  };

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
    }, "presets");

  const movePreset = (index, delta) =>
    run(async () => {
      const next = [...presetRows];
      const target = index + delta;
      if (target < 0 || target >= next.length) return;
      [next[index], next[target]] = [next[target], next[index]];
      await reorderPresets(next.map((p) => p.id));
      setPresetRows(next);
      onChanged();
    }, "presets");

  const resetRecurring = () => {
    const today = todayLocal();
    setEditingRecurringId(null);
    setFieldErrors({});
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

  const saveRecurring = () => {
    const errors = {};
    if (!recurringForm.title.trim())
      errors.recurringTitle = "Enter a title for this recurring item.";
    const amountMinor =
      recurringForm.mode === "auto" ? parseAmount(recurringForm.amount) : null;
    if (recurringForm.mode === "auto" && amountMinor === null)
      errors.recurringAmount = "Enter a valid recurring amount.";
    const defaultAmountMinor =
      recurringForm.mode === "ask" && recurringForm.amount.trim()
        ? parseAmount(recurringForm.amount)
        : null;
    if (
      recurringForm.mode === "ask" &&
      recurringForm.amount.trim() &&
      defaultAmountMinor === null
    )
      errors.recurringAmount = "Enter a valid default amount.";
    if (!isRealDate(recurringForm.anchorDate) || !isRealDate(recurringForm.nextDue))
      errors.recurringDate = "Choose a valid next due date.";
    const remindDays = Number(recurringForm.remindDaysBefore);
    if (!Number.isInteger(remindDays) || remindDays < 0)
      errors.remindDays = "Enter zero or a positive whole number of days.";
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      requestAnimationFrame(() => {
        const target = errors.recurringTitle
          ? recurringTitleRef
          : errors.recurringAmount
            ? recurringAmountRef
            : errors.recurringDate
              ? recurringDateRef
              : remindDaysRef;
        target.current?.focus();
      });
      return;
    }
    return run(async () => {
      const payload = {
        kind: recurringForm.kind,
        title: recurringForm.title,
        amountMinor,
        defaultAmountMinor,
        categoryId:
          recurringForm.kind === "expense" ? Number(recurringForm.categoryId) : null,
        source: recurringForm.kind === "income" ? recurringForm.source : null,
        mode: recurringForm.mode,
        frequency: recurringForm.frequency,
        anchorDate: recurringForm.anchorDate,
        nextDue: recurringForm.nextDue,
        remindDaysBefore: remindDays,
        active: recurringForm.active,
      };
      if (editingRecurringId) await updateRecurring(editingRecurringId, payload);
      else await addRecurring(payload);
      setRecurringRows(await listRecurring());
      resetRecurring();
      setMsg(editingRecurringId ? "Recurring item updated." : "Recurring item added.");
      onChanged();
    }, "recurring");
  };

  const editRecurring = (r) => {
    setEditingRecurringId(r.id);
    const amountMinor = r.mode === "auto" ? r.amountMinor : r.defaultAmountMinor;
    setRecurringForm({
      kind: r.kind,
      title: r.title,
      amount:
        amountMinor != null ? (amountMinor / CURRENCY.minorPerMajor).toFixed(2) : "",
      categoryId: r.categoryId ?? cats[0]?.id ?? "",
      source: r.source ?? "Salary",
      mode: r.mode,
      frequency: r.frequency,
      anchorDate: r.anchorDate,
      nextDue: r.nextDue,
      remindDaysBefore: r.remindDaysBefore,
      active: r.active === 1,
    });
    setFieldErrors({});
    setFieldErrors({});
  };

  const removeRecurring = (r) =>
    run(async () => {
      if (!window.confirm(`Delete recurring "${r.title}"?`)) return;
      await deleteRecurring(r.id);
      setRecurringRows(await listRecurring());
      if (editingRecurringId === r.id) resetRecurring();
      setMsg("Recurring item deleted.");
      onChanged();
    }, "recurring");

  const toggleReminders = () =>
    run(async () => {
      if (reminders) {
        await disableReminders();
        setReminders(false);
        setMsg("Reminders disabled.");
      } else {
        const granted = await enableReminders();
        setReminders(granted);
        if (granted) setMsg("Reminders enabled.");
        else setErr("Notification permission denied.");
      }
    }, "recurring");

  const clearFieldError = (key) =>
    setFieldErrors((errors) => {
      if (!errors[key]) return errors;
      const next = { ...errors };
      delete next[key];
      return next;
    });

  return (
    <>
      <h2 className="settings-heading">Settings</h2>
      <nav className="settings-nav" aria-label="Settings sections">
        <a href="#settings-backup">Backup</a>
        <a href="#settings-recurring">Recurring</a>
        <a href="#settings-presets">Expense presets</a>
        <a href="#settings-about">About</a>
      </nav>
      <section className="card" id="settings-backup">
        <h3>Backup</h3>
        {loadErrors.backup && (
          <p className="error" role="alert">
            {loadErrors.backup}
          </p>
        )}
        <p className="muted">
          Backup files include all your Penny data and are not encrypted. Share or save
          them only somewhere you trust.
        </p>
        <p className="muted">
          Share backup opens Android's share sheet. Save to Backup stores a copy in the
          Penny folder in internal storage and asks you to grant access to that folder if
          needed.
        </p>
        {busySection === "backup" && (
          <p className="muted" role="status">
            Working with backup…
          </p>
        )}
        <button className="btn primary" onClick={backup} disabled={Boolean(busySection)}>
          Share backup
        </button>
        <button
          className="btn ghost"
          onClick={saveToDevice}
          disabled={Boolean(busySection)}
        >
          Save to Backup
        </button>
        <details className="backup-details">
          <summary>Backup locations and timing</summary>
          <p className="muted">
            Daily copies stay in Penny's private app storage. Penny keeps the newest
            seven; Android removes them if Penny is uninstalled.
          </p>
          <p className="muted">
            Weekly and manually saved copies go to the Penny folder in internal storage.
            Penny keeps the newest five weekly copies. If the folder is missing, create
            Penny in Files first.
          </p>
          <p className="muted">
            Automatic backups run when Penny opens or resumes, not while it is closed.
          </p>
        </details>
        <button
          className="btn ghost"
          onClick={() => fileRef.current.click()}
          disabled={Boolean(busySection)}
        >
          Restore from file
        </button>
        {safetyBackups.length > 0 && (
          <>
            <p className="muted">
              Pre-restore recovery copy available: {safetyBackups[0]}
            </p>
            <button
              className="btn ghost"
              onClick={restoreSafety}
              disabled={restoringSafetyBackup || Boolean(busySection)}
            >
              {restoringSafetyBackup
                ? "Restoring recovery copy…"
                : "Restore pre-restore backup"}
            </button>
          </>
        )}
        {safetyBackupError && (
          <p className="error" role="alert">
            {safetyBackupError}
          </p>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          disabled={Boolean(busySection)}
          onChange={restore}
        />
        {backupStatus?.lastShared && (
          <p className="muted">
            Last shared: {new Date(backupStatus.lastShared).toLocaleString()}
          </p>
        )}
        {backupStatus && !backupStatus.lastShared && (
          <p className="muted" role="status">
            No shared backup has been recorded yet.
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
        {remindSharedCopy && backupStatus?.lastShared && (
          <p className="muted">
            The last shared copy is more than 14 days old. Consider making a fresh copy to
            protect data outside this phone.
          </p>
        )}
        {statusSection === "backup" && msg && (
          <p className="ok" role="status">
            {msg}
          </p>
        )}
        {statusSection === "backup" && err && (
          <p className="error" role="alert">
            {err}
          </p>
        )}
      </section>
      <section className="card" id="settings-recurring">
        <h3>Recurring</h3>
        {loadErrors.recurring && (
          <div>
            <p className="error" role="alert">
              {loadErrors.recurring}
            </p>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => {
                setLoadErrors((errors) => ({ ...errors, recurring: "" }));
                setRecurringLoading(true);
                setRecurringRetry((value) => value + 1);
              }}
            >
              Retry recurring items
            </button>
          </div>
        )}
        {loadErrors.reminders && (
          <p className="error" role="alert">
            {loadErrors.reminders}
          </p>
        )}
        {busySection === "recurring" && (
          <p className="muted" role="status">
            Working with recurring items…
          </p>
        )}
        {statusSection === "recurring" && msg && (
          <p className="ok" role="status">
            {msg}
          </p>
        )}
        {statusSection === "recurring" && err && (
          <p className="error" role="alert">
            {err}
          </p>
        )}
        <div ref={recurringEditorRef}>
          <h4 ref={recurringHeadingRef} tabIndex={-1}>
            {editingRecurringId
              ? `Editing recurring item: ${recurringForm.title || "Untitled"}`
              : "Add recurring item"}
          </h4>
          <button
            type="button"
            className={reminders ? "btn ghost" : "btn primary"}
            onClick={toggleReminders}
            disabled={Boolean(busySection)}
          >
            {reminders ? "Disable reminders" : "Enable reminders"}
          </button>
          <label>
            Title
            <input
              value={recurringForm.title}
              ref={recurringTitleRef}
              aria-invalid={Boolean(fieldErrors.recurringTitle)}
              aria-describedby={
                fieldErrors.recurringTitle ? "recurring-title-error" : undefined
              }
              onChange={(e) => {
                setRecurringForm({ ...recurringForm, title: e.target.value });
                clearFieldError("recurringTitle");
              }}
              placeholder="Rent, internet, electricity…"
            />
            {fieldErrors.recurringTitle && (
              <span className="field-error" id="recurring-title-error">
                {fieldErrors.recurringTitle}
              </span>
            )}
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
                onChange={(e) => {
                  setRecurringForm({ ...recurringForm, mode: e.target.value });
                  clearFieldError("recurringAmount");
                }}
              >
                <option value="auto">Auto — fixed, post automatically</option>
                <option value="ask">Ask — variable, review each time</option>
              </select>
            </label>
          </div>
          {recurringForm.mode === "ask" && (
            <p className="muted">
              Enter an optional default to prefill the amount when this item is due. You
              can change it before adding each occurrence.
            </p>
          )}
          <label>
            {recurringForm.mode === "auto" ? "Fixed amount" : "Default amount (optional)"}
            <input
              inputMode="decimal"
              value={recurringForm.amount}
              ref={recurringAmountRef}
              aria-invalid={Boolean(fieldErrors.recurringAmount)}
              aria-describedby={
                fieldErrors.recurringAmount ? "recurring-amount-error" : undefined
              }
              onChange={(e) => {
                setRecurringForm({ ...recurringForm, amount: e.target.value });
                clearFieldError("recurringAmount");
              }}
              placeholder="0.00"
            />
            {fieldErrors.recurringAmount && (
              <span className="field-error" id="recurring-amount-error">
                {fieldErrors.recurringAmount}
              </span>
            )}
          </label>
          {recurringForm.mode === "auto" && (
            <p className="muted">
              Automatically posted at this amount when Penny opens or resumes after the
              due date. It does not run while the app is closed.
            </p>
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
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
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
                  <option key={source} value={source}>
                    {source}
                  </option>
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
                ref={recurringDateRef}
                aria-invalid={Boolean(fieldErrors.recurringDate)}
                aria-describedby={
                  fieldErrors.recurringDate ? "recurring-date-error" : undefined
                }
                onChange={(e) => {
                  setRecurringForm({
                    ...recurringForm,
                    nextDue: e.target.value,
                    anchorDate: e.target.value,
                  });
                  clearFieldError("recurringDate");
                }}
              />
              {fieldErrors.recurringDate && (
                <span className="field-error" id="recurring-date-error">
                  {fieldErrors.recurringDate}
                </span>
              )}
            </label>
          </div>
          <label>
            Remind days before
            <input
              type="number"
              min="0"
              value={recurringForm.remindDaysBefore}
              ref={remindDaysRef}
              aria-invalid={Boolean(fieldErrors.remindDays)}
              aria-describedby={fieldErrors.remindDays ? "remind-days-error" : undefined}
              onChange={(e) => {
                setRecurringForm({
                  ...recurringForm,
                  remindDaysBefore: e.target.value,
                });
                clearFieldError("remindDays");
              }}
            />
            {fieldErrors.remindDays && (
              <span className="field-error" id="remind-days-error">
                {fieldErrors.remindDays}
              </span>
            )}
          </label>
          <button
            className="btn primary"
            onClick={saveRecurring}
            disabled={Boolean(busySection)}
          >
            {busySection === "recurring"
              ? "Saving…"
              : editingRecurringId
                ? "Save recurring item"
                : "Add recurring item"}
          </button>
          {editingRecurringId && (
            <button
              className="btn ghost"
              onClick={resetRecurring}
              disabled={Boolean(busySection)}
            >
              Cancel edit
            </button>
          )}
        </div>
        {recurringLoading && (
          <p className="muted" role="status">
            Loading recurring items…
          </p>
        )}
        {recurringRows.length > 0 && (
          <ul className="list preset-list">
            {recurringRows.map((r) => (
              <li key={r.id}>
                <div className="preset-row">
                  <button
                    type="button"
                    className="preset-edit"
                    aria-label={`Edit recurring item ${r.title}`}
                    onClick={() => editRecurring(r)}
                    disabled={Boolean(busySection)}
                  >
                    <span>{r.title}</span>
                    <small className="preset-edit-detail">
                      {r.kind === "income" ? "Income" : "Expense"} ·{" "}
                      {r.mode === "auto"
                        ? r.amountMinor == null
                          ? "Fixed amount unavailable"
                          : formatAmount(r.amountMinor)
                        : r.defaultAmountMinor == null
                          ? "Variable"
                          : `Variable · default ${formatAmount(r.defaultAmountMinor)}`}{" "}
                      · {r.frequency} · next {r.nextDue}
                    </small>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete recurring item ${r.title}`}
                    onClick={() => removeRecurring(r)}
                    disabled={Boolean(busySection)}
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {!recurringLoading && !loadErrors.recurring && recurringRows.length === 0 && (
          <p className="muted">No recurring items yet. Add one above.</p>
        )}
      </section>
      <section className="card" id="settings-presets">
        <h3>Expense presets</h3>
        {busySection === "presets" && (
          <p className="muted" role="status">
            Working with presets…
          </p>
        )}
        {statusSection === "presets" && msg && (
          <p className="ok" role="status">
            {msg}
          </p>
        )}
        {statusSection === "presets" && err && (
          <p className="error" role="alert">
            {err}
          </p>
        )}
        <div ref={presetEditorRef}>
          <h4 ref={presetHeadingRef} tabIndex={-1}>
            {editingPresetId
              ? `Editing preset: ${presetForm.label || "Untitled"}`
              : "Add expense preset"}
          </h4>
          <label>
            Name
            <input
              value={presetForm.label}
              ref={presetNameRef}
              aria-invalid={Boolean(fieldErrors.presetName)}
              aria-describedby={fieldErrors.presetName ? "preset-name-error" : undefined}
              onChange={(e) => {
                setPresetForm({ ...presetForm, label: e.target.value });
                clearFieldError("presetName");
              }}
              placeholder="Office rickshaw, both ways"
            />
            {fieldErrors.presetName && (
              <span className="field-error" id="preset-name-error">
                {fieldErrors.presetName}
              </span>
            )}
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
                ref={presetPriceRef}
                aria-invalid={Boolean(fieldErrors.presetPrice)}
                aria-describedby={
                  fieldErrors.presetPrice ? "preset-price-error" : undefined
                }
                onChange={(e) => {
                  setPresetForm({ ...presetForm, price: e.target.value });
                  clearFieldError("presetPrice");
                }}
                placeholder="0.00"
              />
              {fieldErrors.presetPrice && (
                <span className="field-error" id="preset-price-error">
                  {fieldErrors.presetPrice}
                </span>
              )}
            </label>
          </div>
          <label>
            Quantity
            <input
              inputMode="decimal"
              value={presetForm.quantity}
              ref={presetQuantityRef}
              aria-invalid={Boolean(fieldErrors.presetQuantity)}
              aria-describedby={
                fieldErrors.presetQuantity ? "preset-quantity-error" : undefined
              }
              onChange={(e) => {
                setPresetForm({ ...presetForm, quantity: e.target.value });
                clearFieldError("presetQuantity");
              }}
            />
            {fieldErrors.presetQuantity && (
              <span className="field-error" id="preset-quantity-error">
                {fieldErrors.presetQuantity}
              </span>
            )}
          </label>
          <button
            className="btn primary"
            onClick={savePreset}
            disabled={Boolean(busySection)}
          >
            {busySection === "presets"
              ? "Saving…"
              : editingPresetId
                ? "Save preset"
                : "Add preset"}
          </button>
          {editingPresetId && (
            <button
              className="btn ghost"
              onClick={resetPresetForm}
              disabled={Boolean(busySection)}
            >
              Cancel edit
            </button>
          )}
        </div>
        {presetRows.length > 0 && (
          <ul className="list preset-list">
            {presetRows.map((preset, index) => (
              <li key={preset.id}>
                <div className="preset-row">
                  <button
                    type="button"
                    className="preset-edit"
                    aria-label={`Edit preset ${preset.label}`}
                    onClick={() => editPreset(preset)}
                    disabled={Boolean(busySection)}
                  >
                    <span>{preset.label}</span>
                    <small className="preset-edit-detail">
                      {cats.find((category) => category.id === preset.categoryId)?.name ??
                        "Other"}
                      {preset.unitPriceMinor == null
                        ? ` · Quantity ${preset.quantityMilli / 1000}`
                        : ` · ${formatAmount(preset.unitPriceMinor)} each × ${preset.quantityMilli / 1000}`}
                    </small>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Move preset ${preset.label} up`}
                    disabled={index === 0 || Boolean(busySection)}
                    onClick={() => movePreset(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Move preset ${preset.label} down`}
                    disabled={index === presetRows.length - 1 || Boolean(busySection)}
                    onClick={() => movePreset(index, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete preset ${preset.label}`}
                    onClick={() => removePreset(preset)}
                    disabled={Boolean(busySection)}
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {presetRows.length === 0 && (
          <p className="muted">No expense presets yet. Add one above for quick entry.</p>
        )}
      </section>
      <section className="card" id="settings-about">
        <h3>About</h3>
        <p className="muted">
          Currency: {CURRENCY.code} ({CURRENCY.symbol}). Penny works fully offline. Your
          data stays on this device unless you export or share a backup.
        </p>
      </section>
    </>
  );
}
