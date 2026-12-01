import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";

import { api } from "../api/client";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function getExpoToken(): Promise<string | null> {
  if (!Device.isDevice) return null;
  const { status: existing } = await Notifications.getPermissionsAsync();
  let final = existing;
  if (existing !== "granted") {
    const req = await Notifications.requestPermissionsAsync();
    final = req.status;
  }
  if (final !== "granted") return null;

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId ??
    undefined;
  return (
    await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)
  ).data;
}

export async function registerForPushAsync(): Promise<string | null> {
  const token = await getExpoToken();
  if (!token) return null;

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "default",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  try {
    await api("/modules/ops/device/push-token", {
      method: "POST",
      body: JSON.stringify({ token, platform: "expo" }),
    });
  } catch {
    /* non-fatal */
  }
  return token;
}

/** Call while auth token is still valid — stops pushes for this device after logout. */
export async function unregisterPushAsync(): Promise<void> {
  try {
    if (!Device.isDevice) return;
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") return;
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId ??
      undefined;
    const token = (
      await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)
    ).data;
    if (!token) return;
    await api("/modules/ops/device/push-token", {
      method: "DELETE",
      body: JSON.stringify({ token, platform: "expo" }),
    });
  } catch {
    /* non-fatal */
  }
}
