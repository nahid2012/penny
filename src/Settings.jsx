import { useEffect, useRef, useState } from "react";
import {
  shareBackup,
  restoreFromFile,
  saveBackupToDevice,
  getBackupStatus,
  parseRestoreFile,
} from "./backup";
import { CURRENCY } from "./config";

export default function Settings({ onChanged }) {
  const fileRef = useRef();
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [backupStatus, setBackupStatus] = useState(null);
  const [remindSharedCopy, setRemindSharedCopy] = useState(true);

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
        <h3>About</h3>
        <p className="muted">
          Currency: {CURRENCY.code} ({CURRENCY.symbol}). Penny works fully
          offline.
        </p>
      </section>
    </>
  );
}
