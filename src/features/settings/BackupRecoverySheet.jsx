import { useCallback, useEffect, useRef, useState } from "react";
import {
  restoreFromFile,
  listRestorableBackups,
  readRestorableBackup,
} from "../../services/backup";
import { useModalFocus } from "../../shared/useModalFocus";

function backupContents(preview) {
  return (
    `${preview.expenses} expenses (${preview.receipts} receipts), ` +
    `${preview.income} income entries, ${preview.presets} presets, ` +
    `${preview.recurring} recurring templates.`
  );
}

function missingData(version) {
  return [
    ...(version < 3 ? ["income"] : []),
    ...(version < 4 ? ["presets"] : []),
    ...(version < 5 ? ["recurring templates"] : []),
  ];
}

export default function BackupRecoverySheet({
  onClose,
  onRestored,
  onRegisterBackHandler,
}) {
  const [stage, setStage] = useState("explain");
  const [backups, setBackups] = useState([]);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [closing, setClosing] = useState(false);
  const dialogRef = useRef(null);

  const dismiss = useCallback(() => {
    setClosing(true);
    setTimeout(onClose, 200);
  }, [onClose]);
  const requestClose = useCallback(() => {
    if (!busy) dismiss();
  }, [busy, dismiss]);
  useEffect(
    () => onRegisterBackHandler?.(requestClose),
    [onRegisterBackHandler, requestClose],
  );
  useModalFocus(dialogRef, requestClose);

  async function findBackups() {
    setBusy(true);
    setError("");
    try {
      const names = await listRestorableBackups();
      if (names === null) {
        dismiss();
        return;
      }
      setBackups(names);
      setStage(names.length ? "list" : "empty");
    } catch (error) {
      setError(error.message || "Could not check the Penny folder for backups.");
    } finally {
      setBusy(false);
    }
  }

  async function previewBackup(name) {
    setBusy(true);
    setError("");
    try {
      setSelected({ name, ...(await readRestorableBackup(name)) });
      setStage("preview");
    } catch (error) {
      setError(error.message || "Could not read this backup.");
    } finally {
      setBusy(false);
    }
  }

  async function restoreSelected() {
    if (!selected || busy) return;
    const version = selected.data.version ?? 1;
    const omitted = missingData(version);
    const omittedWarning = omitted.length
      ? ` This older backup has no ${omitted.join(", ")} data; those current records will be cleared.`
      : "";
    if (
      !window.confirm(
        `${backupContents(selected.preview)} Restoring replaces all current expenses, income, presets, and recurring templates.${omittedWarning} Penny will save a recovery copy of the current data first. Continue?`,
      )
    )
      return;

    setBusy(true);
    setError("");
    try {
      await restoreFromFile(selected.data);
      onRestored();
    } catch (error) {
      setError(error.message || "Could not restore this backup.");
      setBusy(false);
    }
  }

  return (
    <div className={`backdrop ${closing ? "closing" : ""}`} onClick={requestClose}>
      <section
        className="sheet"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-recovery-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-handle" />
        <h2 id="backup-recovery-title">Find a Penny backup</h2>

        {stage === "explain" && (
          <>
            <p className="muted">
              Penny will ask Android to open the folder picker. Choose the Penny folder in
              internal storage. Penny will only look for backups in that folder.
            </p>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={findBackups}
            >
              {busy ? "Checking backups…" : "Find backups"}
            </button>
          </>
        )}

        {stage === "list" && (
          <>
            <p className="muted">
              Choose a backup to review its contents before restoring.
            </p>
            <div className="backup-recovery-list">
              {backups.map((name) => (
                <button
                  type="button"
                  className="choice"
                  key={name}
                  disabled={busy}
                  onClick={() => previewBackup(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </>
        )}

        {stage === "empty" && (
          <p className="muted">
            No Penny backups were found in that folder. For a backup saved somewhere else,
            close this and use Settings → Restore from file.
          </p>
        )}

        {stage === "preview" && selected && (
          <>
            <p className="muted">{selected.name}</p>
            {selected.preview.exportedAt &&
              Number.isFinite(new Date(selected.preview.exportedAt).getTime()) && (
                <p className="muted">
                  Backup date: {new Date(selected.preview.exportedAt).toLocaleString()}
                </p>
              )}
            <p>{backupContents(selected.preview)}</p>
            <p className="error">
              Restoring replaces all current expenses, income, presets, and recurring
              templates. Penny will save a recovery copy first.
            </p>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={restoreSelected}
            >
              {busy ? "Restoring…" : "Restore this backup"}
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={busy}
              onClick={() => {
                setSelected(null);
                setStage("list");
              }}
            >
              Back to backups
            </button>
          </>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {busy && stage !== "explain" && (
          <p className="muted" role="status">
            {stage === "preview" ? "Reading backup…" : "Checking backups…"}
          </p>
        )}
        <button
          type="button"
          className="btn ghost"
          onClick={requestClose}
          disabled={busy}
        >
          Cancel
        </button>
      </section>
    </div>
  );
}
