import React, { useRef, useState } from "react";
import { Dimensions, Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { userMessageFromError } from "../api/client";
import { useI18n } from "../i18n";
import { useTheme } from "../theme/ThemeContext";
import { Button, Field } from "./ui";
import { Icon, type IconName } from "./icons/Icon";

export type LearningMode = "school" | "self_study" | "tutor";

export type HeaderKid = {
  id: number;
  name: string;
  hasPin: boolean;
};

type Props = {
  modes: LearningMode[];
  mode: LearningMode | null;
  onMode: (mode: LearningMode) => void;
  kids: HeaderKid[];
  onKidPin: (kid: HeaderKid, pin: string) => Promise<void>;
  onSetKidPin?: (kid: HeaderKid, pin: string) => Promise<void>;
  parentName?: string;
  childMode?: boolean;
  activeKidId?: number | null;
  onParentPin?: (pin: string) => Promise<void>;
};

type Anchor = { top: number; left: number; width: number };

const MODE_KEY: Record<LearningMode, string> = {
  school: "parent.mode_school",
  self_study: "parent.mode_self",
  tutor: "parent.mode_tutor",
};

const MODE_ICON: Record<LearningMode, IconName> = {
  school: "book",
  self_study: "spark",
  tutor: "headphones",
};

const AVATAR_TONES = ["brand", "saffron", "sky"] as const;
const STUDENT_ICONS: IconName[] = ["user", "star", "book", "spark"];
const MENU_W = 280;

function placeMenu(x: number, y: number, width: number, height: number, isRtl: boolean): Anchor {
  const winW = Dimensions.get("window").width;
  const phone = typeof document !== "undefined" ? document.getElementById("madrasti-phone")?.getBoundingClientRect() : null;
  const minX = phone ? phone.left + 12 : 12;
  const maxRight = phone ? phone.right - 12 : winW - 12;
  const menuW = Math.min(MENU_W, Math.max(220, maxRight - minX));
  let left = isRtl ? x : x + width - menuW;
  left = Math.max(minX, Math.min(left, maxRight - menuW));
  return { top: y + height + 8, left, width: menuW };
}

export function ParentHeaderTools({
  modes,
  mode,
  onMode,
  kids,
  onKidPin,
  onSetKidPin,
  parentName,
  childMode = false,
  activeKidId = null,
  onParentPin,
}: Props) {
  const { t, isRtl } = useI18n();
  const { colors } = useTheme();
  const modeRef = useRef<React.ComponentRef<typeof View>>(null);
  const kidsRef = useRef<React.ComponentRef<typeof View>>(null);
  const [menu, setMenu] = useState<"mode" | "kids" | null>(null);
  const [anchor, setAnchor] = useState<Anchor>({ top: 72, left: 16, width: MENU_W });
  const [kid, setKid] = useState<HeaderKid | null>(null);
  const [parentGate, setParentGate] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pinReady, setPinReady] = useState<number[]>([]);
  const showMode = modes.length > 0;
  const modeIcon = MODE_ICON[mode || modes[0] || "school"];
  const showKids = kids.length > 0;
  if (!showMode && !showKids) return null;

  const close = () => {
    setMenu(null);
    setKid(null);
    setParentGate(false);
    setPin("");
    setError("");
  };
  const kidHasPin = (row: HeaderKid) => row.hasPin || pinReady.includes(row.id);

  const open = (which: "mode" | "kids", ref: React.RefObject<React.ComponentRef<typeof View> | null>) => {
    const node = ref.current as { measureInWindow?: (cb: (x: number, y: number, width: number, height: number) => void) => void } | null;
    if (!node?.measureInWindow) {
      setMenu(which);
      return;
    }
    node.measureInWindow((x, y, width, height) => {
      setAnchor(placeMenu(x, y, width, height, isRtl));
      setMenu(which);
    });
  };

  const submitPin = async () => {
    if (!kid) return;
    setBusy(true);
    setError("");
    try {
      await onKidPin(kid, pin);
      close();
    } catch (err) {
      setError(userMessageFromError(err, t("parent.pin_wrong")) || t("parent.pin_wrong"));
    } finally {
      setBusy(false);
    }
  };

  const submitParentPin = async () => {
    if (!onParentPin) return;
    setBusy(true);
    setError("");
    try {
      await onParentPin(pin);
      close();
    } catch (err) {
      setError(userMessageFromError(err, t("parent.pin_wrong")) || t("parent.pin_wrong"));
    } finally {
      setBusy(false);
    }
  };

  const savePin = async () => {
    if (!kid || !onSetKidPin) return;
    if (!/^\d{4}$/.test(pin)) {
      setError(t("parent.pin_digits"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSetKidPin(kid, pin);
      setPinReady((ids) => (ids.includes(kid.id) ? ids : [...ids, kid.id]));
      setKid({ ...kid, hasPin: true });
      setPin("");
    } catch (err) {
      setError(userMessageFromError(err, t("common.error")) || t("common.error"));
    } finally {
      setBusy(false);
    }
  };

  const toneBg = (index: number) => {
    const tone = AVATAR_TONES[index % AVATAR_TONES.length];
    if (tone === "saffron") return colors.saffronSoft;
    if (tone === "sky") return colors.skySoft;
    return colors.brandSoft;
  };
  const toneInk = (index: number) => {
    const tone = AVATAR_TONES[index % AVATAR_TONES.length];
    if (tone === "saffron") return colors.saffronInk || colors.ink;
    if (tone === "sky") return colors.sky || colors.brand;
    return colors.brand;
  };

  return (
    <>
      {showMode ? (
        <View ref={modeRef} collapsable={false}>
          <Pressable
            onPress={() => open("mode", modeRef)}
            style={[styles.iconBtn, { borderColor: colors.line, backgroundColor: colors.panel }]}
            accessibilityRole="button"
            accessibilityLabel={t("parent.learning_mode")}
          >
            <Icon name={modeIcon} size={18} color={colors.ink} strokeWidth={1.9} />
          </Pressable>
        </View>
      ) : null}
      {showKids ? (
        <View ref={kidsRef} collapsable={false}>
          <Pressable
            onPress={() => open("kids", kidsRef)}
            style={[styles.iconBtn, { borderColor: colors.line, backgroundColor: colors.panel }]}
            accessibilityRole="button"
            accessibilityLabel={t("parent.switch_user")}
          >
            <Icon name="people" size={18} color={colors.ink} strokeWidth={1.9} />
          </Pressable>
        </View>
      ) : null}
      <Modal visible={menu !== null} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close}>
          <Pressable
            style={[
              styles.menu,
              {
                backgroundColor: colors.panel,
                borderColor: colors.line,
                top: anchor.top,
                left: anchor.left,
                width: anchor.width,
              },
            ]}
            onPress={() => undefined}
          >
            {menu === "mode" ? (
              <>
                <View style={[styles.head, isRtl && styles.rowRtl]}>
                  <View style={[styles.headIcon, { backgroundColor: colors.brandSoft }]}>
                    <Icon name="book" size={16} color={colors.brand} strokeWidth={1.9} />
                  </View>
                  <Text style={[styles.title, { color: colors.ink, textAlign: isRtl ? "right" : "left" }]}>
                    {t("parent.learning_mode")}
                  </Text>
                </View>
                {modes.map((item) => {
                  const on = mode === item;
                  return (
                    <Pressable
                      key={item}
                      onPress={() => {
                        onMode(item);
                        close();
                      }}
                      style={[styles.row, isRtl && styles.rowRtl, on && { backgroundColor: colors.brandSoft }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                    >
                      <View style={[styles.modeIcon, { backgroundColor: on ? colors.panel : colors.bg }]}>
                        <Icon name={MODE_ICON[item]} size={18} color={colors.brand} strokeWidth={1.9} />
                      </View>
                      <Text style={[styles.rowText, { color: colors.ink, textAlign: isRtl ? "right" : "left" }]}>
                        {t(MODE_KEY[item])}
                      </Text>
                      {on ? <Icon name="check" size={16} color={colors.brand} strokeWidth={2} /> : null}
                    </Pressable>
                  );
                })}
              </>
            ) : null}
            {menu === "kids" && !kid && !parentGate ? (
              <>
                <View style={[styles.head, isRtl && styles.rowRtl]}>
                  <View style={[styles.headIcon, { backgroundColor: colors.saffronSoft }]}>
                    <Icon name="people" size={16} color={colors.ink} strokeWidth={1.9} />
                  </View>
                  <Text style={[styles.title, { color: colors.ink, textAlign: isRtl ? "right" : "left" }]}>
                    {t("parent.switch_user")}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    if (!childMode) {
                      close();
                      return;
                    }
                    setParentGate(true);
                    setPin("");
                    setError("");
                  }}
                  style={[styles.row, isRtl && styles.rowRtl, !childMode && { backgroundColor: colors.brandSoft }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !childMode }}
                >
                  <View style={[styles.avatar, { backgroundColor: colors.brandSoft }]}>
                    <Icon name="user" size={18} color={colors.brand} strokeWidth={1.9} />
                  </View>
                  <Text style={[styles.rowText, { color: colors.ink, textAlign: isRtl ? "right" : "left" }]}>
                    {`${parentName || t("role.parent")} - ${t("role.parent")}`}
                  </Text>
                  {!childMode ? <Icon name="check" size={16} color={colors.brand} strokeWidth={2} /> : <Icon name="lock" size={15} color={colors.muted} strokeWidth={1.9} />}
                </Pressable>
                {kids.map((row, index) => {
                  const on = childMode && activeKidId === row.id;
                  return (
                    <Pressable
                      key={row.id}
                      onPress={() => {
                        if (on) {
                          close();
                          return;
                        }
                        setKid(row);
                        setPin("");
                        setError("");
                      }}
                      style={[styles.row, isRtl && styles.rowRtl, on && { backgroundColor: colors.brandSoft }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                    >
                      <View style={[styles.avatar, { backgroundColor: toneBg(index) }]}>
                        <Icon name={STUDENT_ICONS[index % STUDENT_ICONS.length]} size={18} color={toneInk(index)} strokeWidth={1.9} />
                      </View>
                      <Text style={[styles.rowText, { color: colors.ink, textAlign: isRtl ? "right" : "left" }]}>
                        {`${row.name} - ${t("role.student")}`}
                      </Text>
                      {on ? (
                        <Icon name="check" size={16} color={colors.brand} strokeWidth={2} />
                      ) : (
                        <Icon name={kidHasPin(row) ? "lock" : "plus"} size={15} color={kidHasPin(row) ? colors.muted : colors.brand} strokeWidth={1.9} />
                      )}
                    </Pressable>
                  );
                })}
              </>
            ) : null}
            {menu === "kids" && parentGate ? (
              <>
                <View style={[styles.head, isRtl && styles.rowRtl]}>
                  <View style={[styles.avatar, { backgroundColor: colors.brandSoft }]}>
                    <Icon name="user" size={18} color={colors.brand} strokeWidth={1.9} />
                  </View>
                  <Text style={[styles.title, { color: colors.ink, textAlign: isRtl ? "right" : "left" }]}>
                    {`${parentName || t("role.parent")} - ${t("role.parent")}`}
                  </Text>
                </View>
                <Field
                  label={t("parent.pin")}
                  value={pin}
                  onChangeText={(value) => setPin(value.replace(/\D/g, "").slice(0, 4))}
                  secureTextEntry
                  keyboardType="number-pad"
                />
                {error ? <Text style={{ color: colors.rose, textAlign: isRtl ? "right" : "left" }}>{error}</Text> : null}
                <Button label={t("parent.back_parent")} loading={busy} disabled={pin.length !== 4} onPress={() => void submitParentPin()} />
                <Button label={t("common.cancel")} variant="secondary" onPress={close} />
              </>
            ) : null}
            {menu === "kids" && kid ? (
              <>
                <View style={[styles.head, isRtl && styles.rowRtl]}>
                  <View style={[styles.avatar, { backgroundColor: colors.brandSoft }]}>
                    <Icon name="user" size={18} color={colors.brand} strokeWidth={1.9} />
                  </View>
                  <Text style={[styles.title, { color: colors.ink, textAlign: isRtl ? "right" : "left" }]}>{`${kid.name} - ${t("role.student")}`}</Text>
                </View>
                {kidHasPin(kid) ? (
                  <Field
                    label={t("parent.kid_pin")}
                    value={pin}
                    onChangeText={(value) => setPin(value.replace(/\D/g, "").slice(0, 4))}
                    secureTextEntry
                    keyboardType="number-pad"
                  />
                ) : (
                  <>
                    <View style={[styles.head, isRtl && styles.rowRtl]}>
                      <View style={[styles.headIcon, { backgroundColor: colors.brandSoft }]}>
                        <Icon name="plus" size={16} color={colors.brand} strokeWidth={1.9} />
                      </View>
                      <Text style={[styles.title, { color: colors.ink, textAlign: isRtl ? "right" : "left" }]}>
                        {t("parent.set_kid_pin")}
                      </Text>
                    </View>
                    <Field
                      label={t("parent.set_kid_pin")}
                      value={pin}
                      onChangeText={(value) => setPin(value.replace(/\D/g, "").slice(0, 4))}
                      secureTextEntry
                      keyboardType="number-pad"
                    />
                  </>
                )}
                {error ? <Text style={{ color: colors.rose, textAlign: isRtl ? "right" : "left" }}>{error}</Text> : null}
                {kidHasPin(kid) ? (
                  <Button label={t("parent.open_kid")} loading={busy} disabled={pin.length !== 4} onPress={() => void submitPin()} />
                ) : (
                  <Button label={t("parent.save_kid_pin")} loading={busy} disabled={pin.length !== 4 || !onSetKidPin} onPress={() => void savePin()} />
                )}
                <Button label={t("common.cancel")} variant="secondary" onPress={close} />
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  backdrop: { flex: 1, backgroundColor: "rgba(18,51,58,0.28)" },
  menu: {
    position: "absolute",
    width: MENU_W,
    borderRadius: 20,
    borderWidth: 1,
    padding: 12,
    gap: 8,
    shadowColor: "#12333a",
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  headIcon: {
    width: 32,
    height: 32,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { flex: 1, fontSize: 15, fontWeight: "800" },
  row: {
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  rowRtl: { flexDirection: "row-reverse" },
  modeIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: { flex: 1, fontSize: 14, fontWeight: "700" },
});
