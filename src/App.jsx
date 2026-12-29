import { useCallback, useEffect, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { initDb, listCategories, listPresets, catchUpRecurring } from "./db";
import Dashboard from "./Dashboard";
import History from "./History";
import Settings from "./Settings";
import ExpenseSheet from "./ExpenseSheet";
import AddChooser from "./AddChooser";
import ReceiptEditor from "./ReceiptEditor";
import ReceiptView from "./ReceiptView";
import IncomeSheet from "./IncomeSheet";
import "./styles.css";
import "./receipt.css";

import { tap } from "./haptics";
import { runAutoBackup, shareBackup } from "./backup";
import { rescheduleNotifications } from "./notifications";

export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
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
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 2200);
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
        "Penny could not make a weekly backup in Documents/Penny. Make a manual backup now?",
      )
    ) {
      try {
        const count = await shareBackup();
        if (count === null) showToast("Backup cancelled.");
        else showToast(`Shared backup of ${count} expenses.`);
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
    (async () => {
      await initDb();
      setCats(await listCategories());
      setPresets(await listPresets());
      setReady(true);
      await catchUpRecurring();
      await runScheduledBackups();
      await rescheduleNotifications();
    })().catch((e) => setError(e.message));
  }, [runScheduledBackups]);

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

  if (!ready) return <p className="boot">{error || "Loading…"}</p>;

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
    listPresets().then(setPresets).catch(() => {});
    rescheduleNotifications();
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
          <Settings
            cats={cats}
            presets={presets}
            onChanged={changed}
          />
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

      <nav>
        {TABS.map(([id, icon, label]) => (
          <button
            key={id}
            className={tab === id ? "active" : ""}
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
                await toast.action();
                setToast(null);
                changed();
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
