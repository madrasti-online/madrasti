import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { userMessageFromError } from "../../api/client";
import {
  roleDashboard,
  type Agenda,
  type AgendaRole,
} from "../../api/roleDashboard";
import { Button, Card, Empty, ListItem, Title } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import {
  dateKey,
  dayItems,
  learnerCanJoin,
  shift,
  weekOf,
} from "./agendaDates";

export function useAgenda(
  role: AgendaRole,
  date: Date,
  refresh: number,
  childId?: number | null,
) {
  const [agenda, setAgenda] = useState<Agenda | null>(null);
  const [error, setError] = useState("");
  const [weekStart] = weekOf(date);
  const start = weekStart!.getTime();
  useEffect(() => {
    let active = true;
    let fetching = false;
    setAgenda(null);
    setError("");
    if (role === "tutor") return;
    const fetchAgenda = async () => {
      if (fetching) return;
      fetching = true;
      try {
        const data = await roleDashboard.agenda(role, new Date(start), shift(new Date(start), 14), childId);
        if (active) { setAgenda(data); setError(""); }
      } catch (e) {
        if (active) setError(userMessageFromError(e, "Could not load timetable."));
      } finally { fetching = false; }
    };
    void fetchAgenda();
    const timer = setInterval(fetchAgenda, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [start, role, refresh, childId]);
  return { agenda, error };
}

export function DateSelector({
  date,
  select,
  previous = true,
  next = true,
}: {
  date: Date;
  select: (d: Date) => void;
  previous?: boolean;
  next?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Button
          label="‹ Week"
          variant="secondary"
          disabled={!previous}
          onPress={() => select(shift(date, -7))}
        />
        <Button
          label="Today"
          variant="soft"
          onPress={() => select(shift(new Date(), 0))}
        />
        <Button
          label="Week ›"
          variant="secondary"
          disabled={!next}
          onPress={() => select(shift(date, 7))}
        />
      </View>
      <View style={{ flexDirection: "row", gap: 3 }}>
        {weekOf(date).map((d) => {
          const selected = dateKey(date) === dateKey(d);
          return (
            <Pressable
              key={dateKey(d)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={d.toLocaleDateString(undefined, {
                dateStyle: "full",
              })}
              style={{
                flex: 1,
                paddingVertical: 9,
                alignItems: "center",
                backgroundColor: selected ? colors.select : colors.panel,
                borderRadius: 12,
              }}
              onPress={() => select(d)}
            >
              <Text style={{ color: selected ? colors.onSelect : colors.ink }}>
                {d.toLocaleDateString(undefined, { weekday: "short" })}
              </Text>
              <Text
                style={{
                  color: selected ? colors.onSelect : colors.ink,
                  fontWeight: "700",
                }}
              >
                {d.getDate()}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function RoleCalendar({
  agenda,
  date,
  select,
  role,
  onRoom,
  classId,
  onClear,
  error,
}: {
  agenda: Agenda | null;
  date: Date;
  select: (d: Date) => void;
  role: AgendaRole;
  onRoom: (id?: number, classId?: number) => void;
  classId?: number | null;
  onClear: () => void;
  error: string;
}) {
  const items = dayItems(agenda, date).filter(
    (r) => !classId || r.classId === classId,
  );
  return (
    <View style={{ gap: 12 }}>
      <Title>
        {date.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
      </Title>
      <DateSelector date={date} select={select} />
      {classId ? (
        <Button label="Show all classes" variant="soft" onPress={onClear} />
      ) : null}
      <Card>
        {items.map((item) => {
          const s = item.session;
          const action =
            learnerCanJoin(s) ||
            (role === "teacher" &&
              s?.delivery_mode === "online" &&
              s.status === "scheduled");
          return (
            <View key={item.key}>
              <ListItem
                title={item.title}
                subtitle={[item.time, item.detail].join(" · ")}
              />
              {s && action ? (
                <Button
                  label={
                    role !== "teacher" || s.status === "live"
                      ? "Join"
                      : "Start class"
                  }
                  onPress={() => onRoom(s.id, item.classId ?? undefined)}
                />
              ) : !s && item.classId && role === "teacher" && dateKey(date) === dateKey(new Date()) ? (
                <Button label="Open classroom" onPress={() => onRoom(undefined, item.classId!)} />
              ) : null}
            </View>
          );
        })}
        {!items.length ? (
          <Empty
            text={
              error ||
              (!agenda ? "Loading timetable…" : "No sessions on this date.")
            }
          />
        ) : null}
      </Card>
    </View>
  );
}
