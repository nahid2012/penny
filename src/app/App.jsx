import { useCallback, useEffect, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import {
  initDb,
  listCategories,
  listPresets,
  catchUpRecurring,
} from "../data/db";
import Dashboard from "../features/dashboard/Dashboard";
import History from "../features/history/History";
import Settings from "../features/settings/Settings";
import ExpenseSheet from "../features/transactions/ExpenseSheet";
import AddChooser from "../features/transactions/AddChooser";
import ReceiptEditor from "../features/receipts/ReceiptEditor";
import ReceiptView from "../features/receipts/ReceiptView";
import IncomeSheet from "../features/transactions/IncomeSheet";
import "../styles/app.css";
import "../features/receipts/receipt.css";

import { tap } from "../shared/haptics";
import { runAutoBackup, shareBackup } from "../services/backup";
import { rescheduleNotifications } from "../services/notifications";

export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [bootAttempt, setBootAttempt] = useState(0);
  const [cats, setCats] = useState([]);
  const [presets, setPresets] = useState([]);
  const [tab, setTab] = useState("home");
  // null | { type: "pick" }
  //      | { type: "expense", expense: obj | null }
  //      | { type: "income", income: obj | null }
  //      | { type: "receiptView", id }
  //      | { type: "receiptEdit", id: number | null }
  const [sheet, setSheet] = useState(null);
  const [version, setVersion] = useState(0); // bump to make views reload
  const sheetRef = useRef(sheet);
  const backHandlerRef = useRef(null);

  const [toast, setToast] = useState(null);
  const [historyFilters, setHistoryFilters] = useState({
    from: "",
    to: "",
    categoryId: "",
    search: "",
    type: "all",
  });
  const showToast = useCallback((message, action) => {
    const id = Date.now();
    setToast({ id, message, action });
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 10000);
  }, []);

  const runScheduledBackups = useCallback(async () => {
    let result;
    try {
      result = await runAutoBackup();
    } catch (error) {
      showToast(`Automatic backup failed: ${error.message}`);
      return;
    }
    if (
      result.manualBackupReminderDue &&
      window.confirm(
        "Penny could not make a weekly backup in /sdcard/Penny. Make a manual backup now?",
      )
    ) {
      try {
        const count = await shareBackup();
        if (count === null) showToast("Backup cancelled.");
        else showToast("Shared backup with all Penny data.");
      } catch (error) {
        showToast(`Backup failed: ${error.message}`);
      }
    }
  }, [showToast]);

  const registerBackHandler = useCallback((handler) => {
    backHandlerRef.current = handler;
    return () => {
      if (backHandlerRef.current === handler) backHandlerRef.current = null;
    };
  }, []);

  useEffect(() => {
    sheetRef.current = sheet;
  }, [sheet]);

  const TABS = [
    ["home", "🏠", "Home"],
    ["history", "🧾", "History"],
    ["settings", "⚙️", "Settings"],
  ];

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await initDb();
        const [categories, savedPresets] = await Promise.all([
          listCategories(),
          listPresets(),
        ]);
        if (!active) return;
        setCats(categories);
        setPresets(savedPresets);
        setError("");
        setReady(true);
      } catch (error) {
        if (active) setError(error.message || "Penny could not open its data.");
        return;
      }

      try {
        await catchUpRecurring();
        await runScheduledBackups();
        await rescheduleNotifications();
      } catch (error) {
        console.error("Failed to finish startup tasks:", error);
        if (active)
          showToast(error.message || "Some startup tasks could not finish.");
      }
    })();
    return () => {
      active = false;
    };
  }, [bootAttempt, runScheduledBackups, showToast]);

  useEffect(() => {
    let active = true;
    let listener;
    CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive && active) {
        (async () => {
          await catchUpRecurring();
          await runScheduledBackups();
          await rescheduleNotifications();
        })().catch((error) => {
          console.error("Failed to refresh app data on resume:", error);
          showToast(error.message || "Could not refresh app data.");
        });
      }
    }).then((handle) => {
      if (active) listener = handle;
      else handle.remove();
    });
    return () => {
      active = false;
      listener?.remove();
    };
  }, [runScheduledBackups, showToast]);

  useEffect(() => {
    let active = true;
    let listener;
    CapacitorApp.addListener("backButton", () => {
      if (backHandlerRef.current) {
        backHandlerRef.current();
      } else if (sheetRef.current) {
        setSheet(null);
      } else {
        CapacitorApp.exitApp();
      }
    }).then((handle) => {
      if (active) listener = handle;
      else handle.remove();
    });

    return () => {
      active = false;
      listener?.remove();
    };
  }, []);

  if (!ready)
    return (
      <main className="boot">
        {error ? (
          <>
            <p className="error" role="alert">
              {error}
            </p>
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setError("");
                setBootAttempt((attempt) => attempt + 1);
              }}
            >
              Try again
            </button>
          </>
        ) : (
          <p role="status">Loading Penny…</p>
        )}
      </main>
    );

  // Tapping a row: receipts open their detail view, plain expenses the sheet.
  const openRow = (x) =>
    x.type === "income"
      ? setSheet({ type: "income", income: x })
      : setSheet(
          x.kind === "receipt"
            ? { type: "receiptView", id: x.id }
            : { type: "expense", expense: x },
        );
  const changed = () => {
    setVersion((v) => v + 1);
    listPresets()
      .then(setPresets)
      .catch((error) => {
        console.error("Failed to refresh presets:", error);
        showToast(error.message || "Could not refresh presets.");
      });
    rescheduleNotifications().catch((error) => {
      console.error("Failed to refresh reminders:", error);
      showToast(error.message || "Could not refresh reminders.");
    });
  };
  const saved = (msg, undo) => {
    setSheet(null);
    changed();
    showToast(msg, undo);
  };

  return (
    <div className="app">
      <header>
        <h1>Penny</h1>
      </header>
      <main key={tab} className="view">
        {tab === "home" && (
          <Dashboard
            version={version}
            onChanged={changed}
            onEdit={openRow}
            onCategory={(categoryId, selectedMonth) => {
              setHistoryFilters((f) => ({
                ...f,
                from: `${selectedMonth}-01`,
                to: `${selectedMonth}-31`,
                categoryId: String(categoryId),
              }));
              setTab("history");
            }}
          />
        )}
        {tab === "history" && (
          <History
            cats={cats}
            version={version}
            onEdit={openRow}
            initialFilters={historyFilters}
            onFiltersChange={setHistoryFilters}
          />
        )}
        {tab === "settings" && (
          <Settings cats={cats} presets={presets} onChanged={changed} />
        )}
      </main>

      {tab !== "settings" && (
        <button
          className="fab"
          aria-label="Add"
          onClick={() => {
            tap();
            setSheet({ type: "pick" });
          }}
        >
          <span className="plus-icon" aria-hidden></span>
        </button>
      )}

      <nav aria-label="Primary navigation">
        {TABS.map(([id, icon, label]) => (
          <button
            key={id}
            className={tab === id ? "active" : ""}
            type="button"
            aria-current={tab === id ? "page" : undefined}
            onClick={() => {
              if (tab !== id) tap();
              setTab(id);
            }}
          >
            <span className="pill" aria-hidden>
              {icon}
            </span>
            {label}
          </button>
        ))}
      </nav>

      {toast && (
        <div className="toast" key={toast.id} role="status">
          {toast.message}
          {toast.action && (
            <button
              type="button"
              onClick={async () => {
                const undo = toast.action;
                if (!undo) return;
                setToast((current) =>
                  current?.id === toast.id
                    ? { ...current, message: "Undoing…", action: null }
                    : current,
                );
                try {
                  await undo();
                  changed();
                  showToast("Deletion undone.");
                } catch (error) {
                  showToast(
                    `Undo failed: ${error.message || "Could not restore the item."}`,
                  );
                }
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}

      {sheet?.type === "pick" && (
        <AddChooser
          presets={presets}
          cats={cats}
          onClose={() => setSheet(null)}
          onPick={(kind, preset) =>
            setSheet(
              kind === "receipt"
                ? { type: "receiptEdit", id: null }
                : kind === "income"
                  ? { type: "income", income: null }
                  : { type: "expense", expense: null, prefill: preset },
            )
          }
        />
      )}

      {sheet?.type === "income" && (
        <IncomeSheet
          income={sheet.income}
          onRegisterBackHandler={registerBackHandler}
          onClose={() => setSheet(null)}
          onSaved={saved}
        />
      )}

      {sheet?.type === "expense" && (
        <ExpenseSheet
          cats={cats}
          expense={sheet.expense}
          prefill={sheet.prefill}
          onRegisterBackHandler={registerBackHandler}
          onClose={() => setSheet(null)}
          onSaved={saved}
        />
      )}

      {sheet?.type === "receiptView" && (
        <ReceiptView
          key={sheet.id}
          id={sheet.id}
          onClose={() => setSheet(null)}
          onEdit={(id) => setSheet({ type: "receiptEdit", id })}
        />
      )}

      {sheet?.type === "receiptEdit" && (
        <ReceiptEditor
          key={sheet.id ?? "new"}
          cats={cats}
          presets={presets}
          id={sheet.id}
          onRegisterBackHandler={registerBackHandler}
          onClose={() =>
            setSheet(sheet.id ? { type: "receiptView", id: sheet.id } : null)
          }
          onSaved={saved}
        />
      )}
    </div>
  );
}
