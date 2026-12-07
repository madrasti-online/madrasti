/**
 * Private tutor · drawer contents — exact port of the zip's `tutorDrawer(type, …)`
 * (pages/tutorDrawer.js): `tutorNew` (Create class, + `tutorCreate()` validation) and
 * `tutorCancel` (Cancel class, + `cancelTutorSession()` validation). Only the `.drawer-body`
 * is rendered here; the title/subtitle go to the shared Drawer shell (see `*DrawerTitle`).
 */
import React, { useState } from "react";
import { View } from "react-native";

import { DAYS, type TutorClass, type TutorSession } from "./model";
import { InputField, Muted, SelectField, SessionActions, ToggleRow, ZBtn } from "./parts";

const createLabels = {
  title: "Create class",
  sub: "Set it up and choose whether to sell it in the market.",
  name: "Class name",
  namePlaceholder: "e.g. Arabic Conversation",
  level: "Level",
  format: "Format",
  day: "Day",
  startTime: "Start time",
  length: "Length (min)",
  price: "Price per seat (£)",
  seats: "Seats",
  sellInMarket: "Sell in market",
  create: "Create class",
  errName: "Add a class name",
  errPrice: "Set a price above £0",
  errSeats: "At least 1 seat",
};

export const LEVELS = ["Beginner", "Intermediate", "Advanced", "All levels"];
export const MODES = ["Online", "In person"];

export function tutorCreateDrawerTitle(labels?: Partial<typeof createLabels>) {
  const L = { ...createLabels, ...(labels || {}) };
  return { title: L.title, sub: L.sub };
}

export type TutorCreateClassDrawerProps = {
  /** Valid new class (zip pushes it with `booked: 0`, closes the drawer and opens Classes). */
  onCreate: (cls: Omit<TutorClass, "id">) => void;
  /** Toast for invalid input (zip `showToast`). */
  onInvalid: (message: string) => void;
  days?: string[];
  levels?: string[];
  modes?: string[];
  labels?: Partial<typeof createLabels>;
};

export function TutorCreateClassDrawer(p: TutorCreateClassDrawerProps) {
  const L = { ...createLabels, ...(p.labels || {}) };
  const days = p.days ?? DAYS;
  const levels = p.levels ?? LEVELS;
  const modes = p.modes ?? MODES;
  const [name, setName] = useState("");
  const [level, setLevel] = useState(LEVELS[0]!);
  const [mode, setMode] = useState(MODES[0]!);
  const [day, setDay] = useState(0);
  const [time, setTime] = useState("17:00");
  const [mins, setMins] = useState("60");
  const [price, setPrice] = useState("15");
  const [seats, setSeats] = useState("8");
  const [listed, setListed] = useState(true);

  const create = () => {
    const n = name.trim();
    const pr = Number(price.trim());
    const se = Number(seats.trim());
    if (!n) return p.onInvalid(L.errName);
    if (!(pr > 0)) return p.onInvalid(L.errPrice);
    if (!(se >= 1)) return p.onInvalid(L.errSeats);
    p.onCreate({
      name: n.slice(0, 80),
      level,
      mode,
      day,
      time: time.trim() || "17:00",
      mins: Number(mins.trim()) || 60,
      price: pr,
      seats: se,
      booked: 0,
      listed,
    });
  };

  return (
    <View>
      <InputField label={L.name} value={name} onChangeText={setName} maxLength={80} placeholder={L.namePlaceholder} />
      <SelectField label={L.level} value={level} onChange={setLevel} options={LEVELS.map((v, i) => ({ value: v, label: levels[i] ?? v }))} />
      <SelectField label={L.format} value={mode} onChange={setMode} options={MODES.map((v, i) => ({ value: v, label: modes[i] ?? v }))} />
      <SelectField label={L.day} value={day} onChange={setDay} options={days.map((d, i) => ({ value: i, label: d }))} />
      <InputField label={L.startTime} value={time} onChangeText={setTime} placeholder="17:00" />
      <InputField label={L.length} value={mins} onChangeText={setMins} keyboardType="numeric" />
      <InputField label={L.price} value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
      <InputField label={L.seats} value={seats} onChangeText={setSeats} keyboardType="numeric" />
      {/* the label's 10px top margin collapses into the field's 12px margin-bottom */}
      <View style={{ marginTop: -10 }}>
        <ToggleRow label={L.sellInMarket} value={listed} onValueChange={setListed} />
      </View>
      <ZBtn variant="primary" full label={L.create} onPress={create} />
    </View>
  );
}

const cancelLabels = {
  title: "Cancel class",
  intro: "This cancels this session only, not your recurring class. Demo message only — no notification is sent.",
  message: "Cancellation message",
  placeholder: "Explain why this class is cancelled…",
  keep: "Keep class",
  confirm: "Confirm cancellation",
  error: "Write a cancellation message (up to 500 characters).",
};

export function tutorCancelDrawerTitle(session: Pick<TutorSession, "name" | "time">, labels?: Partial<typeof cancelLabels>) {
  const L = { ...cancelLabels, ...(labels || {}) };
  return { title: L.title, sub: `${session.name} · ${session.time}` };
}

export type TutorCancelSessionDrawerProps = {
  /** `closeDrawer()` */
  onKeep: () => void;
  /** Valid message (1–500 chars, trimmed). */
  onConfirm: (message: string) => void;
  labels?: Partial<typeof cancelLabels>;
};

export function TutorCancelSessionDrawer(p: TutorCancelSessionDrawerProps) {
  const L = { ...cancelLabels, ...(p.labels || {}) };
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const confirm = () => {
    const m = message.trim();
    if (!m || m.length > 500) return setError(L.error);
    setError("");
    p.onConfirm(m);
  };
  return (
    <View>
      <Muted>{L.intro}</Muted>
      <InputField label={L.message} value={message} onChangeText={setMessage} multiline maxLength={500} placeholder={L.placeholder} style={{ marginTop: 22 }} />
      {error ? <Muted>{error}</Muted> : null}
      {/* `.session-actions` margin-top 12 collapses with the field's 12px when no error is shown */}
      <SessionActions style={{ marginTop: error ? 12 : 0 }}>
        <ZBtn label={L.keep} onPress={p.onKeep} />
        <ZBtn variant="primaryDanger" label={L.confirm} onPress={confirm} />
      </SessionActions>
    </View>
  );
}
