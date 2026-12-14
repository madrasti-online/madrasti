import * as Location from "expo-location";
import { ChevronLeft, Globe, Mail, MapPin, MessageCircle, Phone, Search, SearchX, SlidersHorizontal } from "lucide-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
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
  type TutorOffering,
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
  return phone.replace(/\D/g, "").length >= 6;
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
  if (!number) return;
  void Linking.openURL(`tel:${encodeURIComponent(number)}`);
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
  const hereRef = useRef<Here | null>(null);
  const placeLabel = useRef("");
  const [locNote, setLocNote] = useState("");
  const [open, setOpen] = useState<Row | null>(null);
  const [detail, setDetail] = useState<DirectorySchool | DirectoryTutor | null>(null);
  const [offerings, setOfferings] = useState<TutorOffering[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [photo, setPhoto] = useState(0);

  const cities = useMemo(
    () => places.find((item) => item.code === draftCountry)?.cities ?? [],
    [places, draftCountry],
  );

  const loadRows = async (next: { country: string; city: string; q: string; schools: boolean; tutors: boolean }) => {
    const typed = next.q.trim();
    const q = placeLabel.current && typed === placeLabel.current ? "" : typed;
    const located = hereRef.current != null;
    const schoolParams = {
      q: q || undefined,
      country: next.country || undefined,
      city: located ? undefined : next.city || undefined,
      limit: "100",
    };
    const tutorParams = located
      ? { q: q || undefined, limit: "100" }
      : schoolParams;
    let [schools, tutors] = await Promise.all([
      next.schools ? directoryApi.schools(schoolParams) : Promise.resolve([] as DirectorySchool[]),
      next.tutors ? directoryApi.tutors(tutorParams) : Promise.resolve([] as DirectoryTutor[]),
    ]);
    if (located && !q && next.country && schools.length === 0 && next.schools) {
      schools = await directoryApi.schools({ limit: "100" });
    }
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
    const origin = hereRef.current;
    if (origin) {
      const near = (row: Row) =>
        row.kind === "school" && row.latitude != null && row.longitude != null
          ? kmBetween(origin, row.latitude, row.longitude)
          : Number.POSITIVE_INFINITY;
      list.sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === "school" ? -1 : 1;
        if (a.kind !== "school") return 0;
        return near(a) - near(b);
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
      hereRef.current = point;
      setHere(point);
      const found = await Location.reverseGeocodeAsync(point);
      const code = (found[0]?.isoCountryCode || "").toUpperCase();
      const placeName = [found[0]?.city, found[0]?.region].filter(Boolean).join(", ") || found[0]?.country || "";
      const known = places.find((item) => item.code === code);
      placeLabel.current = placeName;
      if (placeName) setQ(placeName);
      if (!known) {
        setLocNote(t("guest.location_missing"));
        await apply({ q: placeName, country: "", city: "" });
        return;
      }
      await apply({ country: known.code, city: "", q: placeName });
    } catch {
      setLocNote(t("guest.location_missing"));
    }
  };

  const openRow = async (row: Row) => {
    setOpen(row);
    setPhoto(0);
    setDetail(null);
    setOfferings([]);
    setDetailLoading(true);
    try {
      if (row.kind === "school") {
        setDetail(await directoryApi.school(row.slug));
      } else {
        const [tutor, classes] = await Promise.all([
          directoryApi.tutor(row.slug),
          directoryApi.tutorOfferings(row.slug).catch(() => [] as TutorOffering[]),
        ]);
        setDetail(tutor);
        setOfferings(classes);
      }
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
    const hero = mediaUrl(school?.cover_image_url || tutor?.photo_url || "") || portrait;
    const gallery = (school?.gallery || [])
      .map((item) => mediaUrl(item))
      .filter((item, index, list) => item && item !== hero && list.indexOf(item) === index);
    const galleryUri = gallery[Math.min(photo, Math.max(gallery.length - 1, 0))] || "";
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
    const classRows = (school?.classes || []).filter((item) => item.name || item.year_label || item.description);
    const subjectChips = (tutor?.subjects || "").split(",").map((item) => item.trim()).filter(Boolean);
    const reviews: Array<{ name: string; text: string }> = [];
    return (
      <View style={styles.wrap}>
        <Pressable onPress={() => setOpen(null)} style={styles.backPill} accessibilityRole="button">
          <ChevronLeft size={16} color={lightTokens.onSolid} />
          <Text style={styles.backPillText}>{t("guest.back_list")}</Text>
        </Pressable>
        <View style={styles.heroCard}>
          {hero ? <Image source={{ uri: hero }} style={styles.heroTall} /> : <View style={styles.heroTall} />}
          <View style={styles.heroScrim}>
            {sample ? <Text style={styles.heroSample}>{t("guest.sample")}</Text> : null}
            <Text style={styles.heroName}>{open.title}</Text>
            <View style={styles.heroMeta}>
              {open.city ? (
                <View style={styles.heroMetaItem}>
                  <MapPin size={13} color={lightTokens.onSolid} />
                  <Text style={styles.heroMetaText}>{distance ? `${open.city} · ${distance}` : open.city}</Text>
                </View>
              ) : null}
              {arabic ? <Text style={styles.heroMetaText}>{arabic}</Text> : null}
            </View>
          </View>
        </View>
        {detailLoading ? <ActivityIndicator color={lightTokens.ink} /> : null}
        {gallery.length ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>{t("guest.gallery")}</Text>
            {galleryUri ? <Image source={{ uri: galleryUri }} style={styles.galleryPhoto} /> : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
              {gallery.map((uri, index) => (
                <Pressable key={uri} onPress={() => setPhoto(index)} accessibilityRole="button">
                  <Image source={{ uri }} style={[styles.thumbPhoto, index === photo && styles.thumbOn]} />
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
        {about ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>{school ? t("guest.about_school") : t("guest.about_tutor")}</Text>
            <Text style={styles.aboutText}>{about}</Text>
          </View>
        ) : null}
        {classRows.length || offerings.length ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>{t("guest.classes")}</Text>
            {classRows.map((item) => {
              const detailLine = [item.year_label, item.description].filter(Boolean).join(" · ");
              return (
                <View key={item.id} style={styles.classLine}>
                  <Text style={styles.className}>{item.name || item.year_label}</Text>
                  {detailLine ? <Text style={styles.classMeta}>{detailLine}</Text> : null}
                </View>
              );
            })}
            {offerings.map((item) => (
              <View key={item.id} style={styles.classLine}>
                <View style={styles.classHead}>
                  <Text style={styles.className}>{item.title}</Text>
                  {item.price_gbp != null ? <Text style={styles.classFee}>£{Math.round(item.price_gbp)}</Text> : null}
                </View>
                {item.schedule ? <Text style={styles.classMeta}>{item.schedule}</Text> : null}
              </View>
            ))}
          </View>
        ) : null}
        {subjectChips.length ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>{t("guest.subjects")}</Text>
            <View style={styles.chipWrap}>
              {subjectChips.map((label) => (
                <View key={label} style={styles.classChip}>
                  <Text style={styles.classChipText}>{label}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}
        {tutor?.rate_label || open.rate || (phone && canCall(phone)) || email ? (
          <View style={styles.panel}>
            {tutor?.rate_label || open.rate ? <Text style={styles.rateLarge}>{tutor?.rate_label || open.rate}</Text> : null}
            {phone && canCall(phone) ? (
              <Pressable onPress={() => openPhone(phone)} style={styles.callBtn} accessibilityRole="button">
                <Phone size={16} color={lightTokens.onSelect} />
                <Text style={styles.callBtnText}>{t("guest.call")}</Text>
              </Pressable>
            ) : null}
            {email ? (
              <Pressable onPress={() => void Linking.openURL(`mailto:${email}`)} style={styles.messageBtn} accessibilityRole="button">
                <Mail size={16} color={lightTokens.ink} />
                <Text style={styles.messageBtnText}>{school ? t("guest.message_school") : t("guest.message_tutor")}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {place || phone || whatsapp || email || website || mapQuery ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>{t("guest.address_contacts")}</Text>
            {place ? (
              <Line icon={<MapPin size={16} color={lightTokens.brand} />} value={place} />
            ) : null}
            {phone ? (
              <Line
                icon={<Phone size={16} color={lightTokens.brand} />}
                value={phone}
                onPress={canCall(phone) ? () => openPhone(phone) : undefined}
              />
            ) : null}
            {whatsapp ? (
              <Line
                icon={<MessageCircle size={16} color={lightTokens.brand} />}
                value={whatsapp}
                onPress={() => openWhatsApp(whatsapp)}
              />
            ) : null}
            {email ? (
              <Line icon={<Mail size={16} color={lightTokens.brand} />} value={email} />
            ) : null}
            {website ? (
              <Line
                icon={<Globe size={16} color={lightTokens.brand} />}
                value={website.replace(/^https?:\/\//, "")}
                onPress={() => void Linking.openURL(website.startsWith("http") ? website : `https://${website}`)}
              />
            ) : null}
            {mapQuery ? (
              <Pressable onPress={() => openMap(mapQuery)} style={styles.mapBox} accessibilityRole="button" accessibilityLabel={t("guest.open_map")}>
                <MapPin size={18} color={lightTokens.brand} />
                <Text style={styles.mapLabel}>{place || open.city || t("guest.open_map")}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>{t("guest.reviews")}</Text>
          {reviews.length ? reviews.map((item) => (
            <View key={item.name} style={styles.review}>
              <Text style={styles.className}>{item.name}</Text>
              <Text style={styles.aboutText}>{item.text}</Text>
            </View>
          )) : <Text style={styles.aboutText}>{t("guest.no_reviews")}</Text>}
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
  heroCard: { borderRadius: 24, overflow: "hidden", backgroundColor: lightTokens.bgDeep, minHeight: 220 },
  heroTall: { width: "100%", height: 240, backgroundColor: lightTokens.bgDeep },
  heroScrim: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 36, paddingBottom: 16, backgroundColor: "rgba(7,35,42,0.55)", gap: 6 },
  heroSample: { alignSelf: "flex-start", overflow: "hidden", borderRadius: 999, backgroundColor: lightTokens.select, color: lightTokens.onSelect, fontSize: 11, fontWeight: "800", paddingHorizontal: 10, paddingVertical: 3 },
  heroName: { color: lightTokens.onSolid, fontSize: 26, fontWeight: "800" },
  heroMeta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  heroMetaItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  heroMetaText: { color: lightTokens.onSolid, fontSize: 13 },
  panel: { backgroundColor: lightTokens.panel, borderRadius: 24, borderWidth: 1, borderColor: lightTokens.line, padding: 16, gap: 10 },
  panelTitle: { fontSize: 16, fontWeight: "800", color: lightTokens.ink },
  galleryPhoto: { width: "100%", height: 180, borderRadius: 16, backgroundColor: lightTokens.bgDeep },
  thumbs: { gap: 8 },
  thumbPhoto: { width: 72, height: 48, borderRadius: 12, backgroundColor: lightTokens.bgDeep },
  thumbOn: { borderWidth: 2, borderColor: lightTokens.brand },
  aboutText: { fontSize: 14, lineHeight: 21, color: lightTokens.muted },
  classLine: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: lightTokens.line, gap: 2 },
  classHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  className: { fontSize: 15, fontWeight: "700", color: lightTokens.ink, flex: 1 },
  classFee: { fontSize: 14, fontWeight: "800", color: lightTokens.brand },
  classMeta: { fontSize: 13, color: lightTokens.muted },
  rateLarge: { fontSize: 28, fontWeight: "800", color: lightTokens.brand },
  callBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: lightTokens.select, borderRadius: 999, paddingVertical: 12 },
  callBtnText: { color: lightTokens.onSelect, fontWeight: "800", fontSize: 15 },
  messageBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1, borderColor: lightTokens.line, borderRadius: 999, paddingVertical: 12 },
  messageBtnText: { color: lightTokens.ink, fontWeight: "800", fontSize: 15 },
  mapBox: { marginTop: 4, minHeight: 110, borderRadius: 16, backgroundColor: lightTokens.bgDeep, alignItems: "center", justifyContent: "center", gap: 6 },
  mapLabel: { color: lightTokens.muted, fontWeight: "700", fontSize: 13, textAlign: "center", paddingHorizontal: 12 },
  review: { gap: 4, paddingTop: 8 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  lineValue: { flex: 1, fontSize: 14, color: lightTokens.ink, writingDirection: "ltr" },
  callPill: { backgroundColor: lightTokens.select, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  callPillText: { color: lightTokens.onSelect, fontSize: 12, fontWeight: "800" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  classRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 12 },
  classChip: { backgroundColor: lightTokens.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  classChipText: { fontSize: 12, fontWeight: "700", color: lightTokens.ink },
});
