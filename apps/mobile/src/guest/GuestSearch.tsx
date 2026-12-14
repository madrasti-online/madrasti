import { MapPin, Search, SearchX } from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import {
  countryLabel,
  directoryApi,
  loadGuestPlaces,
  type DirectorySchool,
  type DirectoryTutor,
  type PlaceCountry,
} from "../api/directory";
import { userMessageFromError } from "../api/client";
import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";

type Row =
  | { kind: "school"; id: string; title: string; city: string; detail: string }
  | { kind: "tutor"; id: string; title: string; city: string; detail: string };

export function GuestSearch() {
  const { t, locale } = useI18n();
  const [q, setQ] = useState("");
  const [schoolsOn, setSchoolsOn] = useState(true);
  const [tutorsOn, setTutorsOn] = useState(true);
  const [places, setPlaces] = useState<PlaceCountry[]>([]);
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [locNote, setLocNote] = useState("");

  const cities = useMemo(
    () => places.find((item) => item.code === country)?.cities ?? [],
    [places, country],
  );

  const loadPlaces = async (fillSearch: boolean) => {
      const data = await loadGuestPlaces();
    setPlaces(data.countries);
    const preferred = data.countries.find((item) => item.code === "GB")?.code || data.countries[0]?.code || "";
    setCountry(preferred);
    const london = data.countries.find((item) => item.code === preferred)?.cities.find((name) => name === "London");
    setCity(london || "");
    if (fillSearch && preferred) setQ(countryLabel(preferred, locale));
    return data;
  };

  const loadRows = async (nextCountry: string, nextCity: string, nextQ: string) => {
    const params = { q: nextQ.trim() || undefined, country: nextCountry || undefined, city: nextCity || undefined };
    const [schools, tutors] = await Promise.all([
      schoolsOn ? directoryApi.schools(params) : Promise.resolve([] as DirectorySchool[]),
      tutorsOn ? directoryApi.tutors(params) : Promise.resolve([] as DirectoryTutor[]),
    ]);
    const next: Row[] = [];
    if (schoolsOn) {
      for (const school of schools) {
        next.push({
          kind: "school",
          id: `s-${school.id}`,
          title: locale === "ar" && school.name_ar ? school.name_ar : school.name,
          city: school.city || "",
          detail: school.description || "",
        });
      }
    }
    if (tutorsOn) {
      for (const tutor of tutors) {
        next.push({
          kind: "tutor",
          id: `t-${tutor.id}`,
          title: locale === "ar" && tutor.display_name_ar ? tutor.display_name_ar : tutor.display_name,
          city: tutor.city || "",
          detail: tutor.subjects || tutor.bio || "",
        });
      }
    }
    setRows(next);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr("");
      try {
        const data = await loadPlaces(true);
        if (cancelled) return;
        const preferred = data.countries.find((item) => item.code === "GB")?.code || data.countries[0]?.code || "";
        const london = data.countries.find((item) => item.code === preferred)?.cities.find((name) => name === "London") || "";
        await loadRows(preferred, london, preferred ? countryLabel(preferred, locale) : "");
      } catch (e) {
        if (!cancelled) setErr(userMessageFromError(e, t("guest.load_failed")) || t("guest.load_failed"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // First paint only. Filter changes call loadRows directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const apply = async (patch: { country?: string; city?: string; q?: string; schools?: boolean; tutors?: boolean }) => {
    const nextCountry = patch.country ?? country;
    const nextCity = patch.city ?? city;
    const nextQ = patch.q ?? q;
    if (patch.country != null) setCountry(patch.country);
    if (patch.city != null) setCity(patch.city);
    if (patch.q != null) setQ(patch.q);
    if (patch.schools != null) setSchoolsOn(patch.schools);
    if (patch.tutors != null) setTutorsOn(patch.tutors);
    setLoading(true);
    setErr("");
    try {
      const params = { q: nextQ.trim() || undefined, country: nextCountry || undefined, city: nextCity || undefined };
      const wantSchools = patch.schools ?? schoolsOn;
      const wantTutors = patch.tutors ?? tutorsOn;
      const [schools, tutors] = await Promise.all([
        wantSchools ? directoryApi.schools(params) : Promise.resolve([] as DirectorySchool[]),
        wantTutors ? directoryApi.tutors(params) : Promise.resolve([] as DirectoryTutor[]),
      ]);
      const next: Row[] = [];
      for (const school of schools) {
        next.push({
          kind: "school",
          id: `s-${school.id}`,
          title: locale === "ar" && school.name_ar ? school.name_ar : school.name,
          city: school.city || "",
          detail: school.description || "",
        });
      }
      for (const tutor of tutors) {
        next.push({
          kind: "tutor",
          id: `t-${tutor.id}`,
          title: locale === "ar" && tutor.display_name_ar ? tutor.display_name_ar : tutor.display_name,
          city: tutor.city || "",
          detail: tutor.subjects || tutor.bio || "",
        });
      }
      setRows(next);
    } catch (e) {
      setErr(userMessageFromError(e, t("guest.load_failed")) || t("guest.load_failed"));
    } finally {
      setLoading(false);
    }
  };

  const findLocation = async () => {
    setLocNote("");
    try {
      const data = await loadGuestPlaces();
      setPlaces(data.countries);
      const code = (data.visitor_country || "").toUpperCase();
      const known = data.countries.find((item) => item.code === code);
      if (!known) {
        setLocNote(t("guest.location_missing"));
        return;
      }
      const label = countryLabel(known.code, locale);
      const nextCity = known.cities.includes(city) ? city : "";
      await apply({ country: known.code, city: nextCity, q: label });
    } catch {
      setLocNote(t("guest.location_missing"));
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.hero}>
        <Text style={styles.note}>{t("guest.browse_note")}</Text>
        <Text style={styles.heroTitle}>{t("guest.find_title")}</Text>
        <Text style={styles.heroSub}>{t("guest.find_sub")}</Text>
      </View>
      <View style={styles.search}>
        <Search size={16} color={lightTokens.brand} />
        <TextInput
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => void apply({ q })}
          placeholder={t("guest.search_ph")}
          placeholderTextColor={lightTokens.muted}
          style={styles.input}
        />
      </View>
      <Pressable onPress={() => void findLocation()} style={styles.locate}>
        <MapPin size={14} color={lightTokens.brandDeep} />
        <Text style={styles.locateText}>{t("guest.find_location")}</Text>
      </Pressable>
      {locNote ? <Text style={styles.noteText}>{locNote}</Text> : null}

      <Text style={styles.label}>{t("guest.looking")}</Text>
      <View style={styles.toggles}>
        <Pressable
          onPress={() => void apply({ schools: !schoolsOn })}
          style={[styles.toggle, schoolsOn && styles.toggleOn]}
          accessibilityRole="switch"
          accessibilityState={{ checked: schoolsOn }}
        >
          <Text style={[styles.toggleText, schoolsOn && styles.toggleTextOn]}>{t("guest.schools")}</Text>
        </Pressable>
        <Pressable
          onPress={() => void apply({ tutors: !tutorsOn })}
          style={[styles.toggle, tutorsOn && styles.toggleOn]}
          accessibilityRole="switch"
          accessibilityState={{ checked: tutorsOn }}
        >
          <Text style={[styles.toggleText, tutorsOn && styles.toggleTextOn]}>{t("guest.tutors")}</Text>
        </Pressable>
      </View>

      <Text style={styles.label}>{t("guest.country")}</Text>
      <View style={styles.chips}>
        {places.map((item) => {
          const on = item.code === country;
          return (
            <Pressable
              key={item.code}
              onPress={() => {
                const label = countryLabel(item.code, locale);
                const nextCity = item.cities.includes("London") && item.code === "GB" ? "London" : "";
                void apply({ country: item.code, city: nextCity, q: label });
              }}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{countryLabel(item.code, locale)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.label}>{t("guest.city")}</Text>
      <View style={styles.chips}>
        <Pressable onPress={() => void apply({ city: "" })} style={[styles.chip, !city && styles.chipOn]}>
          <Text style={[styles.chipText, !city && styles.chipTextOn]}>{t("guest.all_cities")}</Text>
        </Pressable>
        {cities.map((name) => {
          const on = name === city;
          return (
            <Pressable key={name} onPress={() => void apply({ city: name })} style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{name}</Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? <ActivityIndicator color={lightTokens.brand} /> : null}
      {err ? <Text style={styles.err}>{err}</Text> : null}
      {!loading && !err ? <Text style={styles.count}>{rows.length} {t("guest.results")}</Text> : null}
      {rows.map((row) => (
        <View key={row.id} style={styles.card}>
          <Text style={styles.kind}>{row.kind === "school" ? t("guest.schools") : t("guest.tutors")}</Text>
          <Text style={styles.cardTitle}>{row.title}</Text>
          {row.city ? <Text style={styles.cardCity}>{row.city}</Text> : null}
          {row.detail ? <Text style={styles.cardDetail} numberOfLines={2}>{row.detail}</Text> : null}
        </View>
      ))}
      {!loading && !err && rows.length === 0 ? (
        <View style={styles.empty}>
          <SearchX size={28} color={lightTokens.brand} />
          <Text style={styles.emptyTitle}>{t("guest.empty")}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  hero: { borderRadius: 26, backgroundColor: lightTokens.brandSoft, padding: 16, gap: 6 },
  note: { alignSelf: "flex-start", backgroundColor: lightTokens.panel, color: lightTokens.brand, fontSize: 10, fontWeight: "700", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: "hidden" },
  heroTitle: { fontSize: 20, fontWeight: "700", color: lightTokens.ink },
  heroSub: { fontSize: 12, color: lightTokens.muted, lineHeight: 18 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: lightTokens.panel, borderRadius: 22, borderWidth: 1, borderColor: lightTokens.line, paddingHorizontal: 14, paddingVertical: 12 },
  input: { flex: 1, fontSize: 14, color: lightTokens.ink, padding: 0 },
  locate: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 },
  locateText: { color: lightTokens.brandDeep, fontWeight: "700", fontSize: 13 },
  noteText: { color: lightTokens.saffronInk, fontSize: 12 },
  label: { marginTop: 4, fontSize: 11, fontWeight: "800", letterSpacing: 0.6, color: lightTokens.muted },
  toggles: { flexDirection: "row", gap: 8 },
  toggle: { borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingHorizontal: 14, paddingVertical: 8 },
  toggleOn: { backgroundColor: lightTokens.select, borderColor: lightTokens.select },
  toggleText: { fontWeight: "700", color: lightTokens.muted },
  toggleTextOn: { color: lightTokens.onSelect },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: lightTokens.brand, borderColor: lightTokens.brand },
  chipText: { fontSize: 12, fontWeight: "700", color: lightTokens.muted },
  chipTextOn: { color: "#fff" },
  count: { fontWeight: "700", color: lightTokens.ink },
  card: { borderRadius: 20, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 14, gap: 4 },
  kind: { fontSize: 10, fontWeight: "800", color: lightTokens.brand },
  cardTitle: { fontSize: 16, fontWeight: "700", color: lightTokens.ink },
  cardCity: { fontSize: 12, color: lightTokens.muted },
  cardDetail: { fontSize: 12, color: lightTokens.ink },
  empty: { alignItems: "center", gap: 8, padding: 24 },
  emptyTitle: { fontWeight: "700", color: lightTokens.ink },
  err: { color: lightTokens.rose, fontSize: 13 },
});
