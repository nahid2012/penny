import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { exportAll, importAll } from "./db";
import { todayLocal } from "./money";

export async function shareBackup() {
  const data = await exportAll();
  const path = `penny-backup-${todayLocal()}.json`;
  const { uri } = await Filesystem.writeFile({
    path,
    data: JSON.stringify(data, null, 2),
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });
  try {
    await Share.share({ title: "Penny backup", url: uri }); // pick Drive, email, etc.
  } catch (error) {
    if (!/cancel+ed|cancel+led/i.test(error?.message ?? "")) throw error;
    return null;
  }
  return data.expenses.length;
}

export async function restoreFromFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch (error) {
    throw new Error("This file is not a valid Penny backup.", { cause: error });
  }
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
