import * as Location from "expo-location";
import { MapPin, Search, SearchX, SlidersHorizontal } from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  countryLabel,
  directoryApi,
  loadGuestPlaces,
  mediaUrl,
  type DirectorySchool,
  type DirectoryTutor,
  type PlaceCountry,
} from "../api/directory";
import { userMessageFromError } from "../api/client";
import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";

const PAGE_SIZE = 10;

type Row = {
  kind: "school" | "tutor";
  slug: string;
  title: string;
  city: string;
  detail: string;
  image: string;
  latitude: number | null;
  longitude: number | null;
  rate: string;
};

type Here = { latitude: number; longitude: number };

function listed(slug: string): boolean {
  return !slug.startsWith("test-") && !slug.startsWith("demo-");
}

function publicText(value: string): string {
  return value.replace(/\s*Soft-launch demo listing\s*[—-]\s*edit freely\s*$/i, "").trim();
}

function kmBetween(here: Here, latitude: number, longitude: number): number {
  const rad = Math.PI / 180;
  const dLat = (latitude - here.latitude) * rad;
  const dLng = (longitude - here.longitude) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(here.latitude * rad) * Math.cos(latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function formatKm(km: number): string {
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

export function GuestSearch() {
  const { t, locale } = useI18n();
  const [q, setQ] = useState("");
  const [schoolsOn, setSchoolsOn] = useState(true);
  const [tutorsOn, setTutorsOn] = useState(true);
  const [places, setPlaces] = useState<PlaceCountry[]>([]);
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [draftCountry, setDraftCountry] = useState("");
  const [draftCity, setDraftCity] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [sheet, setSheet] = useState<"" | "filter" | "location">("");
  const [here, setHere] = useState<Here | null>(null);
  const [locNote, setLocNote] = useState("");
  const [open, setOpen] = useState<Row | null>(null);
  const [detail, setDetail] = useState<DirectorySchool | DirectoryTutor | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const cities = useMemo(
    () => places.find((item) => item.code === draftCountry)?.cities ?? [],
    [places, draftCountry],
  );

  const loadRows = async (next: { country: string; city: string; q: string; schools: boolean; tutors: boolean }) => {
    const params = {
      q: next.q.trim() || undefined,
      country: next.country || undefined,
      city: next.city || undefined,
      limit: "100",
    };
    const [schools, tutors] = await Promise.all([
      next.schools ? directoryApi.schools(params) : Promise.resolve([] as DirectorySchool[]),
      next.tutors ? directoryApi.tutors(params) : Promise.resolve([] as DirectoryTutor[]),
    ]);
    const list: Row[] = [];
    for (const school of schools) {
      if (!listed(school.slug)) continue;
      list.push({
        kind: "school",
        slug: school.slug,
        title: locale === "ar" && school.name_ar ? school.name_ar : school.name,
        city: school.city || "",
        detail: publicText(school.description || ""),
        image: mediaUrl(school.logo_url),
        latitude: school.latitude ?? null,
        longitude: school.longitude ?? null,
        rate: "",
      });
    }
    for (const tutor of tutors) {
      if (!listed(tutor.slug)) continue;
      const rate = tutor.rate_label || (tutor.rate_from_gbp != null ? `£${Math.round(tutor.rate_from_gbp)}` : "");
      list.push({
        kind: "tutor",
        slug: tutor.slug,
        title: locale === "ar" && tutor.display_name_ar ? tutor.display_name_ar : tutor.display_name,
        city: tutor.city || "",
        detail: publicText(tutor.subjects || tutor.bio || ""),
        image: mediaUrl(tutor.photo_url),
        latitude: null,
        longitude: null,
        rate,
      });
    }
    setRows(list);
    setPage(0);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr("");
      try {
        const data = await loadGuestPlaces();
        if (cancelled) return;
        setPlaces(data.countries);
        const only = data.countries.length === 1 ? data.countries[0].code : "";
        setCountry(only);
        await loadRows({ country: only, city: "", q: "", schools: true, tutors: true });
      } catch (e) {
        if (!cancelled) setErr(userMessageFromError(e, t("guest.load_failed")) || t("guest.load_failed"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // First load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const apply = async (patch: { country?: string; city?: string; q?: string; schools?: boolean; tutors?: boolean }) => {
    const next = {
      country: patch.country ?? country,
      city: patch.city ?? city,
      q: patch.q ?? q,
      schools: patch.schools ?? schoolsOn,
      tutors: patch.tutors ?? tutorsOn,
    };
    if (patch.country != null) setCountry(patch.country);
    if (patch.city != null) setCity(patch.city);
    if (patch.q != null) setQ(patch.q);
    if (patch.schools != null) setSchoolsOn(patch.schools);
    if (patch.tutors != null) setTutorsOn(patch.tutors);
    setLoading(true);
    setErr("");
    setOpen(null);
    try {
      await loadRows(next);
    } catch (e) {
      setErr(userMessageFromError(e, t("guest.load_failed")) || t("guest.load_failed"));
    } finally {
      setLoading(false);
    }
  };

  const allowLocation = async () => {
    setSheet("");
    setLocNote("");
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setLocNote(t("guest.location_denied"));
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const point = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      setHere(point);
      const found = await Location.reverseGeocodeAsync(point);
      const code = (found[0]?.isoCountryCode || "").toUpperCase();
      const known = places.find((item) => item.code === code);
      if (!known) {
        setLocNote(t("guest.location_missing"));
        return;
      }
      await apply({ country: known.code, city: "" });
    } catch {
      setLocNote(t("guest.location_missing"));
    }
  };

  const openRow = async (row: Row) => {
    setOpen(row);
    setDetail(null);
    setDetailLoading(true);
    try {
      const data = row.kind === "school" ? await directoryApi.school(row.slug) : await directoryApi.tutor(row.slug);
      setDetail(data);
    } catch (e) {
      setErr(userMessageFromError(e, t("guest.load_failed")) || t("guest.load_failed"));
    } finally {
      setDetailLoading(false);
    }
  };

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const slice = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const countryName = country ? countryLabel(country, locale) : t("guest.all_countries");

  if (open) {
    const school = open.kind === "school" ? (detail as DirectorySchool | null) : null;
    const tutor = open.kind === "tutor" ? (detail as DirectoryTutor | null) : null;
    const cover = mediaUrl(school?.cover_image_url || school?.logo_url || tutor?.photo_url || open.image);
    const distance =
      here && school?.latitude != null && school.longitude != null
        ? formatKm(kmBetween(here, school.latitude, school.longitude))
        : "";
    const website = school?.website && !/example\.com/i.test(school.website) ? school.website : "";
    return (
      <View style={styles.wrap}>
        <Pressable onPress={() => setOpen(null)} style={styles.back}>
          <Text style={styles.backText}>{t("guest.back_list")}</Text>
        </Pressable>
        {cover ? <Image source={{ uri: cover }} style={styles.cover} /> : null}
        <Text style={styles.cardTitle}>{open.title}</Text>
        <Text style={styles.cardCity}>
          {open.kind === "school" ? t("guest.schools") : t("guest.tutors")}
          {open.city ? ` · ${open.city}` : ""}
          {distance ? ` · ${distance}` : ""}
        </Text>
        {detailLoading ? <ActivityIndicator color={lightTokens.brand} /> : null}
        {school?.address ? <Text style={styles.cardDetail}>{school.address}</Text> : null}
        {publicText(school?.description || tutor?.bio || "") ? (
          <Text style={styles.cardDetail}>{publicText(school?.description || tutor?.bio || "")}</Text>
        ) : null}
        {tutor?.subjects ? <Text style={styles.cardDetail}>{tutor.subjects}</Text> : null}
        {tutor?.rate_label || open.rate ? <Text style={styles.cardCity}>{tutor?.rate_label || open.rate}</Text> : null}
        {school?.phone ? <Text style={styles.cardDetail}>{school.phone}</Text> : null}
        {website ? <Text style={styles.cardDetail}>{website}</Text> : null}
        {(school?.classes || []).map((item) => (
          <Text key={item.id} style={styles.cardDetail}>
            {[item.year_label, item.name].filter(Boolean).join(" · ")}
          </Text>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.search}>
        <Search size={16} color={lightTokens.brand} />
        <TextInput
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => void apply({ q })}
          placeholder={t("guest.search_ph")}
          placeholderTextColor={lightTokens.muted}
          autoCorrect={false}
          autoComplete="off"
          importantForAutofill="no"
          style={styles.input}
        />
      </View>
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
      <View style={styles.tools}>
        <Pressable
          onPress={() => {
            setDraftCountry(country);
            setDraftCity(city);
            setSheet("filter");
          }}
          style={styles.tool}
        >
          <SlidersHorizontal size={14} color={lightTokens.brandDeep} />
          <Text style={styles.toolText}>{countryName}{city ? ` · ${city}` : ""}</Text>
        </Pressable>
        <Pressable onPress={() => setSheet("location")} style={styles.tool}>
          <MapPin size={14} color={lightTokens.brandDeep} />
          <Text style={styles.toolText}>{t("guest.find_location")}</Text>
        </Pressable>
      </View>
      {locNote ? <Text style={styles.noteText}>{locNote}</Text> : null}
      {loading ? <ActivityIndicator color={lightTokens.brand} /> : null}
      {err ? <Text style={styles.err}>{err}</Text> : null}
      {!loading && !err ? (
        <Text style={styles.count}>
          {rows.length
            ? `${safePage * PAGE_SIZE + 1}–${safePage * PAGE_SIZE + slice.length} / ${rows.length}`
            : `0 ${t("guest.results")}`}
        </Text>
      ) : null}
      {slice.map((row) => {
        const distance =
          here && row.latitude != null && row.longitude != null
            ? formatKm(kmBetween(here, row.latitude, row.longitude))
            : "";
        return (
          <Pressable key={`${row.kind}-${row.slug}`} onPress={() => void openRow(row)} style={styles.card}>
            {row.image ? <Image source={{ uri: row.image }} style={styles.thumb} /> : <View style={styles.thumb} />}
            <View style={styles.cardCopy}>
              <Text style={styles.kind}>{row.kind === "school" ? t("guest.schools") : t("guest.tutors")}</Text>
              <Text style={styles.cardTitle}>{row.title}</Text>
              <Text style={styles.cardCity}>
                {[row.city, row.rate, distance].filter(Boolean).join(" · ")}
              </Text>
            </View>
          </Pressable>
        );
      })}
      {!loading && !err && rows.length === 0 ? (
        <View style={styles.empty}>
          <SearchX size={28} color={lightTokens.brand} />
          <Text style={styles.emptyTitle}>{t("guest.empty")}</Text>
        </View>
      ) : null}
      {pages > 1 ? (
        <View style={styles.pager}>
          <Pressable disabled={safePage === 0} onPress={() => setPage(safePage - 1)} style={[styles.pageBtn, safePage === 0 && styles.pageOff]}>
            <Text style={styles.pageText}>{t("guest.previous")}</Text>
          </Pressable>
          <Text style={styles.count}>{t("guest.page")} {safePage + 1} / {pages}</Text>
          <Pressable disabled={safePage >= pages - 1} onPress={() => setPage(safePage + 1)} style={[styles.pageBtn, safePage >= pages - 1 && styles.pageOff]}>
            <Text style={styles.pageText}>{t("guest.next_page")}</Text>
          </Pressable>
        </View>
      ) : null}

      <Modal visible={sheet === "filter"} transparent animationType="fade" onRequestClose={() => setSheet("")}>
        <Pressable style={styles.backdrop} onPress={() => setSheet("")}>
          <Pressable style={styles.popup} onPress={() => undefined}>
            <Text style={styles.popupTitle}>{t("guest.country")}</Text>
            <Pressable onPress={() => { setDraftCountry(""); setDraftCity(""); }} style={[styles.chip, !draftCountry && styles.chipOn]}>
              <Text style={[styles.chipText, !draftCountry && styles.chipTextOn]}>{t("guest.all_countries")}</Text>
            </Pressable>
            <View style={styles.chips}>
              {places.map((item) => {
                const on = item.code === draftCountry;
                return (
                  <Pressable key={item.code} onPress={() => { setDraftCountry(item.code); setDraftCity(""); }} style={[styles.chip, on && styles.chipOn]}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{countryLabel(item.code, locale)}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.popupTitle}>{t("guest.city")}</Text>
            <View style={styles.chips}>
              <Pressable onPress={() => setDraftCity("")} style={[styles.chip, !draftCity && styles.chipOn]}>
                <Text style={[styles.chipText, !draftCity && styles.chipTextOn]}>{t("guest.all_cities")}</Text>
              </Pressable>
              {cities.map((name) => {
                const on = name === draftCity;
                return (
                  <Pressable key={name} onPress={() => setDraftCity(name)} style={[styles.chip, on && styles.chipOn]}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{name}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              onPress={() => {
                setSheet("");
                void apply({ country: draftCountry, city: draftCity });
              }}
              style={styles.apply}
            >
              <Text style={styles.applyText}>{t("guest.apply")}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={sheet === "location"} transparent animationType="fade" onRequestClose={() => setSheet("")}>
        <Pressable style={styles.backdrop} onPress={() => setSheet("")}>
          <Pressable style={styles.popup} onPress={() => undefined}>
            <Text style={styles.popupTitle}>{t("guest.location_title")}</Text>
            <Text style={styles.cardDetail}>{t("guest.location_body")}</Text>
            <Pressable onPress={() => void allowLocation()} style={styles.apply}>
              <Text style={styles.applyText}>{t("guest.allow")}</Text>
            </Pressable>
            <Pressable onPress={() => setSheet("")} style={styles.back}>
              <Text style={styles.backText}>{t("guest.not_now")}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: lightTokens.panel, borderRadius: 22, borderWidth: 1, borderColor: lightTokens.line, paddingHorizontal: 14, paddingVertical: 12 },
  input: { flex: 1, fontSize: 14, color: lightTokens.ink, padding: 0 },
  toggles: { flexDirection: "row", gap: 8 },
  toggle: { borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingHorizontal: 14, paddingVertical: 8 },
  toggleOn: { backgroundColor: lightTokens.select, borderColor: lightTokens.select },
  toggleText: { fontWeight: "700", color: lightTokens.muted },
  toggleTextOn: { color: lightTokens.onSelect },
  tools: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tool: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingHorizontal: 12, paddingVertical: 8 },
  toolText: { color: lightTokens.brandDeep, fontWeight: "700", fontSize: 12 },
  noteText: { color: lightTokens.saffronInk, fontSize: 12 },
  count: { fontWeight: "700", color: lightTokens.ink, fontSize: 12 },
  card: { flexDirection: "row", gap: 12, borderRadius: 20, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 12, alignItems: "center" },
  thumb: { width: 56, height: 56, borderRadius: 14, backgroundColor: lightTokens.brandSoft },
  cardCopy: { flex: 1, gap: 2 },
  kind: { fontSize: 10, fontWeight: "800", color: lightTokens.brand },
  cardTitle: { fontSize: 16, fontWeight: "700", color: lightTokens.ink },
  cardCity: { fontSize: 12, color: lightTokens.muted },
  cardDetail: { fontSize: 13, color: lightTokens.ink, lineHeight: 20 },
  empty: { alignItems: "center", gap: 8, padding: 24 },
  emptyTitle: { fontWeight: "700", color: lightTokens.ink },
  err: { color: lightTokens.rose, fontSize: 13 },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  pageBtn: { borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingHorizontal: 12, paddingVertical: 8 },
  pageOff: { opacity: 0.4 },
  pageText: { fontWeight: "700", color: lightTokens.ink, fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: "rgba(7,35,42,0.45)", justifyContent: "flex-end" },
  popup: { backgroundColor: lightTokens.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 18, gap: 10 },
  popupTitle: { fontWeight: "800", color: lightTokens.ink, fontSize: 14 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.bg, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: lightTokens.brand, borderColor: lightTokens.brand },
  chipText: { fontSize: 12, fontWeight: "700", color: lightTokens.muted },
  chipTextOn: { color: "#fff" },
  apply: { borderRadius: 16, backgroundColor: lightTokens.select, alignItems: "center", paddingVertical: 12 },
  applyText: { fontWeight: "800", color: lightTokens.onSelect },
  back: { alignSelf: "flex-start", paddingVertical: 6 },
  backText: { color: lightTokens.brandDeep, fontWeight: "700" },
  cover: { width: "100%", height: 160, borderRadius: 18, backgroundColor: lightTokens.brandSoft },
});
