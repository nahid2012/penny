import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { exportAll, importAll, getMeta, setMeta } from "./db";
import { todayLocal } from "./money";

const AUTO_PREFIX = "penny-auto-";

function contentHash(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function timestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

async function backupJson() {
  const data = await exportAll();
  return { data, json: JSON.stringify(data, null, 2) };
}

export async function saveBackupToDevice() {
  const { data, json } = await backupJson();
  const path = `${timestamp().replace(/-/g, "-")}-penny.json`;
  const result = await Filesystem.writeFile({
    path,
    data: json,
    directory: Directory.Documents,
    encoding: Encoding.UTF8,
  });
  await setMeta("lastSavedHash", contentHash(json));
  await setMeta("lastSavedAt", new Date().toISOString());
  return { count: data.expenses.length, path: result.uri ?? path };
}

export async function getBackupStatus() {
  const [lastShared, lastSavedAt, lastAutoAt, lastAutoError] =
    await Promise.all([
      getMeta("lastSharedAt"),
      getMeta("lastSavedAt"),
      getMeta("lastAutoAt"),
      getMeta("lastAutoError"),
    ]);
  return { lastShared, lastSavedAt, lastAutoAt, lastAutoError };
}

export async function shareBackup() {
  const { data, json } = await backupJson();
  const path = `penny-backup-${todayLocal()}.json`;
  const { uri } = await Filesystem.writeFile({
    path,
    data: json,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });
  try {
    await Share.share({ title: "Penny backup", url: uri }); // pick Drive, email, etc.
  } catch (error) {
    if (!/cancel+ed|cancel+led/i.test(error?.message ?? "")) throw error;
    return null;
  }
  await setMeta("lastSharedAt", new Date().toISOString());
  await setMeta("lastSavedHash", contentHash(json));
  return data.expenses.length;
}

export function parseBackupPreview(data) {
  if (data?.app !== "penny" || !Array.isArray(data.expenses))
    throw new Error("This file is not a valid Penny backup.");
  const expenses = data.expenses.length;
  const receipts = data.expenses.filter((x) => x.kind === "receipt").length;
  const income = Array.isArray(data.income) ? data.income.length : 0;
  return {
    exportedAt: data.exportedAt ?? null,
    expenses,
    receipts,
    income,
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
  const path = `penny-safety-${timestamp()}.json`;
  await Filesystem.writeFile({
    path,
    data: json,
    directory: Directory.Documents,
    encoding: Encoding.UTF8,
  });
  return path;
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
      throw new Error("This file is not a valid Penny backup.", { cause: error });
    }
    throw error;
  }
}

export async function runAutoBackup() {
  try {
    const { data, json } = await backupJson();
    const hash = contentHash(json);
    const [lastAutoAt, lastHash] = await Promise.all([
      getMeta("lastAutoAt"),
      getMeta("lastSavedHash"),
    ]);
    const changed = lastHash !== hash;
    const due =
      !lastAutoAt ||
      Date.now() - new Date(lastAutoAt).getTime() >= 24 * 60 * 60 * 1000;
    if (!changed || !due) return { ran: false };

    const path = `${AUTO_PREFIX}${timestamp()}.json`;
    await Filesystem.writeFile({
      path,
      data: json,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
    });
    await setMeta("lastAutoAt", new Date().toISOString());
    await setMeta("lastSavedHash", hash);
    await setMeta("lastAutoError", "");

    const files = await Filesystem.readdir({
      path: "",
      directory: Directory.Documents,
    });
    const oldAuto = files.files
      .map((file) => typeof file === "string" ? file : file.name)
      .filter((name) => name?.startsWith(AUTO_PREFIX))
      .sort()
      .reverse();
    for (const name of oldAuto.slice(5)) {
      await Filesystem.deleteFile({
        path: name,
        directory: Directory.Documents,
      });
    }
    return { ran: true, count: data.expenses.length };
  } catch (error) {
    await setMeta("lastAutoError", error?.message ?? "Auto-backup failed.");
    return { ran: false, error: error?.message ?? "Auto-backup failed." };
  }
}
