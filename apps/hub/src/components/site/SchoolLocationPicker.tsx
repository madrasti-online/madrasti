import { useEffect, useMemo, useRef, useState } from "react";
import { LocateFixed, MapPinned } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { tx, useLang } from "@/lib/i18n";

type Place = {
  latitude: number;
  longitude: number;
  postcode?: string | undefined;
  city?: string | undefined;
  country_code?: string | undefined;
  label?: string | undefined;
};

type Props = {
  latitude: string;
  longitude: string;
  query?: string;
  onPick: (place: Place) => void;
};

const TILE = 256;

function project(lat: number, lng: number, zoom: number) {
  const scale = 2 ** zoom;
  const x = ((lng + 180) / 360) * scale;
  const sin = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function unproject(x: number, y: number, zoom: number) {
  const scale = 2 ** zoom;
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n));
  return { lat, lng };
}

function parseCoord(value: string): number | null {
  if (!value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function readAddress(address: {
  postcode?: string;
  city?: string;
  town?: string;
  village?: string;
  suburb?: string;
  country_code?: string;
} | undefined) {
  const value = address || {};
  return {
    postcode: value.postcode,
    city: value.city || value.town || value.village || value.suburb,
    country_code: value.country_code ? value.country_code.toUpperCase() : undefined,
  };
}

async function reversePlace(latitude: number, longitude: number): Promise<Place> {
  const place: Place = { latitude, longitude };
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&addressdetails=1`,
      { headers: { Accept: "application/json" } },
    );
    if (!res.ok) return place;
    const data = (await res.json()) as {
      display_name?: string;
      address?: { postcode?: string; city?: string; town?: string; village?: string; suburb?: string; country_code?: string };
    };
    const address = readAddress(data.address);
    place.postcode = address.postcode;
    place.city = address.city;
    place.country_code = address.country_code;
    place.label = data.display_name;
  } catch {
    /* coordinates still apply if the place lookup is unavailable */
  }
  return place;
}

async function searchPlace(query: string): Promise<Place | null> {
  const q = query.trim();
  if (!q) return null;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&q=${encodeURIComponent(q)}`,
      { headers: { Accept: "application/json" } },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      lat?: string;
      lon?: string;
      display_name?: string;
      address?: { postcode?: string; city?: string; town?: string; village?: string; suburb?: string; country_code?: string };
    }>;
    const hit = rows[0];
    const latitude = hit?.lat ? Number(hit.lat) : NaN;
    const longitude = hit?.lon ? Number(hit.lon) : NaN;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    const address = readAddress(hit.address);
    return {
      latitude: Number(latitude.toFixed(6)),
      longitude: Number(longitude.toFixed(6)),
      postcode: address.postcode,
      city: address.city,
      country_code: address.country_code,
      label: hit.display_name,
    };
  } catch {
    return null;
  }
}

export function SchoolLocationPicker({ latitude, longitude, query = "", onPick }: Props) {
  useLang();
  const lat = parseCoord(latitude);
  const lng = parseCoord(longitude);
  const [mapOpen, setMapOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [finding, setFinding] = useState(false);
  const [zoom, setZoom] = useState(16);
  const [center, setCenter] = useState({ lat: lat ?? 51.5074, lng: lng ?? -0.1278 });
  const [search, setSearch] = useState(query);
  const [placeLabel, setPlaceLabel] = useState("");
  const mapRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; lat: number; lng: number; moved: boolean } | null>(null);
  const [size, setSize] = useState({ w: 640, h: 420 });

  useEffect(() => {
    setSearch(query);
  }, [query]);

  useEffect(() => {
    if (lat == null || lng == null) return;
    setCenter({ lat, lng });
  }, [lat, lng]);

  useEffect(() => {
    if (!mapOpen || !mapRef.current) return;
    const el = mapRef.current;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setSize({
        w: Math.max(1, Math.round(rect.width) || el.clientWidth || 640),
        h: Math.max(1, Math.round(rect.height) || el.clientHeight || 420),
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.scrollIntoView({ block: "nearest" });
    return () => observer.disconnect();
  }, [mapOpen]);

  const tiles = useMemo(() => {
    const origin = project(center.lat, center.lng, zoom);
    const left = origin.x * TILE - size.w / 2;
    const top = origin.y * TILE - size.h / 2;
    const startX = Math.floor(left / TILE);
    const startY = Math.floor(top / TILE);
    const endX = Math.floor((left + size.w) / TILE);
    const endY = Math.floor((top + size.h) / TILE);
    const max = 2 ** zoom;
    const out: { key: string; src: string; left: number; top: number }[] = [];
    for (let x = startX; x <= endX; x += 1) {
      for (let y = startY; y <= endY; y += 1) {
        if (y < 0 || y >= max) continue;
        const wrapped = ((x % max) + max) % max;
        out.push({
          key: `${zoom}-${wrapped}-${y}-${x}`,
          src: `https://tile.openstreetmap.org/${zoom}/${wrapped}/${y}.png`,
          left: x * TILE - left,
          top: y * TILE - top,
        });
      }
    }
    return out;
  }, [center.lat, center.lng, size.h, size.w, zoom]);

  const marker = useMemo(() => {
    if (lat == null || lng == null) return null;
    const origin = project(center.lat, center.lng, zoom);
    const point = project(lat, lng, zoom);
    return {
      left: size.w / 2 + (point.x - origin.x) * TILE,
      top: size.h / 2 + (point.y - origin.y) * TILE,
    };
  }, [center.lat, center.lng, lat, lng, size.h, size.w, zoom]);

  const applyPoint = async (nextLat: number, nextLng: number, known?: Place) => {
    const latitudeValue = Number(nextLat.toFixed(6));
    const longitudeValue = Number(nextLng.toFixed(6));
    setCenter({ lat: latitudeValue, lng: longitudeValue });
    setZoom((current) => Math.max(current, 16));
    onPick({ latitude: latitudeValue, longitude: longitudeValue, ...known });
    const place = known?.label ? known : await reversePlace(latitudeValue, longitudeValue);
    if (place.label) setPlaceLabel(place.label);
    onPick(place);
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      toast.error(tx("This browser cannot read the current location", "لا يمكن لهذا المتصفح قراءة الموقع الحالي"));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setMapOpen(true);
        setZoom(16);
        void applyPoint(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setLocating(false);
        toast.error(tx("Location permission is needed to fill latitude and longitude", "يلزم إذن الموقع لتعبئة خط العرض وخط الطول"));
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const openMap = async () => {
    setMapOpen(true);
    if (lat != null && lng != null) {
      setCenter({ lat, lng });
      setZoom(16);
      const place = await reversePlace(lat, lng);
      if (place.label) setPlaceLabel(place.label);
      return;
    }
    const found = await searchPlace(query || search);
    if (!found) {
      toast.error(tx("Add a postcode or address, or click the map to set the school location", "أضف رمزاً بريدياً أو عنواناً، أو انقر على الخريطة لتحديد موقع المدرسة"));
      return;
    }
    setSearch(found.label || query || search);
    void applyPoint(found.latitude, found.longitude, found);
  };

  const findPlace = async () => {
    setFinding(true);
    const found = await searchPlace(search);
    setFinding(false);
    if (!found) {
      toast.error(tx("No map location matched that search", "لم يطابق أي موقع على الخريطة هذا البحث"));
      return;
    }
    setMapOpen(true);
    void applyPoint(found.latitude, found.longitude, found);
  };

  const mapHref =
    lat != null && lng != null
      ? `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`
      : "";

  return (
    <div className="space-y-3 md:col-span-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={locating} onClick={useMyLocation}>
          <LocateFixed className="h-4 w-4" /> {locating ? tx("Finding location…", "جارٍ تحديد الموقع…") : tx("Use my location", "استخدام موقعي")}
        </Button>
        <Button type="button" variant="outline" onClick={() => void openMap()}>
          <MapPinned className="h-4 w-4" /> {mapOpen ? tx("Show school on map", "عرض المدرسة على الخريطة") : tx("Choose on map", "اختيار على الخريطة")}
        </Button>
        {mapHref ? (
          <Button type="button" variant="outline" asChild>
            <a href={mapHref} target="_blank" rel="noreferrer">
              {tx("Open on map", "فتح على الخريطة")}
            </a>
          </Button>
        ) : null}
      </div>
      {mapOpen ? (
        <div className="overflow-hidden rounded-2xl border" dir="ltr">
          <div className="flex gap-2 border-b bg-card p-2">
            <input
              className="min-w-0 flex-1 rounded-md border px-3 py-2 text-sm"
              value={search}
              placeholder={tx("Search address, postcode, or place", "ابحث عن عنوان أو رمز بريدي أو مكان")}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void findPlace();
                }
              }}
            />
            <Button type="button" variant="outline" disabled={finding} onClick={() => void findPlace()}>
              {finding ? tx("Finding…", "جارٍ البحث…") : tx("Find", "بحث")}
            </Button>
          </div>
          <div
            ref={mapRef}
            className="relative h-[420px] w-full cursor-crosshair touch-none overflow-hidden bg-[#d9e7d3]"
            onPointerDown={(e) => {
              drag.current = { x: e.clientX, y: e.clientY, lat: center.lat, lng: center.lng, moved: false };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const start = drag.current;
              if (!start) return;
              const dx = e.clientX - start.x;
              const dy = e.clientY - start.y;
              if (Math.abs(dx) + Math.abs(dy) > 4) start.moved = true;
              if (!start.moved) return;
              const origin = project(start.lat, start.lng, zoom);
              const next = unproject(origin.x - dx / TILE, origin.y - dy / TILE, zoom);
              setCenter({ lat: next.lat, lng: next.lng });
            }}
            onPointerUp={(e) => {
              const start = drag.current;
              drag.current = null;
              if (!start || start.moved || !mapRef.current) return;
              const rect = mapRef.current.getBoundingClientRect();
              const origin = project(center.lat, center.lng, zoom);
              const x = origin.x + (e.clientX - rect.left - rect.width / 2) / TILE;
              const y = origin.y + (e.clientY - rect.top - rect.height / 2) / TILE;
              const point = unproject(x, y, zoom);
              void applyPoint(point.lat, point.lng);
            }}
          >
            {tiles.map((tile) => (
              <img
                key={tile.key}
                src={tile.src}
                alt=""
                draggable={false}
                referrerPolicy="strict-origin-when-cross-origin"
                className="pointer-events-none absolute max-w-none"
                style={{ left: tile.left, top: tile.top, width: TILE, height: TILE }}
              />
            ))}
            {marker ? (
              <svg
                viewBox="0 0 28 40"
                aria-hidden="true"
                className="pointer-events-none absolute h-10 w-7 -translate-x-1/2 -translate-y-full text-primary drop-shadow"
                style={{ left: marker.left, top: marker.top }}
              >
                <path
                  d="M14 0C6.3 0 0 6.3 0 14c0 10.5 14 26 14 26s14-15.5 14-26C28 6.3 21.7 0 14 0z"
                  fill="currentColor"
                />
                <circle cx="14" cy="14" r="5" fill="white" />
              </svg>
            ) : null}
            <div className="absolute end-2 top-2 flex flex-col gap-1">
              <button
                type="button"
                className="h-8 w-8 rounded-md border bg-card text-lg font-semibold"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setZoom((z) => Math.min(18, z + 1))}
              >
                +
              </button>
              <button
                type="button"
                className="h-8 w-8 rounded-md border bg-card text-lg font-semibold"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setZoom((z) => Math.max(3, z - 1))}
              >
                −
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <span>{placeLabel || tx("Click the map to set the school location.", "انقر على الخريطة لتحديد موقع المدرسة.")}</span>
            <span>© OpenStreetMap</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
