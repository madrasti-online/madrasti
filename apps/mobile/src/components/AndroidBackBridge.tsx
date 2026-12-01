import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { BackHandler, Platform } from "react-native";

import { ExitConfirmModal } from "./ExitConfirmModal";

/**
 * Android hardware back:
 * 1) Pop navigation stack when possible
 * 2) Otherwise ask before exiting the app
 *
 * Deeper screens (e.g. home tabs/drawer) register their own handlers first.
 */
export function AndroidBackBridge() {
  const router = useRouter();
  const [exitOpen, setExitOpen] = useState(false);

  const onBack = useCallback(() => {
    if (exitOpen) {
      setExitOpen(false);
      return true;
    }

    try {
      if (router.canGoBack()) {
        router.back();
        return true;
      }
    } catch {
      /* ignore */
    }

    setExitOpen(true);
    return true;
  }, [exitOpen, router]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", onBack);
    return () => sub.remove();
  }, [onBack]);

  return (
    <ExitConfirmModal
      open={exitOpen}
      onCancel={() => setExitOpen(false)}
      onConfirm={() => {
        setExitOpen(false);
        BackHandler.exitApp();
      }}
    />
  );
}
