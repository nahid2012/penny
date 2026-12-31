import { LocalNotifications } from "@capacitor/local-notifications";
import { getMeta, setMeta, listRecurring } from "../data/db";

export async function remindersEnabled() {
  return (await getMeta("remindersEnabled")) === "1";
}

export async function enableReminders() {
  const permission = await LocalNotifications.requestPermissions();
  if (permission.display !== "granted") return false;
  await setMeta("remindersEnabled", "1");
  await rescheduleNotifications();
  return true;
}

export async function disableReminders() {
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length)
    await LocalNotifications.cancel({ notifications: pending.notifications });
  await setMeta("remindersEnabled", "0");
}

export async function rescheduleNotifications() {
  if (!(await remindersEnabled())) return;
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length)
    await LocalNotifications.cancel({ notifications: pending.notifications });
  const recurring = (await listRecurring()).filter((r) => r.active === 1);
  const notifications = recurring
    .map((r) => {
      const due = new Date(r.nextDue + "T09:00:00");
      const remind =
        r.remindDaysBefore > 0
          ? new Date(due.getTime() - r.remindDaysBefore * 24 * 60 * 60 * 1000)
          : due;
      if (remind.getTime() <= Date.now()) return null;
      return {
        id: 1000 + r.id,
        title: r.title,
        body: r.mode === "ask" ? "Amount needed" : "Due",
        schedule: { at: remind, allowWhileIdle: true },
      };
    })
    .filter(Boolean);
  if (notifications.length) await LocalNotifications.schedule({ notifications });
}
