// Native: local notifications through expo-notifications. Not exercised by the web e2e; the scheduling logic in
// features/reminders/adapter.ts is tested against a fake of this interface. Needs a device check (see SPIKE.md notes).
import * as Notifications from 'expo-notifications';
import { ID_PREFIX, type NotificationsModule, type PermissionStatus } from '../features/reminders/adapter';

const CHANNEL = 'reminders';

// Show a reminder as a banner even when the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

const status = (s: Notifications.NotificationPermissionsStatus): PermissionStatus => (s.granted ? 'granted' : s.canAskAgain ? 'undetermined' : 'denied');

export const notificationsModule: NotificationsModule = {
  async getPermission() {
    return status(await Notifications.getPermissionsAsync());
  },
  async requestPermission() {
    await Notifications.setNotificationChannelAsync?.(CHANNEL, { name: 'Daily reminders', importance: Notifications.AndroidImportance.DEFAULT });
    return status(await Notifications.requestPermissionsAsync());
  },
  async listScheduled() {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    return all
      .filter((n) => n.identifier.startsWith(ID_PREFIX))
      .map((n) => ({ id: n.identifier, at: typeof n.content.data?.at === 'number' ? (n.content.data.at as number) : null }));
  },
  async schedule({ id, at, title, body }) {
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title, body, data: { at } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId: CHANNEL },
    });
  },
  async cancel(id) {
    await Notifications.cancelScheduledNotificationAsync(id);
  },
  onOpened(fn) {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => fn(r.notification.request.identifier));
    return () => sub.remove();
  },
  async lastOpened() {
    const r = await Notifications.getLastNotificationResponse();
    return r?.notification.request.identifier ?? null;
  },
};
