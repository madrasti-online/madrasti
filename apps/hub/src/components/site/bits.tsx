import { Star } from "lucide-react";
import type { Review } from "@/data/catalog";
import { mediaUrl } from "@/lib/api";

export function Stars({ value, reviews }: { value: string; reviews?: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold">
      <Star className="h-4 w-4 fill-accent text-accent" /> {value}
      {reviews !== undefined && <span className="font-normal text-muted-foreground">({reviews})</span>}
    </span>
  );
}

export function Initials({
  name,
  src,
  className = "h-12 w-12 text-sm",
}: {
  name: string;
  src?: string | null;
  className?: string;
}) {
  const i = name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
  const photo = mediaUrl(src);
  if (photo) {
    return (
      <img
        src={photo}
        alt={name}
        className={`shrink-0 rounded-full object-cover bg-primary ${className}`}
      />
    );
  }
  return (
    <div className={`grid shrink-0 place-items-center rounded-full bg-primary font-bold text-primary-foreground ${className}`}>
      {i}
    </div>
  );
}

export function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-secondary-foreground">{children}</span>;
}

export function Panel({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`reveal rounded-3xl border bg-card p-6 ${className}`}>
      <h2 className="text-xl font-bold">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function ReviewList({ items }: { items: Review[] }) {
  return (
    <div className="space-y-4">
      {items.map((r) => (
        <div key={r.name} className="rounded-2xl bg-muted p-4">
          <div className="flex items-center gap-3">
            <Initials name={r.name} className="h-9 w-9 text-xs" />
            <b>{r.name}</b>
            <span className="ms-auto text-accent">{"★".repeat(r.stars)}</span>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{r.text}</p>
        </div>
      ))}
    </div>
  );
}

export function NotFoundBlock({ what }: { what: string }) {
  return <div className="mx-auto max-w-md py-32 text-center"><h1 className="text-3xl font-bold">{what} not found</h1></div>;
}
