import { useEffect, useMemo, useRef, useState } from "react";
import { LocateFixed, MapPinned } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

type Place = {
  latitude: number;
  longitude: number;
  postcode?: string | undefined;
  city?: string | undefined;
  country_code?: string | undefined;
};

type Props = {
  latitude: string;
  longitude: string;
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

async function reversePlace(latitude: number, longitude: number): Promise<Place> {
  const place: Place = { latitude, longitude };
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&addressdetails=1`,
      { headers: { Accept: "application/json" } },
    );
    if (!res.ok) return place;
    const data = (await res.json()) as {
      address?: { postcode?: string; city?: string; town?: string; village?: string; country_code?: string };
    };
    const address = data.address || {};
    place.postcode = address.postcode;
    place.city = address.city || address.town || address.village;
    place.country_code = address.country_code ? address.country_code.toUpperCase() : undefined;
  } catch {
    /* coordinates still apply if the place lookup is unavailable */
  }
  return place;
}

export function SchoolLocationPicker({ latitude, longitude, onPick }: Props) {
  const lat = parseCoord(latitude);
  const lng = parseCoord(longitude);
  const [mapOpen, setMapOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [zoom, setZoom] = useState(lat != null && lng != null ? 15 : 5);
  const [center, setCenter] = useState({ lat: lat ?? 51.5074, lng: lng ?? -0.1278 });
  const mapRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; lat: number; lng: number; moved: boolean } | null>(null);
  const [size, setSize] = useState({ w: 640, h: 280 });

  useEffect(() => {
    if (lat == null || lng == null) return;
    setCenter({ lat, lng });
  }, [lat, lng]);

  useEffect(() => {
    if (!mapOpen || !mapRef.current) return;
    const el = mapRef.current;
    const update = () => setSize({ w: el.clientWidth || 640, h: el.clientHeight || 280 });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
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

  const applyPoint = async (nextLat: number, nextLng: number) => {
    const latitudeValue = Number(nextLat.toFixed(6));
    const longitudeValue = Number(nextLng.toFixed(6));
    setCenter({ lat: latitudeValue, lng: longitudeValue });
    onPick({ latitude: latitudeValue, longitude: longitudeValue });
    const place = await reversePlace(latitudeValue, longitudeValue);
    onPick(place);
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      toast.error("This browser cannot read the current location");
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
        toast.error("Location permission is needed to fill latitude and longitude");
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const openMap = () => {
    setMapOpen(true);
    if (lat != null && lng != null) {
      setCenter({ lat, lng });
      setZoom(15);
    }
  };

  const mapHref =
    lat != null && lng != null
      ? `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`
      : "";

  return (
    <div className="space-y-3 md:col-span-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={locating} onClick={useMyLocation}>
          <LocateFixed className="h-4 w-4" /> {locating ? "Finding location…" : "Use my location"}
        </Button>
        <Button type="button" variant="outline" onClick={openMap}>
          <MapPinned className="h-4 w-4" /> Choose on map
        </Button>
        {mapHref ? (
          <Button type="button" variant="outline" asChild>
            <a href={mapHref} target="_blank" rel="noreferrer">
              Open on map
            </a>
          </Button>
        ) : null}
      </div>
      {mapOpen ? (
        <div className="overflow-hidden rounded-2xl border">
          <div
            ref={mapRef}
            className="relative h-72 w-full cursor-crosshair touch-none bg-muted"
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
                className="pointer-events-none absolute h-64 w-64 max-w-none"
                style={{ left: tile.left, top: tile.top }}
              />
            ))}
            {marker ? (
              <span
                className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-primary shadow"
                style={{ left: marker.left, top: marker.top }}
              />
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
            <span>Click the map to set the school location.</span>
            <span>© OpenStreetMap</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
