import * as Location from "expo-location";
import { BookOpen, ChevronLeft, Globe, Mail, MapPin, MessageCircle, Phone, Search, SearchX, SlidersHorizontal, Tag } from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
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
  sample: boolean;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
};

type Here = { latitude: number; longitude: number };

function listed(slug: string): boolean {
  return !slug.startsWith("test-") && !slug.startsWith("demo-");
}

function isSample(value: string): boolean {
  return /soft-launch demo listing/i.test(value);
}

function publicText(value: string): string {
  return value.replace(/\s*Soft-launch demo listing\s*[—-]\s*edit freely\s*$/i, "").trim();
}

function canCall(phone: string): boolean {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 8 && !digits.includes("555");
}

function publicEmail(value?: string | null): string {
  const email = (value || "").trim();
  return email && !/example/i.test(email) ? email : "";
}

function publicSite(value?: string | null): string {
  const site = (value || "").trim();
  return site && !/example\.com/i.test(site) ? site : "";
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

function openPhone(phone: string) {
  const number = phone.replace(/[^\d+]/g, "");
  if (number) void Linking.openURL(`tel:${number}`);
}

function openWhatsApp(phone: string) {
  const number = phone.replace(/\D/g, "");
  if (number) void Linking.openURL(`https://wa.me/${number}`);
}

function openMap(query: string) {
  void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`);
}

function Line({
  icon,
  value,
  onPress,
  action,
}: {
  icon: React.ReactNode;
  value: string;
  onPress?: () => void;
  action?: React.ReactNode;
}) {
  const row = (
    <View style={styles.line}>
      {icon}
      <Text style={styles.lineValue} numberOfLines={2}>{value}</Text>
      {action}
    </View>
  );
  if (!onPress) return row;
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      {row}
    </Pressable>
  );
}

function ContactLines({ row }: { row: Row }) {
  if (!row.phone && !row.whatsapp && !row.email && !row.website) return null;
  return (
    <View style={styles.contactLines}>
      {row.phone ? (
        <Pressable
          onPress={canCall(row.phone) ? () => openPhone(row.phone) : undefined}
          style={styles.contactLine}
          accessibilityRole={canCall(row.phone) ? "button" : undefined}
        >
          <Phone size={13} color={lightTokens.muted} />
          <Text style={styles.contactText}>{row.phone}</Text>
        </Pressable>
      ) : null}
      {row.whatsapp ? (
        <Pressable onPress={() => openWhatsApp(row.whatsapp)} style={styles.contactLine} accessibilityRole="button">
          <MessageCircle size={13} color={lightTokens.muted} />
          <Text style={styles.contactText}>{row.whatsapp}</Text>
        </Pressable>
      ) : null}
      {row.email ? (
        <Pressable onPress={() => void Linking.openURL(`mailto:${row.email}`)} style={styles.contactLine} accessibilityRole="button">
          <Mail size={13} color={lightTokens.muted} />
          <Text style={styles.contactText}>{row.email}</Text>
        </Pressable>
      ) : null}
      {row.website ? (
        <Pressable onPress={() => void Linking.openURL(row.website)} style={styles.contactLine} accessibilityRole="button">
          <Globe size={13} color={lightTokens.muted} />
          <Text style={styles.contactText} numberOfLines={1}>{row.website.replace(/^https?:\/\//, "")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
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
  const [photo, setPhoto] = useState(0);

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
        image: mediaUrl(school.cover_image_url || school.logo_url),
        latitude: school.latitude ?? null,
        longitude: school.longitude ?? null,
        rate: "",
        sample: isSample(school.description || ""),
        phone: (school.phone || "").trim(),
        whatsapp: (school.whatsapp || "").trim(),
        email: publicEmail(school.email),
        website: publicSite(school.website),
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
        sample: isSample(tutor.bio || ""),
        phone: (tutor.phone || "").trim(),
        whatsapp: (tutor.whatsapp || "").trim(),
        email: publicEmail(tutor.email),
        website: "",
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
      const placeName = [found[0]?.city, found[0]?.region].filter(Boolean).join(", ") || found[0]?.country || "";
      const known = places.find((item) => item.code === code);
      const cityHit = known?.cities.find((name) => name.toLowerCase() === (found[0]?.city || "").trim().toLowerCase()) || "";
      if (placeName) setQ(placeName);
      if (!known) {
        setLocNote(t("guest.location_missing"));
        if (placeName) await apply({ q: placeName });
        return;
      }
      await apply({ country: known.code, city: cityHit, q: placeName || undefined });
    } catch {
      setLocNote(t("guest.location_missing"));
    }
  };

  const openRow = async (row: Row) => {
    setOpen(row);
    setPhoto(0);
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
    const portrait = mediaUrl(school?.logo_url || tutor?.photo_url || open.image);
    const photos = [mediaUrl(school?.cover_image_url || tutor?.photo_url || ""), ...(school?.gallery || []).map((item) => mediaUrl(item))]
      .filter((item, index, list) => item && list.indexOf(item) === index);
    const hero = photos[Math.min(photo, Math.max(photos.length - 1, 0))] || portrait;
    const place = [school?.address || "", open.city].filter(Boolean).join(", ");
    const distance =
      here && school?.latitude != null && school.longitude != null
        ? formatKm(kmBetween(here, school.latitude, school.longitude))
        : "";
    const mapQuery =
      school?.latitude != null && school.longitude != null ? `${school.latitude},${school.longitude}` : place;
    const phone = (school?.phone || tutor?.phone || "").trim();
    const whatsapp = (school?.whatsapp || tutor?.whatsapp || "").trim();
    const email = publicEmail(school?.email || tutor?.email);
    const sample = isSample(school?.description || tutor?.bio || "");
    const website = publicSite(school?.website);
    const about = publicText(school?.description || tutor?.bio || "");
    const arabic = school?.name_ar || tutor?.display_name_ar || "";
    const classes = (school?.classes || [])
      .map((item) => [item.year_label, item.name].filter(Boolean).join(" · "))
      .filter(Boolean);
    return (
      <View style={styles.wrap}>
        <Pressable onPress={() => setOpen(null)} style={styles.backPill} accessibilityRole="button">
          <ChevronLeft size={16} color={lightTokens.onSolid} />
          <Text style={styles.backPillText}>{t("guest.back_list")}</Text>
        </Pressable>
        <View style={styles.sheet}>
          {hero ? <Image source={{ uri: hero }} style={styles.hero} /> : <View style={styles.hero} />}
          {photos.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
              {photos.map((uri, index) => (
                <Pressable key={uri} onPress={() => setPhoto(index)} accessibilityRole="button">
                  <Image source={{ uri }} style={[styles.thumbPhoto, index === photo && styles.thumbOn]} />
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <View style={styles.identity}>
            {portrait ? <Image source={{ uri: portrait }} style={styles.mark} /> : null}
            <View style={styles.cardCopy}>
              <Text style={styles.sheetName}>{open.title}</Text>
              {sample ? <Text style={styles.sample}>{t("guest.sample")}</Text> : null}
              {arabic ? <Text style={styles.sheetArabic}>{arabic}</Text> : null}
              {open.city ? <Text style={styles.cardCity}>{open.city}</Text> : null}
            </View>
          </View>
          {about ? <Text style={styles.sheetAbout}>{about}</Text> : null}
          {detailLoading ? <ActivityIndicator color={lightTokens.ink} /> : null}
          <View style={styles.lines}>
            {place ? (
              <Line
                icon={<MapPin size={15} color={lightTokens.ink} />}
                value={distance ? `${place} · ${distance}` : place}
                onPress={mapQuery ? () => openMap(mapQuery) : undefined}
              />
            ) : null}
            {phone ? (
              <Line
                icon={<Phone size={15} color={lightTokens.ink} />}
                value={phone}
                onPress={canCall(phone) ? () => openPhone(phone) : undefined}
                action={canCall(phone) ? <View style={styles.callPill}><Text style={styles.callPillText}>{t("guest.call")}</Text></View> : undefined}
              />
            ) : null}
            {whatsapp ? (
              <Line
                icon={<MessageCircle size={15} color={lightTokens.ink} />}
                value={whatsapp}
                onPress={() => openWhatsApp(whatsapp)}
                action={<View style={styles.callPill}><Text style={styles.callPillText}>{t("guest.whatsapp")}</Text></View>}
              />
            ) : null}
            {email ? (
              <Line
                icon={<Mail size={15} color={lightTokens.ink} />}
                value={email}
                onPress={() => void Linking.openURL(`mailto:${email}`)}
              />
            ) : null}
            {website ? (
              <Line
                icon={<Globe size={15} color={lightTokens.ink} />}
                value={website.replace(/^https?:\/\//, "")}
                onPress={() => void Linking.openURL(website)}
              />
            ) : null}
            {tutor?.subjects ? <Line icon={<BookOpen size={15} color={lightTokens.ink} />} value={tutor.subjects} /> : null}
            {tutor?.rate_label || open.rate ? (
              <Line icon={<Tag size={15} color={lightTokens.ink} />} value={tutor?.rate_label || open.rate} />
            ) : null}
          </View>
          {classes.length ? (
            <View style={styles.classRow}>
              {classes.map((label) => (
                <View key={label} style={styles.classChip}>
                  <Text style={styles.classChipText}>{label}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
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
        const chips = row.kind === "tutor" ? row.detail.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 4) : [];
        return (
          <Pressable key={`${row.kind}-${row.slug}`} onPress={() => void openRow(row)} style={styles.listing}>
            {row.kind === "school" ? (
              <>
                {row.image ? <Image source={{ uri: row.image }} style={styles.listingPhoto} /> : <View style={styles.listingPhoto} />}
                <View style={styles.listingBody}>
                  <Text style={styles.cardTitle}>{row.title}</Text>
                  {row.sample ? <Text style={styles.sample}>{t("guest.sample")}</Text> : null}
                  <Text style={styles.cardCity}>{[row.city, distance].filter(Boolean).join(" · ")}</Text>
                  <ContactLines row={row} />
                </View>
              </>
            ) : (
              <View style={styles.listingBody}>
                <View style={styles.tutorTop}>
                  {row.image ? <Image source={{ uri: row.image }} style={styles.tutorPhoto} /> : <View style={styles.tutorPhoto} />}
                  <View style={styles.cardCopy}>
                    <Text style={styles.cardTitle}>{row.title}</Text>
                    {row.sample ? <Text style={styles.sample}>{t("guest.sample")}</Text> : null}
                    <Text style={styles.cardCity}>{row.city}</Text>
                  </View>
                </View>
                <ContactLines row={row} />
                {chips.length ? (
                  <View style={styles.chipWrap}>
                    {chips.map((label) => (
                      <View key={label} style={styles.classChip}>
                        <Text style={styles.classChipText}>{label}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {row.rate ? <Text style={styles.rate}>{row.rate}</Text> : null}
              </View>
            )}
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
            <Pressable
              onPress={() => {
                setSheet("");
                void apply({ country: draftCountry, city: draftCity });
              }}
              style={styles.apply}
            >
              <Text style={styles.applyText}>{t("guest.apply")}</Text>
            </Pressable>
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
  listing: { borderRadius: 24, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, overflow: "hidden" },
  listingPhoto: { width: "100%", height: 148, backgroundColor: lightTokens.bgDeep },
  listingBody: { padding: 14, gap: 8 },
  tutorTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  tutorPhoto: { width: 48, height: 48, borderRadius: 24, backgroundColor: lightTokens.bgDeep },
  rate: { fontSize: 15, fontWeight: "800", color: lightTokens.ink },
  thumb: { width: 56, height: 56, borderRadius: 14, backgroundColor: lightTokens.bgDeep },
  cardCopy: { flex: 1, gap: 2 },
  kind: { fontSize: 10, fontWeight: "800", color: lightTokens.brand },
  cardTitle: { fontSize: 16, fontWeight: "700", color: lightTokens.ink },
  sample: { alignSelf: "flex-start", fontSize: 11, fontWeight: "800", color: lightTokens.saffronInk },
  cardCity: { fontSize: 12, color: lightTokens.muted },
  contactLines: { gap: 4 },
  contactLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  contactText: { flex: 1, fontSize: 12, color: lightTokens.ink, writingDirection: "ltr" },
  cardDetail: { fontSize: 13, color: lightTokens.ink, lineHeight: 20 },
  empty: { alignItems: "center", gap: 8, padding: 24 },
  emptyTitle: { fontWeight: "700", color: lightTokens.ink },
  err: { color: lightTokens.rose, fontSize: 13 },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  pageBtn: { borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingHorizontal: 12, paddingVertical: 8 },
  pageOff: { opacity: 0.4 },
  pageText: { fontWeight: "700", color: lightTokens.ink, fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: "rgba(7,35,42,0.45)", justifyContent: "flex-end" },
  popup: { backgroundColor: lightTokens.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 18, paddingBottom: 28, gap: 10, marginBottom: 88 },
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
  backPill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 2, backgroundColor: lightTokens.solid, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12 },
  backPillText: { color: lightTokens.onSolid, fontWeight: "700", fontSize: 13 },
  sheet: { backgroundColor: lightTokens.panel, borderRadius: 22, borderWidth: 1, borderColor: lightTokens.line, overflow: "hidden", paddingBottom: 12, gap: 10 },
  hero: { width: "100%", height: 148, backgroundColor: lightTokens.bgDeep },
  thumbs: { gap: 6, paddingHorizontal: 12 },
  thumbPhoto: { width: 64, height: 42, borderRadius: 10, backgroundColor: lightTokens.bgDeep },
  thumbOn: { borderWidth: 2, borderColor: lightTokens.select },
  identity: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12 },
  mark: { width: 44, height: 44, borderRadius: 12, backgroundColor: lightTokens.bgDeep },
  sheetName: { fontSize: 17, fontWeight: "800", color: lightTokens.ink },
  sheetArabic: { fontSize: 13, color: lightTokens.muted },
  sheetAbout: { fontSize: 13, lineHeight: 19, color: lightTokens.muted, paddingHorizontal: 12 },
  lines: { borderTopWidth: 1, borderTopColor: lightTokens.line },
  line: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: lightTokens.line },
  lineValue: { flex: 1, fontSize: 13, color: lightTokens.ink },
  callPill: { backgroundColor: lightTokens.select, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  callPillText: { color: lightTokens.onSelect, fontSize: 12, fontWeight: "800" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  classRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 12 },
  classChip: { backgroundColor: lightTokens.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  classChipText: { fontSize: 12, fontWeight: "700", color: lightTokens.ink },
});
