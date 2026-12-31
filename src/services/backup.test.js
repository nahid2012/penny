import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  writeFile: vi.fn(),
  readFile: vi.fn(),
  mkdir: vi.fn(),
  readdir: vi.fn(),
  deleteFile: vi.fn(),
  share: vi.fn(),
  exportAll: vi.fn(),
  importAll: vi.fn(),
  getMeta: vi.fn(),
  setMeta: vi.fn(),
  getDocumentsFolder: vi.fn(),
  chooseDocumentsFolder: vi.fn(),
  writeBackup: vi.fn(),
  listBackups: vi.fn(),
  readBackup: vi.fn(),
  deleteBackup: vi.fn(),
}));

vi.mock("@capacitor/filesystem", () => ({
  Filesystem: {
    writeFile: mocks.writeFile,
    readFile: mocks.readFile,
    mkdir: mocks.mkdir,
    readdir: mocks.readdir,
    deleteFile: mocks.deleteFile,
  },
  Directory: { Data: "DATA", Cache: "CACHE" },
  Encoding: { UTF8: "utf8" },
}));

vi.mock("@capacitor/share", () => ({
  Share: { share: mocks.share },
}));

vi.mock("../data/db", () => ({
  exportAll: mocks.exportAll,
  importAll: mocks.importAll,
  getMeta: mocks.getMeta,
  setMeta: mocks.setMeta,
}));

vi.mock("../shared/money", () => ({
  todayLocal: () => "2026-01-15",
}));

vi.mock("./backup-folder", () => ({
  BackupFolder: {
    getDocumentsFolder: mocks.getDocumentsFolder,
    chooseDocumentsFolder: mocks.chooseDocumentsFolder,
    writeBackup: mocks.writeBackup,
    listBackups: mocks.listBackups,
    readBackup: mocks.readBackup,
    deleteBackup: mocks.deleteBackup,
  },
}));

import {
  getSafetyBackups,
  listRestorableBackups,
  parseBackupPreview,
  readRestorableBackup,
  restoreSafetyBackup,
  runAutoBackup,
  saveBackupToDevice,
} from "./backup";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("backup schedules", () => {
  let metadata;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T12:00:00Z"));
    metadata = {};
    vi.clearAllMocks();
    mocks.exportAll.mockResolvedValue({
      app: "penny",
      version: 6,
      expenses: [],
      income: [],
      presets: [],
      recurring: [],
    });
    mocks.getMeta.mockImplementation(async (key) => metadata[key] ?? null);
    mocks.setMeta.mockImplementation(async (key, value) => {
      metadata[key] = value;
    });
    mocks.writeFile.mockResolvedValue({ uri: "file:///private/backup.json" });
    mocks.readFile.mockResolvedValue({ data: "{}" });
    mocks.mkdir.mockResolvedValue(undefined);
    mocks.readdir.mockResolvedValue({ files: [] });
    mocks.getDocumentsFolder.mockResolvedValue({
      configured: true,
      location: "Documents/Penny",
    });
    mocks.writeBackup.mockImplementation(async ({ name }) => ({
      uri: `content://documents/${name}`,
      name,
    }));
    mocks.listBackups.mockResolvedValue({ files: [] });
    mocks.readBackup.mockResolvedValue({
      data: JSON.stringify({
        app: "penny",
        version: 6,
        expenses: [],
        income: [],
        presets: [],
        recurring: [],
      }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("writes daily backups privately and weekly backups to the granted public folder", async () => {
    mocks.readdir.mockResolvedValue({
      files: Array.from({ length: 8 }, (_, i) => ({
        name: `penny-daily-${String(i + 1).padStart(2, "0")}.json`,
      })),
    });
    mocks.listBackups.mockResolvedValue({
      files: Array.from(
        { length: 6 },
        (_, i) => `penny-weekly-${String(i + 1).padStart(2, "0")}.json`,
      ),
    });

    const result = await runAutoBackup();

    expect(result).toMatchObject({ dailyRan: true, weeklyRan: true });
    expect(mocks.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({
        path: expect.stringMatching(/^backups\/penny-daily-.*\.json$/),
        directory: "DATA",
        recursive: true,
      }),
    );
    expect(mocks.writeBackup).toHaveBeenCalledWith(
      expect.objectContaining({
        name: expect.stringMatching(/^penny-weekly-.*\.json$/),
      }),
    );
    expect(mocks.deleteFile).toHaveBeenCalledWith({
      path: "backups/penny-daily-01.json",
      directory: "DATA",
    });
    expect(mocks.deleteBackup).toHaveBeenCalledWith({
      name: "penny-weekly-01.json",
    });
    expect(metadata.lastDailyDate).toBe("2026-01-15");
    expect(metadata.lastWeeklyAt).toBe(new Date().toISOString());
  });

  it("does not repeat daily or weekly backups before their next interval", async () => {
    metadata.lastDailyDate = "2026-01-15";
    metadata.lastWeeklyAt = new Date(Date.now() - 6 * DAY_MS).toISOString();

    const result = await runAutoBackup();

    expect(result).toMatchObject({ dailyRan: false, weeklyRan: false });
    expect(mocks.writeFile).not.toHaveBeenCalled();
    expect(mocks.writeBackup).not.toHaveBeenCalled();
  });

  it("does not interrupt startup with a manual backup prompt when the folder is unavailable", async () => {
    mocks.getDocumentsFolder.mockResolvedValue({ configured: false });

    await expect(runAutoBackup()).resolves.toEqual({
      dailyRan: true,
      weeklyRan: false,
    });
    expect(metadata.lastWeeklyError).toContain("Save to Backup");
    expect(metadata.lastManualPromptAt).toBeUndefined();
  });

  it("uses the monthly manual reminder when a weekly public write fails", async () => {
    mocks.writeBackup.mockRejectedValue(new Error("Public folder unavailable."));

    const result = await runAutoBackup();

    expect(result).toMatchObject({
      weeklyRan: false,
    });
    expect(metadata.lastWeeklyError).toBe("Public folder unavailable.");
    expect(metadata.lastManualPromptAt).toBeUndefined();
  });

  it("requests folder access from Save to Backup and saves to Penny", async () => {
    mocks.getDocumentsFolder.mockResolvedValue({ configured: false });
    mocks.chooseDocumentsFolder.mockResolvedValue({
      configured: true,
      location: "/storage/emulated/0/Penny",
    });

    const result = await saveBackupToDevice();

    expect(mocks.chooseDocumentsFolder).toHaveBeenCalledOnce();
    expect(mocks.writeBackup).toHaveBeenCalledWith(
      expect.objectContaining({
        name: expect.stringMatching(/^penny-manual-.*\.json$/),
      }),
    );
    expect(result.path).toMatch(/^\/storage\/emulated\/0\/Penny\/penny-manual-/);
  });

  it("does not save when folder access is cancelled", async () => {
    mocks.getDocumentsFolder.mockResolvedValue({ configured: false });
    mocks.chooseDocumentsFolder.mockResolvedValue({ cancelled: true });

    await expect(saveBackupToDevice()).resolves.toBeNull();
    expect(mocks.writeBackup).not.toHaveBeenCalled();
  });

  it("reports when the requested backup folder access was not granted", async () => {
    mocks.getDocumentsFolder.mockResolvedValue({ configured: false });
    mocks.chooseDocumentsFolder.mockResolvedValue({ configured: false });

    await expect(saveBackupToDevice()).rejects.toThrow(
      "Allow access to the Penny folder in internal storage to save backups.",
    );
    expect(mocks.writeBackup).not.toHaveBeenCalled();
  });

  it("lists only Penny backups after the folder grant and returns cancellation distinctly", async () => {
    mocks.getDocumentsFolder.mockResolvedValue({ configured: false });
    mocks.chooseDocumentsFolder.mockResolvedValue({ cancelled: true });
    await expect(listRestorableBackups()).resolves.toBeNull();
    expect(mocks.listBackups).not.toHaveBeenCalled();

    mocks.chooseDocumentsFolder.mockResolvedValue({ configured: true });
    mocks.listBackups.mockResolvedValue({
      files: [
        "penny-weekly-2026-01-03-010101001.json",
        "notes.json",
        "penny-daily-2026-01-03-010101001.json",
        "penny-manual-2026-01-02-010101001.json",
      ],
    });
    await expect(listRestorableBackups()).resolves.toEqual([
      "penny-weekly-2026-01-03-010101001.json",
      "penny-manual-2026-01-02-010101001.json",
    ]);
  });

  it("reads only a listed backup and previews its contents", async () => {
    const name = "penny-weekly-2026-01-03-010101001.json";
    mocks.listBackups.mockResolvedValue({ files: [name] });
    const result = await readRestorableBackup(name);

    expect(mocks.readBackup).toHaveBeenCalledWith({ name });
    expect(result.preview).toMatchObject({
      expenses: 0,
      income: 0,
      presets: 0,
      recurring: 0,
    });
    await expect(readRestorableBackup("../outside.json")).rejects.toThrow(
      "Choose a Penny backup file.",
    );
    mocks.listBackups.mockResolvedValue({ files: [] });
    await expect(readRestorableBackup(name)).rejects.toThrow(
      "That backup is no longer available.",
    );
    expect(mocks.readBackup).toHaveBeenCalledOnce();
  });

  it("rejects malformed data while previewing a listed backup", async () => {
    const name = "penny-manual-2026-01-02-010101001.json";
    mocks.listBackups.mockResolvedValue({ files: [name] });
    mocks.readBackup.mockResolvedValue({ data: "not json" });

    await expect(readRestorableBackup(name)).rejects.toThrow(
      "This file is not a valid Penny backup.",
    );
  });

  it("previews every data type restored by current and legacy backups", () => {
    expect(
      parseBackupPreview({
        app: "penny",
        expenses: [{ kind: "receipt" }, {}],
        income: [{}],
        presets: [{}, {}],
        recurring: [{}],
      }),
    ).toMatchObject({
      expenses: 2,
      receipts: 1,
      income: 1,
      presets: 2,
      recurring: 1,
    });
    expect(parseBackupPreview({ app: "penny", expenses: [] })).toMatchObject({
      income: 0,
      presets: 0,
      recurring: 0,
    });
  });

  it("lists the newest private pre-restore backup first", async () => {
    mocks.readdir.mockResolvedValue({
      files: [
        "penny-safety-2026-01-01-010101001.json",
        "penny-daily-2026-01-02-010101001.json",
        "penny-safety-2026-01-03-010101001.json",
      ],
    });

    await expect(getSafetyBackups()).resolves.toEqual([
      "penny-safety-2026-01-03-010101001.json",
      "penny-safety-2026-01-01-010101001.json",
    ]);
  });

  it("restores only a listed safety backup and keeps a copy of current data", async () => {
    const safety = {
      app: "penny",
      version: 6,
      expenses: [],
      income: [],
      presets: [],
      recurring: [],
    };
    mocks.readdir.mockResolvedValue({
      files: ["penny-safety-2026-01-03-010101001.json"],
    });
    mocks.readFile.mockResolvedValue({ data: JSON.stringify(safety) });
    mocks.importAll.mockResolvedValue(0);

    await restoreSafetyBackup("penny-safety-2026-01-03-010101001.json");

    expect(mocks.readFile).toHaveBeenCalledWith({
      path: "backups/penny-safety-2026-01-03-010101001.json",
      directory: "DATA",
      encoding: "utf8",
    });
    expect(mocks.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({
        path: expect.stringMatching(/^backups\/penny-safety-.*\.json$/),
        directory: "DATA",
      }),
    );
    expect(mocks.importAll).toHaveBeenCalledWith(safety);
  });

  it("does not restore a safety backup that is not in private storage", async () => {
    mocks.readdir.mockResolvedValue({ files: [] });

    await expect(restoreSafetyBackup("../penny-backup.json")).rejects.toThrow(
      "The pre-restore backup is no longer available.",
    );
    expect(mocks.readFile).not.toHaveBeenCalled();
    expect(mocks.importAll).not.toHaveBeenCalled();
  });
});
