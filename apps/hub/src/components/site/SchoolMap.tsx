type Props = {
  latitude?: number | null;
  longitude?: number | null;
  name?: string;
  address?: string | null;
  city?: string | null;
};

/** Default Google Maps roadmap embed (no 3D / satellite). */
export function SchoolMap({ latitude, longitude, name, address, city }: Props) {
  if (latitude == null || longitude == null) {
    const q = [address, city, name].filter(Boolean).join(", ");
    if (!q) return null;
    const href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
    return (
      <p className="mt-3 text-sm">
        <a href={href} target="_blank" rel="noreferrer" className="font-semibold text-primary underline-offset-2 hover:underline">
          Open in Google Maps
        </a>
      </p>
    );
  }

  const q = encodeURIComponent(`${latitude},${longitude}`);
  // output=embed + t=m → classic roadmap (not satellite / 3D)
  const src = `https://maps.google.com/maps?q=${q}&z=15&t=m&output=embed&iwloc=near`;
  const link = `https://www.google.com/maps/search/?api=1&query=${latitude}%2C${longitude}`;

  return (
    <div className="mt-4 overflow-hidden rounded-2xl border">
      <iframe title={name ? `Map of ${name}` : "School map"} src={src} className="h-56 w-full border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
      <div className="flex items-center justify-between gap-2 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <span>
          {latitude.toFixed(5)}, {longitude.toFixed(5)}
        </span>
        <a href={link} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
          Open in Google Maps
        </a>
      </div>
    </div>
  );
}
