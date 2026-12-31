import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { exportAll, importAll, getMeta, setMeta } from "../data/db";
import { todayLocal } from "../shared/money";
import { BackupFolder } from "./backup-folder";

const PRIVATE_BACKUP_DIRECTORY = "backups";
const DAILY_PREFIX = "penny-daily-";
const WEEKLY_PREFIX = "penny-weekly-";
const SAFETY_PREFIX = "penny-safety-";
const DAILY_BACKUP_LIMIT = 7;
const WEEKLY_BACKUP_LIMIT = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const RESTORABLE_BACKUP_NAME = /^penny-(?:weekly|manual|backup)-[A-Za-z0-9._-]+\.json$/;

function timestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${String(d.getMilliseconds()).padStart(3, "0")}`;
}

async function backupJson() {
  const data = await exportAll();
  return { data, json: JSON.stringify(data, null, 2) };
}

export async function saveBackupToDevice() {
  let folder = await BackupFolder.getDocumentsFolder();
  if (!folder.configured) {
    folder = await BackupFolder.chooseDocumentsFolder();
    if (folder.cancelled) return null;
    if (!folder.configured)
      throw new Error(
        "Allow access to the Penny folder in internal storage to save backups.",
      );
  }
  const { data, json } = await backupJson();
  const result = await BackupFolder.writeBackup({
    name: `penny-manual-${timestamp()}.json`,
    data: json,
  });
  const savedAt = new Date().toISOString();
  await setMeta("lastManualBackupAt", savedAt);
  await setMeta("lastSavedAt", savedAt);
  return {
    count: data.expenses.length,
    path: `/storage/emulated/0/Penny/${result.name}`,
  };
}

export async function getBackupStatus() {
  const [
    lastShared,
    lastSavedAt,
    lastDailyAt,
    lastDailyError,
    lastWeeklyAt,
    lastWeeklyError,
    lastManualBackupAt,
  ] = await Promise.all([
    getMeta("lastSharedAt"),
    getMeta("lastSavedAt"),
    getMeta("lastDailyAt"),
    getMeta("lastDailyError"),
    getMeta("lastWeeklyAt"),
    getMeta("lastWeeklyError"),
    getMeta("lastManualBackupAt"),
  ]);
  const folder = await BackupFolder.getDocumentsFolder();
  return {
    lastShared,
    lastSavedAt,
    lastDailyAt,
    lastDailyError,
    lastWeeklyAt,
    lastWeeklyError,
    lastManualBackupAt,
    backupFolderConfigured: folder.configured,
  };
}

export const getBackupFolder = () => BackupFolder.getDocumentsFolder();
export const chooseBackupFolder = () => BackupFolder.chooseDocumentsFolder();

export async function listRestorableBackups() {
  let folder = await BackupFolder.getDocumentsFolder();
  if (!folder.configured) {
    folder = await BackupFolder.chooseDocumentsFolder();
    if (folder.cancelled) return null;
    if (!folder.configured)
      throw new Error("Choose the Penny folder in internal storage to look for backups.");
  }
  const { files } = await BackupFolder.listBackups();
  return files
    .filter((name) => RESTORABLE_BACKUP_NAME.test(name))
    .sort()
    .reverse();
}

export async function readRestorableBackup(name) {
  if (!RESTORABLE_BACKUP_NAME.test(name)) throw new Error("Choose a Penny backup file.");
  const { files } = await BackupFolder.listBackups();
  if (!files.includes(name)) throw new Error("That backup is no longer available.");

  const result = await BackupFolder.readBackup({ name });
  let data;
  try {
    data = JSON.parse(result.data);
  } catch (error) {
    throw new Error("This file is not a valid Penny backup.", { cause: error });
  }
  return { data, preview: parseBackupPreview(data) };
}

export async function shareBackup() {
  const { data, json } = await backupJson();
  const path = `penny-backup-${todayLocal()}.json`;
  const { uri } = await Filesystem.writeFile({
    path,
    data: json,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
    recursive: true,
  });
  try {
    await Share.share({ title: "Penny backup", url: uri }); // pick Drive, email, etc.
  } catch (error) {
    if (!/cancel+ed|cancel+led/i.test(error?.message ?? "")) throw error;
    return null;
  }
  const savedAt = new Date().toISOString();
  await setMeta("lastSharedAt", savedAt);
  await setMeta("lastManualBackupAt", savedAt);
  return data.expenses.length;
}

export function parseBackupPreview(data) {
  if (data?.app !== "penny" || !Array.isArray(data.expenses))
    throw new Error("This file is not a valid Penny backup.");
  const expenses = data.expenses.length;
  const receipts = data.expenses.filter((x) => x.kind === "receipt").length;
  const income = Array.isArray(data.income) ? data.income.length : 0;
  const presets = Array.isArray(data.presets) ? data.presets.length : 0;
  const recurring = Array.isArray(data.recurring) ? data.recurring.length : 0;
  return {
    exportedAt: data.exportedAt ?? null,
    expenses,
    receipts,
    income,
    presets,
    recurring,
  };
}

export async function parseRestoreFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch (error) {
    throw new Error("This file is not a valid Penny backup.", { cause: error });
  }
  const preview = parseBackupPreview(data);
  return { data, preview };
}

async function safetyCopy() {
  const { json } = await backupJson();
  const path = `${PRIVATE_BACKUP_DIRECTORY}/penny-safety-${timestamp()}.json`;
  await Filesystem.writeFile({
    path,
    data: json,
    directory: Directory.Data,
    encoding: Encoding.UTF8,
    recursive: true,
  });
  return path;
}

export async function getSafetyBackups() {
  const { files } = await Filesystem.readdir({
    path: PRIVATE_BACKUP_DIRECTORY,
    directory: Directory.Data,
  });

  return files
    .map((file) => (typeof file === "string" ? file : file.name))
    .filter((name) => name?.startsWith(SAFETY_PREFIX) && name.endsWith(".json"))
    .sort()
    .reverse();
}

export async function restoreSafetyBackup(name) {
  if (!(await getSafetyBackups()).includes(name))
    throw new Error("The pre-restore backup is no longer available.");
  const result = await Filesystem.readFile({
    path: `${PRIVATE_BACKUP_DIRECTORY}/${name}`,
    directory: Directory.Data,
    encoding: Encoding.UTF8,
  });
  let data;
  try {
    data = JSON.parse(result.data);
  } catch (error) {
    throw new Error("The pre-restore backup is not valid JSON.", {
      cause: error,
    });
  }
  parseBackupPreview(data);
  return restoreFromFile(data);
}

export async function restoreFromFile(fileOrData) {
  const data =
    fileOrData?.text && typeof fileOrData.text === "function"
      ? (await parseRestoreFile(fileOrData)).data
      : fileOrData;
  await safetyCopy();
  try {
    return await importAll(data);
  } catch (error) {
    if (
      error?.message === "This is not a Penny backup file." ||
      error?.message === "This backup is missing income data." ||
      error?.message?.startsWith("Row ") ||
      error?.message?.startsWith("Income row ")
    ) {
      throw new Error("This file is not a valid Penny backup.", {
        cause: error,
      });
    }
    throw error;
  }
}

async function prunePrivateBackups(prefix, keep) {
  const files = await Filesystem.readdir({
    path: PRIVATE_BACKUP_DIRECTORY,
    directory: Directory.Data,
  });
  const names = files.files
    .map((file) => (typeof file === "string" ? file : file.name))
    .filter((name) => name?.startsWith(prefix))
    .sort()
    .reverse();
  for (const name of names.slice(keep)) {
    await Filesystem.deleteFile({
      path: `${PRIVATE_BACKUP_DIRECTORY}/${name}`,
      directory: Directory.Data,
    });
  }
}

async function pruneWeeklyBackups() {
  const { files } = await BackupFolder.listBackups();
  const names = files
    .filter((name) => name.startsWith(WEEKLY_PREFIX))
    .sort()
    .reverse();
  for (const name of names.slice(WEEKLY_BACKUP_LIMIT)) {
    await BackupFolder.deleteBackup({ name });
  }
}

export async function runAutoBackup() {
  const { json } = await backupJson();
  const result = {
    dailyRan: false,
    weeklyRan: false,
  };

  const today = todayLocal();
  try {
    const lastDailyDate = await getMeta("lastDailyDate");
    if (lastDailyDate !== today) {
      const name = `${DAILY_PREFIX}${timestamp()}.json`;
      await Filesystem.writeFile({
        path: `${PRIVATE_BACKUP_DIRECTORY}/${name}`,
        data: json,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      await prunePrivateBackups(DAILY_PREFIX, DAILY_BACKUP_LIMIT);
      await setMeta("lastDailyDate", today);
      await setMeta("lastDailyAt", new Date().toISOString());
      await setMeta("lastDailyError", "");
      result.dailyRan = true;
    }
  } catch (error) {
    await setMeta("lastDailyError", error?.message ?? "Daily backup failed.");
  }

  let publicBackupAvailable;
  try {
    const folder = await BackupFolder.getDocumentsFolder();
    publicBackupAvailable = folder.configured;
    if (publicBackupAvailable) {
      const lastWeeklyAt = await getMeta("lastWeeklyAt");
      const lastWeeklyTime = lastWeeklyAt ? new Date(lastWeeklyAt).getTime() : NaN;
      const weeklyDue =
        !Number.isFinite(lastWeeklyTime) || Date.now() - lastWeeklyTime >= WEEK_MS;
      if (weeklyDue) {
        await BackupFolder.writeBackup({
          name: `${WEEKLY_PREFIX}${timestamp()}.json`,
          data: json,
        });
        await pruneWeeklyBackups();
        await setMeta("lastWeeklyAt", new Date().toISOString());
        result.weeklyRan = true;
      }
      await setMeta("lastWeeklyError", "");
    } else {
      await setMeta(
        "lastWeeklyError",
        "Choose the Penny folder in internal storage with Save to Backup to enable weekly backups.",
      );
    }
  } catch (error) {
    await setMeta("lastWeeklyError", error?.message ?? "Weekly public backup failed.");
  }

  return result;
}
