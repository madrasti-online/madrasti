import { router, useLocalSearchParams } from "expo-router";
import React, { useMemo, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";

import { HUB_QURAN_BASE, HUB_QURAN_DASHBOARD } from "../../src/api/quran";
import { colors } from "../../src/theme/colors";

/**
 * In-app WebView for Hub Quran player/session pages.
 * Injects the mobile access token into Hub localStorage (same keys as web Hub).
 * Cache-busts Hub assets so Repeat/talqeen updates are not stuck on an old bundle.
 */
export default function QuranWebViewScreen() {
  const insets = useSafeAreaInsets();
  const webRef = useRef<WebView<unknown>>(null);
  const { path, token, base } = useLocalSearchParams<{
    path?: string;
    token?: string;
    base?: string;
  }>();

  const uri = useMemo(() => {
    const root = base === "dash" ? HUB_QURAN_DASHBOARD : HUB_QURAN_BASE;
    const full = `${root}${path || ""}`;
    const join = full.includes("?") ? "&" : "?";
    // Bust CDN/WebView cache when hub Quran player changes (talqeen Repeat).
    return `${full}${join}mobile=1&qv=echo4`;
  }, [path, base]);

  const injected = useMemo(() => {
    const t = JSON.stringify(token || "");
    return `
      (function(){
        try {
          localStorage.setItem('madrasti.api.access', ${t});
          localStorage.setItem('madrasti.mobile.webview', '1');
          // Help unlock audio after first gesture inside the WebView.
          var unlock = function(){
            try {
              var a = document.querySelector('audio');
              if (a) { a.muted = false; a.play().then(function(){ a.pause(); }).catch(function(){}); }
            } catch (e) {}
            document.removeEventListener('touchstart', unlock, true);
            document.removeEventListener('click', unlock, true);
          };
          document.addEventListener('touchstart', unlock, true);
          document.addEventListener('click', unlock, true);
        } catch (e) {}
        true;
      })();
    `;
  }, [token]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <Pressable onPress={() => router.back()} style={styles.back}>
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          Quran
        </Text>
        <Pressable
          onPress={() => webRef.current?.reload()}
          style={styles.back}
          accessibilityLabel="Reload"
        >
          <Text style={styles.backText}>Reload</Text>
        </Pressable>
      </View>
      <WebView<unknown>
        ref={webRef}
        source={{ uri }}
        style={styles.web}
        injectedJavaScriptBeforeContentLoaded={injected}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        cacheEnabled={false}
        domStorageEnabled
        javaScriptEnabled
        allowsFullscreenVideo
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={() => true}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.panel },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
    gap: 12,
  },
  back: { paddingVertical: 4, paddingHorizontal: 8 },
  backText: { color: colors.brand, fontWeight: "700" },
  title: { flex: 1, fontWeight: "700", color: colors.ink },
  web: { flex: 1 },
});
