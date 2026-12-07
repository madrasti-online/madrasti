import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Modal, Text, View } from "react-native";
import type { RoomCredentials } from "../api/classroom";
import { Button } from "./ui";
import { loadMediaRoom } from "./live/nativeRoomLoader";

export type LiveSessionCreds = RoomCredentials;

class MediaBoundary extends React.Component<
  React.PropsWithChildren<{ fail: (message: string) => void }>,
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.fail("This device could not display the native classroom.");
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function RoomAttempt({
  session,
  onClose,
}: {
  session: RoomCredentials;
  onClose: () => void;
}) {
  const [Media, setMedia] = useState<ReturnType<typeof loadMediaRoom>>(null);
  const [error, fail] = useState("");
  const [browserError, setBrowserError] = useState("");
  const canBrowse = Boolean(
    session.classroom_url && /^https?:\/\//i.test(session.classroom_url),
  );
  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(() => {
        if (!active) return;
        if (!session.url || !session.token) throw new Error();
        const loaded = loadMediaRoom();
        if (!loaded) {
          fail("Native classroom is unavailable in this build.");
          return;
        }
        setMedia(() => loaded);
      })
      .catch(() => {
        if (active) fail("Native classroom could not be initialized.");
      });
    return () => {
      active = false;
    };
  }, [session.url, session.token]);
  const onFailure = useCallback((message: string) => fail(message), []);
  const openBrowser = async () => {
    try {
      await Linking.openURL(session.classroom_url!);
      onClose();
    } catch {
      setBrowserError("Could not open the browser on this device.");
    }
  };
  if (!error && Media)
    return (
      <MediaBoundary fail={onFailure}>
        <Media session={session} onLeave={onClose} onFailure={onFailure} />
      </MediaBoundary>
    );
  return (
    <View
      style={{
        flex: 1,
        padding: 24,
        gap: 14,
        justifyContent: "center",
        backgroundColor: "white",
      }}
    >
      {!error ? (
        <ActivityIndicator />
      ) : (
        <Text accessibilityRole="alert">{error}</Text>
      )}
      {browserError ? <Text>{browserError}</Text> : null}
      {error && canBrowse ? (
        <Button
          label="Open classroom in browser"
          onPress={() => void openBrowser()}
        />
      ) : null}
      {error && Media ? (
        <Button label="Reconnect" onPress={() => fail("")} />
      ) : null}
      <Button label="Back to classes" variant="secondary" onPress={onClose} />
    </View>
  );
}

/** Safe to import at dashboard startup; only RoomAttempt loads the native SDK. */
export function LiveClassRoomNative({
  open,
  session,
  onClose,
}: {
  open: boolean;
  session: RoomCredentials | null;
  onClose: () => void;
}) {
  if (!open || !session) return null;
  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <RoomAttempt key={session.token} session={session} onClose={onClose} />
    </Modal>
  );
}
