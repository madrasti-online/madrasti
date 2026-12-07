/**
 * Bottom-sheet drawer — exact port of the zip's `.drawer` shell (`#drawer`, `#drawerTitle`, `#drawerSub`,
 * `#drawerBody`, `.drawer-backdrop`). Values from madrasti.css:
 *   .drawer           bg --m-bg, radius 32 32 0 0, max-height 86%, shadow 0 -20px 50px ink/20%,
 *                     slide in from translateY(102%) in .35s cubic-bezier(.2,.9,.2,1)
 *   .drawer-backdrop  oklch(0.24 0.035 215 / 40%) + blur(4px), fade .25s
 *   .handle           42×5, --m-line, radius 9, top 9, centred
 *   .drawer-head      padding 22 18 14, h2 + .muted (margin-top 3), 40px .icon-btn close
 *   .drawer-body      padding 4 18 28, scrolls
 * Content (and footer buttons, which the zip renders inside `.drawer-body`) is passed as children / `footer`.
 */
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../theme/ThemeContext";
import { Icon } from "./icons/Icon";

/** `oklch(0.24 0.035 215)` — a literal in the CSS (backdrop + drawer shadow), not a theme variable. */
const SHADE = "7,35,42";
const EASE = Easing.bezier(0.2, 0.9, 0.2, 1);
const NATIVE = Platform.OS !== "web";

type SheetProps = {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Buttons rendered after the content, inside the scrolling body (as in the zip). */
  footer?: React.ReactNode;
  /** Extra bottom padding (safe area) added to the body's 28px. */
  bottomInset?: number;
  style?: ViewStyle;
};

/** The sheet itself (handle, head, body) without modal/backdrop — also used inline by the design preview. */
export function DrawerSheet({ title, subtitle, onClose, children, footer, bottomInset = 0, style }: SheetProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.sheet, { backgroundColor: colors.bg, shadowColor: `rgb(${SHADE})` }, style]}>
      <View style={[styles.handle, { backgroundColor: colors.line }]} />
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
          {subtitle ? <Text style={[styles.sub, { color: colors.muted }]}>{subtitle}</Text> : null}
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={({ pressed }) => [
            styles.close,
            { borderColor: colors.line, backgroundColor: colors.panel },
            pressed && { transform: [{ scale: 0.94 }] },
          ]}
        >
          <Icon name="close" size={18} color={colors.ink} strokeWidth={1.9} />
        </Pressable>
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.body, { paddingBottom: 28 + bottomInset }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
        {footer}
      </ScrollView>
    </View>
  );
}

export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const [mounted, setMounted] = useState(open);
  const sheetH = useRef(winH);
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (open) {
      setMounted(true);
      fade.setValue(0);
      slide.setValue(1);
      Animated.parallel([
        Animated.timing(fade, { toValue: 1, duration: 250, easing: EASE, useNativeDriver: NATIVE }),
        Animated.timing(slide, { toValue: 0, duration: 350, easing: EASE, useNativeDriver: NATIVE }),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(fade, { toValue: 0, duration: 250, easing: EASE, useNativeDriver: NATIVE }),
        Animated.timing(slide, { toValue: 1, duration: 350, easing: EASE, useNativeDriver: NATIVE }),
      ]).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [0, sheetH.current * 1.02] });

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[styles.backdrop, webBlur, { opacity: fade }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      </Animated.View>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.dock}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[styles.dockInner, { transform: [{ translateY }] }]}
          onLayout={(e) => {
            sheetH.current = e.nativeEvent.layout.height || winH;
          }}
        >
          <DrawerSheet title={title} subtitle={subtitle} onClose={onClose} footer={footer} bottomInset={insets.bottom}>
            {children}
          </DrawerSheet>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const webBlur = (Platform.OS === "web" ? { backdropFilter: "blur(4px)" } : {}) as ViewStyle;

const styles = StyleSheet.create({
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: `rgba(${SHADE},0.4)` },
  dock: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, justifyContent: "flex-end" },
  dockInner: { maxHeight: "86%" },
  sheet: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    flexShrink: 1,
    shadowOpacity: 0.2,
    shadowRadius: 25,
    shadowOffset: { width: 0, height: -20 },
    elevation: 16,
  },
  handle: {
    position: "absolute",
    top: 9,
    alignSelf: "center",
    width: 42,
    height: 5,
    borderRadius: 9,
    zIndex: 1,
  },
  head: {
    paddingTop: 22,
    paddingHorizontal: 18,
    paddingBottom: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  headText: { flex: 1, minWidth: 0 },
  title: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, letterSpacing: -0.36 },
  sub: { fontSize: 12, lineHeight: 18, marginTop: 3 },
  close: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingTop: 4, paddingHorizontal: 18 },
});
