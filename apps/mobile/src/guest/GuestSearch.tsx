import * as Clipboard from "expo-clipboard";
import * as Location from "expo-location";
import { router } from "expo-router";
import { ChevronLeft, Copy, Globe, Mail, MapPin, MessageCircle, Phone } from "lucide-react-native";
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
  mediaUrl,
  type DirectorySchool,
  type DirectoryTutor,
  type TutorOffering,
} from "../api/directory";
import { userMessageFromError } from "../api/client";
import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";
import { GuestIcon } from "./GuestIcon";

const PAGE_SIZE = 10;

type Row = {
  kind: "school" | "tutor";
  slug: string;
  title: string;
  city: string;
  detail: string;
  image: string;
  nameAr: string;
  country: string;
  verified: boolean;
  subjects: string;
  latitude: number | null;
  longitude: number | null;
  rate: string;
  rateFrom: number | null;
  sample: boolean;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
};

type Here = { latitude: number; longitude: number };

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

function distanceLabel(km: number, country: string): string {
  const miles = country === "GB" || country === "US";
  const value = miles ? km * 0.621371 : km;
  return `${value < 10 ? value.toFixed(1) : Math.round(value)}${miles ? " mi" : " km"}`;
}

function httpsImage(raw?: string | null): string {
  const url = mediaUrl(raw);
  return url.startsWith("https://") ? url : "";
}

function gbp(n: number): string {
  return `£${Number.isInteger(n) ? n : n.toFixed(2)}`;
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

async function copyText(value: string) {
  const text = value.trim();
  if (!text) return;
  await Clipboard.setStringAsync(text);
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
  const { t, locale, isRtl } = useI18n();
  const ar = locale === "ar";
  const arText = ar ? styles.arText : null;
  const rowRtl = ar ? styles.rowRtl : null;
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"schools" | "tutors">("schools");
  const [subject, setSubject] = useState("");
  const [cheapest, setCheapest] = useState(false);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [locating, setLocating] = useState(false);
  const schoolsRef = useRef<DirectorySchool[]>([]);
  const tutorsRef = useRef<DirectoryTutor[]>([]);
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [sheet, setSheet] = useState<"" | "filter">("");
  const [here, setHere] = useState<Here | null>(null);
  const hereRef = useRef<Here | null>(null);
  const [locNote, setLocNote] = useState("");
  const [open, setOpen] = useState<Row | null>(null);
  const [detail, setDetail] = useState<DirectorySchool | DirectoryTutor | null>(null);
  const [offerings, setOfferings] = useState<TutorOffering[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [photo, setPhoto] = useState(0);

  const countries = useMemo(
    () => [...new Set(schoolsRef.current.map((school) => (school.country_code || "").toUpperCase()).filter(Boolean))].sort(),
    [loading, rows],
  );
  const cities = useMemo(
    () =>
      [...new Set(schoolsRef.current.filter((school) => !country || (school.country_code || "").toUpperCase() === country).map((school) => school.city || "").filter(Boolean))].sort(),
    [country, loading, rows],
  );
  const subjects = useMemo(
    () =>
      [...new Set(tutorsRef.current.flatMap((tutor) => String(tutor.subjects || "").split(",").map((item) => item.trim()).filter(Boolean)))].sort(),
    [loading, rows],
  );
  const display = isRtl ? "IBMPlexSansArabic_700Bold" : "BricolageGrotesque_700Bold";

  const schoolRow = (school: DirectorySchool): Row => ({
    kind: "school",
    slug: school.slug,
    title: school.name,
    nameAr: school.name_ar || "",
    city: school.city || "",
    country: (school.country_code || "").toUpperCase(),
    verified: school.is_verified === true,
    subjects: "",
    detail: publicText(school.description || ""),
    image: httpsImage(school.cover_image_url),
    latitude: school.latitude ?? null,
    longitude: school.longitude ?? null,
    rate: "",
    rateFrom: null,
    sample: isSample(school.description || ""),
    phone: (school.phone || "").trim(),
    whatsapp: (school.whatsapp || "").trim(),
    email: publicEmail(school.email),
    website: publicSite(school.website),
  });

  const tutorRow = (tutor: DirectoryTutor): Row => ({
    kind: "tutor",
    slug: tutor.slug,
    title: tutor.display_name,
    nameAr: tutor.display_name_ar || "",
    city: tutor.city || "",
    country: (tutor.country_code || "").toUpperCase(),
    verified: tutor.is_verified === true,
    subjects: tutor.subjects || "",
    detail: publicText(tutor.subjects || tutor.bio || ""),
    image: httpsImage(tutor.photo_url),
    latitude: null,
    longitude: null,
    rate: tutor.rate_from_gbp != null ? gbp(tutor.rate_from_gbp) : tutor.rate_label || "",
    rateFrom: tutor.rate_from_gbp ?? null,
    sample: isSample(tutor.bio || ""),
    phone: (tutor.phone || "").trim(),
    whatsapp: (tutor.whatsapp || "").trim(),
    email: publicEmail(tutor.email),
    website: "",
  });

  const loadRows = (next: { country: string; city: string; q: string; tab: "schools" | "tutors"; subject: string; cheapest: boolean }) => {
    const queryText = next.q.trim().toLowerCase();
    const origin = hereRef.current;
    if (next.tab === "schools") {
      let list = schoolsRef.current
        .filter((school) => !next.country || (school.country_code || "").toUpperCase() === next.country)
        .filter((school) => !next.city || school.city === next.city)
        .filter((school) => !queryText || [school.name, school.name_ar, school.city].some((value) => String(value || "").toLowerCase().includes(queryText)))
        .map(schoolRow);
      if (origin) {
        list = [...list].sort((a, b) => {
          const ak = a.latitude != null && a.longitude != null ? kmBetween(origin, a.latitude, a.longitude) : null;
          const bk = b.latitude != null && b.longitude != null ? kmBetween(origin, b.latitude, b.longitude) : null;
          return (ak == null ? 1 : 0) - (bk == null ? 1 : 0) || (ak ?? 0) - (bk ?? 0);
        });
      }
      setRows(list);
    } else {
      let list = tutorsRef.current
        .filter((tutor) => !next.subject || String(tutor.subjects || "").split(",").map((item) => item.trim()).includes(next.subject))
        .filter((tutor) => !queryText || [tutor.display_name, tutor.display_name_ar, tutor.subjects].some((value) => String(value || "").toLowerCase().includes(queryText)))
        .map(tutorRow);
      if (next.cheapest) list = [...list].sort((a, b) => (a.rateFrom ?? 1e9) - (b.rateFrom ?? 1e9));
      setRows(list);
    }
    setShown(PAGE_SIZE);
  };

  const fetchLive = async () => {
    setLoading(true);
    setErr("");
    try {
      const [schools, tutors] = await Promise.all([
        directoryApi.schools({ limit: "200" }),
        directoryApi.tutors({ limit: "200" }),
      ]);
      if (!Array.isArray(schools) || !Array.isArray(tutors)) throw new Error(t("guest.reach_failed"));
      schoolsRef.current = schools;
      tutorsRef.current = tutors;
      loadRows({ country, city, q, tab, subject, cheapest });
    } catch (e) {
      setErr(userMessageFromError(e, t("guest.reach_failed")) || t("guest.reach_failed"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchLive();
    // First load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const apply = (patch: { country?: string; city?: string; q?: string; tab?: "schools" | "tutors"; subject?: string; cheapest?: boolean }) => {
    const next = {
      country: patch.country ?? country,
      city: patch.city ?? city,
      q: patch.q ?? q,
      tab: patch.tab ?? tab,
      subject: patch.subject ?? subject,
      cheapest: patch.cheapest ?? cheapest,
    };
    if (patch.country != null) setCountry(patch.country);
    if (patch.city != null) setCity(patch.city);
    if (patch.q != null) setQ(patch.q);
    if (patch.tab != null) setTab(patch.tab);
    if (patch.subject != null) setSubject(patch.subject);
    if (patch.cheapest != null) setCheapest(patch.cheapest);
    loadRows(next);
  };

  const locate = async () => {
    if (hereRef.current) {
      hereRef.current = null;
      setHere(null);
      setLocNote("");
      loadRows({ country, city, q, tab, subject, cheapest });
      return;
    }
    setLocating(true);
    setLocNote("");
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setLocNote(t("guest.location_denied"));
        setSheet("filter");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const point = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      hereRef.current = point;
      setHere(point);
      loadRows({ country, city, q, tab, subject, cheapest });
    } catch {
      setLocNote(t("guest.location_denied"));
      setSheet("filter");
    } finally {
      setLocating(false);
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

  const visible = rows.slice(0, shown);
  const countryName = country ? countryLabel(country, locale) : t("guest.all_countries");
  const filterLabel = tab === "schools" ? (city || countryName) : subject || t("guest.all_subjects");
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
      <View style={[styles.wrap, ar && styles.rtl]}>
        <View style={[styles.detailTop, ar && styles.rowRtl]}>
          <Pressable onPress={() => setOpen(null)} style={styles.backPill} accessibilityRole="button">
            <ChevronLeft size={16} color={lightTokens.onSolid} />
            <Text style={styles.backPillText}>{t("guest.back_list")}</Text>
          </Pressable>
        </View>
        <View style={styles.heroCard}>
          {hero ? <Image source={{ uri: hero }} style={styles.heroTall} /> : <View style={styles.heroTall} />}
          <View style={styles.heroScrim}>
            {sample ? <Text style={styles.heroSample}>{t("guest.sample")}</Text> : null}
            <Text style={[styles.heroName, arText]}>{open.title}</Text>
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
        {tutor?.rate_label || open.rate || tutor || (school && email) ? (
          <View style={styles.panel}>
            {tutor?.rate_label || open.rate ? <Text style={styles.rateLarge}>{tutor?.rate_label || open.rate}</Text> : null}
            {/* School: no big Call — Copy/Call next to phone below. Tutor: Message → register (in-app). */}
            {tutor ? (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/(auth)/register",
                    params: { next: "message", tutor: open.slug },
                  })
                }
                style={styles.callBtn}
                accessibilityRole="button"
              >
                <MessageCircle size={16} color={lightTokens.onSelect} />
                <Text style={styles.callBtnText}>{t("guest.message_tutor")}</Text>
              </Pressable>
            ) : null}
            {school && email ? (
              <Pressable onPress={() => void Linking.openURL(`mailto:${email}`)} style={styles.messageBtn} accessibilityRole="button">
                <Mail size={16} color={lightTokens.ink} />
                <Text style={styles.messageBtnText}>{t("guest.message_school")}</Text>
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
            {phone && school ? (
              <View style={styles.line}>
                <Phone size={16} color={lightTokens.brand} />
                <Text style={styles.lineValue} numberOfLines={2}>{phone}</Text>
                <View style={styles.phoneActions}>
                  <Pressable
                    onPress={() => void copyText(phone)}
                    style={styles.iconBtn}
                    accessibilityRole="button"
                    accessibilityLabel={t("guest.copy")}
                  >
                    <Copy size={15} color={lightTokens.brand} />
                  </Pressable>
                  {canCall(phone) ? (
                    <Pressable
                      onPress={() => openPhone(phone)}
                      style={styles.iconBtn}
                      accessibilityRole="button"
                      accessibilityLabel={t("guest.call")}
                    >
                      <Phone size={15} color={lightTokens.brand} />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : null}
            {phone && tutor ? (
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
    <View style={[styles.wrap, ar && styles.rtl]}>
      <View style={[styles.head, ar && styles.headAr]}>
        <View style={ar ? styles.headCopyAr : undefined}>
          <Text style={[styles.eyebrow, arText]}>Madrasti</Text>
          <Text style={[styles.headTitle, { fontFamily: display }, arText]}>{t("guest.search_title")}</Text>
        </View>
      </View>
      <View style={[styles.search, rowRtl]}>
        <GuestIcon name="search" size={18} color={lightTokens.brand} />
        <TextInput
          value={q}
          onChangeText={(value) => apply({ q: value.slice(0, 60) })}
          placeholder={tab === "schools" ? t("guest.search_ph") : t("guest.tutor_ph")}
          placeholderTextColor={lightTokens.muted}
          autoCorrect={false}
          autoComplete="off"
          importantForAutofill="no"
          maxLength={60}
          style={[styles.input, arText]}
          accessibilityLabel={t("guest.search")}
        />
      </View>
      <View style={[styles.pills, rowRtl]}>
        <Pressable
          onPress={() => apply({ tab: "schools", q: "" })}
          style={[styles.pill, tab === "schools" && styles.pillOn]}
          accessibilityRole="button"
          accessibilityState={{ selected: tab === "schools" }}
        >
          <Text style={[styles.pillText, tab === "schools" && styles.pillTextOn]}>{t("guest.schools")}</Text>
        </Pressable>
        <Pressable
          onPress={() => apply({ tab: "tutors", q: "" })}
          style={[styles.pill, tab === "tutors" && styles.pillOn]}
          accessibilityRole="button"
          accessibilityState={{ selected: tab === "tutors" }}
        >
          <Text style={[styles.pillText, tab === "tutors" && styles.pillTextOn]}>{t("guest.tutors")}</Text>
        </Pressable>
      </View>
      {tab === "schools" ? (
        <View style={[styles.filters, rowRtl]}>
          <Pressable onPress={() => setSheet("filter")} style={[styles.filterBtn, rowRtl]} accessibilityRole="button">
            {country ? (
              <Image source={{ uri: `https://flagcdn.com/w40/${country.toLowerCase()}.png` }} style={styles.flag} />
            ) : (
              <GuestIcon name="filter" size={18} color={lightTokens.ink} />
            )}
            <Text style={styles.filterText}>{filterLabel}</Text>
          </Pressable>
          <Pressable onPress={() => void locate()} style={[styles.filterBtn, rowRtl, here && styles.filterOn]} accessibilityRole="button">
            <GuestIcon name="pin" size={18} color={here ? lightTokens.onSelect : lightTokens.ink} />
            <Text style={[styles.filterText, here && styles.filterTextOn]}>
              {locating ? t("guest.finding") : here ? t("guest.nearest") : t("guest.find_location")}
            </Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={[styles.filters, rowRtl]}>
            <Pressable onPress={() => setSheet("filter")} style={[styles.filterBtn, rowRtl]} accessibilityRole="button">
              <GuestIcon name="filter" size={18} color={lightTokens.ink} />
              <Text style={styles.filterText}>{filterLabel}</Text>
            </Pressable>
            <Pressable onPress={() => apply({ cheapest: !cheapest })} style={[styles.filterBtn, rowRtl, cheapest && styles.filterOn]} accessibilityRole="button">
              <GuestIcon name="money" size={18} color={cheapest ? lightTokens.onSelect : lightTokens.ink} />
              <Text style={[styles.filterText, cheapest && styles.filterTextOn]}>{t("guest.lowest_price")}</Text>
            </Pressable>
          </View>
          <Text style={[styles.note, arText]}>{t("guest.tutors_online")}</Text>
        </>
      )}
      {locNote ? <Text style={[styles.noteText, arText]}>{locNote}</Text> : null}
      {loading ? (
        <View style={styles.wait}>
          <ActivityIndicator color={lightTokens.brand} />
          <Text style={[styles.waitMuted, arText]}>{t("guest.loading_from")}</Text>
        </View>
      ) : null}
      {!loading && err ? (
        <View style={styles.waitCard}>
          <GuestIcon name="compass" size={30} color={lightTokens.brand} />
          <Text style={[styles.waitTitle, { fontFamily: display }]}>{t("guest.connecting")}</Text>
          <Text style={styles.waitMuted}>{t("guest.reach_failed")}</Text>
          <Pressable onPress={() => void fetchLive()} style={styles.retry} accessibilityRole="button">
            <Text style={styles.retryText}>{t("guest.try_again")}</Text>
          </Pressable>
        </View>
      ) : null}
      {!loading && !err && rows.length === 0 ? (
        <View style={styles.waitCard}>
          <GuestIcon name="search" size={30} color={lightTokens.brand} />
          <Text style={[styles.waitTitle, { fontFamily: display }]}>{t("guest.nothing_found")}</Text>
          <Text style={styles.waitMuted}>{t("guest.try_another")}</Text>
        </View>
      ) : null}
      {!loading && !err && rows.length ? <Text style={[styles.count, arText]}>{`1–${visible.length} / ${rows.length}`}</Text> : null}
      {!loading && !err
        ? visible.map((row) => {
            const km =
              here && row.latitude != null && row.longitude != null ? kmBetween(here, row.latitude, row.longitude) : null;
            if (row.kind === "school") {
              return (
                <Pressable key={row.slug} onPress={() => void openRow(row)} style={styles.card} accessibilityRole="button">
                  {row.image ? (
                    <Image source={{ uri: row.image }} style={styles.cover} />
                  ) : (
                    <View style={[styles.cover, styles.noimg]}>
                      <GuestIcon name="school" size={28} color={lightTokens.muted} />
                    </View>
                  )}
                  <View style={styles.cardBody}>
                    <Text style={[styles.cardName, { fontFamily: display }, arText]}>{row.title}</Text>
                    {row.nameAr ? <Text style={styles.nameAr}>{row.nameAr}</Text> : null}
                    <View style={[styles.meta, rowRtl]}>
                      <GuestIcon name="pin" size={14} color={lightTokens.muted} />
                      <Text style={[styles.metaText, arText]}>
                        {row.city}
                        {row.country ? ` · ${countryLabel(row.country, locale)}` : ""}
                      </Text>
                      {km != null ? (
                        <View style={styles.chipBlue}>
                          <Text style={styles.chipBlueText}>{distanceLabel(km, row.country)}</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={[styles.chipsRow, rowRtl]}>
                      {row.verified ? (
                        <View style={styles.chipGood}>
                          <Text style={[styles.chipGoodText, arText]}>{t("guest.verified")}</Text>
                        </View>
                      ) : null}
                      <View style={styles.chipAmber}>
                        <Text style={[styles.chipAmberText, arText]}>{t("guest.free_to_join")}</Text>
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            }
            return (
              <Pressable key={row.slug} onPress={() => void openRow(row)} style={[styles.tutorCard, rowRtl]} accessibilityRole="button">
                {row.image ? (
                  <Image source={{ uri: row.image }} style={styles.face} />
                ) : (
                  <View style={[styles.face, styles.noimg]}>
                    <GuestIcon name="school" size={22} color={lightTokens.muted} />
                  </View>
                )}
                <View style={styles.tutorBody}>
                  <Text style={[styles.cardName, { fontFamily: display }, arText]}>{row.title}</Text>
                  <Text style={[styles.subjects, arText]}>{row.subjects.split(",").map((item) => item.trim()).filter(Boolean).join(" · ")}</Text>
                  <View style={[styles.chipsRow, rowRtl]}>
                    <View style={styles.chipBlue}>
                      <Text style={styles.chipBlueText}>{t("guest.online")}</Text>
                    </View>
                    {row.verified ? (
                      <View style={styles.chipGood}>
                        <Text style={styles.chipGoodText}>{t("guest.verified")}</Text>
                      </View>
                    ) : null}
                    {row.rateFrom != null ? (
                      <View style={styles.chipAmber}>
                        <Text style={styles.chipAmberText}>{`${t("guest.from_price")} ${gbp(row.rateFrom)}`}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            );
          })
        : null}
      {!loading && !err && rows.length > shown ? (
        <Pressable onPress={() => setShown(shown + PAGE_SIZE)} style={styles.more} accessibilityRole="button">
          <Text style={styles.moreText}>{t("guest.show_more")}</Text>
        </Pressable>
      ) : null}

      <Modal visible={sheet === "filter"} transparent animationType="fade" onRequestClose={() => setSheet("")}>
        <Pressable style={styles.backdrop} onPress={() => setSheet("")}>
          <Pressable style={styles.popup} onPress={() => undefined}>
            <ScrollView>
              {tab === "tutors" ? (
                <>
                  <Text style={styles.popupTitle}>{t("guest.subjects")}</Text>
                  <Text style={styles.popupSub}>{t("guest.tutors_teach")}</Text>
                  <Pressable
                    onPress={() => {
                      apply({ subject: "" });
                      setSheet("");
                    }}
                    style={[styles.option, !subject && styles.optionOn]}
                  >
                    <Text style={styles.optionText}>{t("guest.all_subjects")}</Text>
                  </Pressable>
                  {subjects.map((name) => (
                    <Pressable
                      key={name}
                      onPress={() => {
                        apply({ subject: name });
                        setSheet("");
                      }}
                      style={[styles.option, subject === name && styles.optionOn]}
                    >
                      <Text style={styles.optionText}>{name}</Text>
                    </Pressable>
                  ))}
                </>
              ) : (
                <>
                  <Text style={styles.popupTitle}>{t("guest.where_to_look")}</Text>
                  <Text style={styles.popupSub}>{t("guest.country_then_city")}</Text>
                  <Text style={styles.popupEyebrow}>{t("guest.country")}</Text>
                  <Pressable onPress={() => apply({ country: "", city: "" })} style={[styles.option, !country && styles.optionOn]}>
                    <Text style={styles.optionText}>{t("guest.all_countries")}</Text>
                  </Pressable>
                  {countries.map((code) => (
                    <Pressable
                      key={code}
                      onPress={() => apply({ country: code, city: "" })}
                      style={[styles.option, country === code && styles.optionOn]}
                    >
                      <Image source={{ uri: `https://flagcdn.com/w40/${code.toLowerCase()}.png` }} style={styles.flag} />
                      <Text style={styles.optionText}>{countryLabel(code, locale)}</Text>
                    </Pressable>
                  ))}
                  <Text style={[styles.popupEyebrow, styles.cityLabel]}>{t("guest.city")}</Text>
                  <View style={styles.chips}>
                    <Pressable
                      onPress={() => {
                        apply({ city: "" });
                        setSheet("");
                      }}
                      style={[styles.city, !city && styles.cityOn]}
                    >
                      <Text style={[styles.cityText, !city && styles.cityTextOn]}>{t("guest.all_cities")}</Text>
                    </Pressable>
                    {cities.map((name) => (
                      <Pressable
                        key={name}
                        onPress={() => {
                          apply({ city: name });
                          setSheet("");
                        }}
                        style={[styles.city, city === name && styles.cityOn]}
                      >
                        <Text style={[styles.cityText, city === name && styles.cityTextOn]}>{name}</Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const cardShadow = {
  shadowColor: "#12333a",
  shadowOpacity: 0.14,
  shadowRadius: 9,
  shadowOffset: { width: 0, height: 6 },
  elevation: 2,
} as const;

const styles = StyleSheet.create({
  wrap: { gap: 0 },
  rtl: {},
  arText: { textAlign: "right", writingDirection: "rtl" },
  rowRtl: { flexDirection: "row-reverse" },
  head: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10, marginTop: 4, marginBottom: 14 },
  headAr: { flexDirection: "row-reverse", alignItems: "flex-start" },
  headCopyAr: { width: "100%", alignItems: "flex-end" },
  eyebrow: { fontSize: 11, fontWeight: "800", color: lightTokens.brand, textTransform: "uppercase" },
  headTitle: { fontSize: 26, lineHeight: 30, fontWeight: "700", color: lightTokens.ink, marginTop: 4 },
  lang: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: lightTokens.line,
    backgroundColor: lightTokens.panel,
  },
  langText: { color: lightTokens.brand, fontSize: 13, fontWeight: "800" },
  search: { flexDirection: "row", alignItems: "center", gap: 10, height: 50, backgroundColor: lightTokens.panel, borderRadius: 18, borderWidth: 1, borderColor: lightTokens.line, paddingHorizontal: 14 },
  input: { flex: 1, fontSize: 15, color: lightTokens.ink, padding: 0 },
  pills: { flexDirection: "row", gap: 8, marginVertical: 12, justifyContent: "flex-start" },
  pill: { minHeight: 40, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, alignItems: "center", justifyContent: "center" },
  pillOn: { backgroundColor: lightTokens.select, borderColor: lightTokens.select },
  pillText: { fontWeight: "800", fontSize: 13, color: lightTokens.ink, textAlign: "center" },
  pillTextOn: { color: lightTokens.onSelect },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10, justifyContent: "flex-start" },
  filterBtn: { height: 40, borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 7 },
  filterOn: { backgroundColor: lightTokens.select, borderColor: lightTokens.select },
  filterText: { fontSize: 12, fontWeight: "700", color: lightTokens.ink, textAlign: "center" },
  filterTextOn: { color: lightTokens.onSelect },
  flag: { width: 20, height: 14, borderRadius: 3 },
  note: { marginTop: 8, textAlign: "center", color: lightTokens.muted, fontSize: 12, lineHeight: 18 },
  noteText: { color: lightTokens.saffronInk, fontSize: 12, marginBottom: 8 },
  count: { fontWeight: "800", color: lightTokens.ink, fontSize: 12, marginTop: 6, marginBottom: 10 },
  card: { borderRadius: 24, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, overflow: "hidden", marginBottom: 10, ...cardShadow },
  cover: { width: "100%", height: 150, backgroundColor: lightTokens.bgDeep },
  noimg: { alignItems: "center", justifyContent: "center" },
  cardBody: { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16, gap: 6 },
  cardName: { fontSize: 17, lineHeight: 20, fontWeight: "700", color: lightTokens.ink },
  nameAr: { fontSize: 14, color: lightTokens.muted, fontFamily: "IBMPlexSansArabic_400Regular", writingDirection: "rtl", textAlign: "right" },
  meta: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  metaText: { fontSize: 12, color: lightTokens.muted },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center", justifyContent: "flex-start" },
  chipGood: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: lightTokens.goodSoft },
  chipGoodText: { fontSize: 10, fontWeight: "700", color: lightTokens.good },
  chipAmber: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: lightTokens.saffronSoft },
  chipAmberText: { fontSize: 10, fontWeight: "700", color: lightTokens.saffronInk },
  chipBlue: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: lightTokens.skySoft },
  chipBlueText: { fontSize: 10, fontWeight: "700", color: lightTokens.sky },
  tutorCard: { flexDirection: "row", gap: 12, alignItems: "center", padding: 12, borderRadius: 24, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, marginBottom: 10, ...cardShadow },
  face: { width: 64, height: 64, borderRadius: 20, backgroundColor: lightTokens.bgDeep },
  tutorBody: { flex: 1, minWidth: 0, gap: 6 },
  subjects: { fontSize: 12, color: lightTokens.muted, lineHeight: 18 },
  more: { marginTop: 12, height: 38, borderRadius: 12, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, alignItems: "center", justifyContent: "center" },
  moreText: { fontSize: 12, fontWeight: "700", color: lightTokens.ink, textAlign: "center" },
  wait: { alignItems: "center", gap: 10, paddingVertical: 32, paddingHorizontal: 20, marginTop: 12 },
  waitCard: { alignItems: "center", gap: 10, paddingVertical: 32, paddingHorizontal: 20, marginTop: 12, borderRadius: 24, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel },
  waitTitle: { fontSize: 17, fontWeight: "700", color: lightTokens.ink },
  waitMuted: { color: lightTokens.muted, fontSize: 12, lineHeight: 18, textAlign: "center" },
  retry: { height: 38, borderRadius: 12, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  retryText: { fontSize: 12, fontWeight: "700", color: lightTokens.ink },
  backdrop: { flex: 1, backgroundColor: "rgba(7,35,42,0.45)", justifyContent: "flex-end" },
  popup: { backgroundColor: lightTokens.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 18, paddingBottom: 28, gap: 10, marginBottom: 88, maxHeight: "78%" },
  popupTitle: { fontWeight: "800", color: lightTokens.ink, fontSize: 18 },
  popupSub: { color: lightTokens.muted, fontSize: 12, marginBottom: 8 },
  popupEyebrow: { fontSize: 11, fontWeight: "800", color: lightTokens.brand, textTransform: "uppercase", marginTop: 8 },
  cityLabel: { marginTop: 16, marginBottom: 8 },
  option: { borderWidth: 1, borderColor: lightTokens.line, borderRadius: 20, padding: 14, backgroundColor: lightTokens.panel, flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  optionOn: { borderColor: lightTokens.select },
  optionText: { fontSize: 14, fontWeight: "700", color: lightTokens.ink },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  city: { minHeight: 40, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, alignItems: "center", justifyContent: "center" },
  cityOn: { backgroundColor: lightTokens.select, borderColor: lightTokens.select },
  cityText: { fontWeight: "800", fontSize: 13, color: lightTokens.ink },
  cityTextOn: { color: lightTokens.onSelect },
  detailTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10 },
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
  phoneActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: lightTokens.line,
    backgroundColor: lightTokens.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  callPill: { backgroundColor: lightTokens.select, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  callPillText: { color: lightTokens.onSelect, fontSize: 12, fontWeight: "800" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  classRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 12 },
  classChip: { backgroundColor: lightTokens.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  classChipText: { fontSize: 12, fontWeight: "700", color: lightTokens.ink },
});
