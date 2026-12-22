import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SocialLogo } from "@/components/auth/SocialLogos";
import { API_BASE } from "@/lib/api";

type Provider = { id: string; label: string; configured: boolean };

const FALLBACK: Provider[] = [
  { id: "google", label: "Google", configured: false },
  { id: "facebook", label: "Facebook", configured: false },
  { id: "apple", label: "Apple", configured: false },
];

export function SocialLoginButtons({ divider = "or with email" }: { divider?: string }) {
  const [oauth, setOauth] = useState<Provider[]>([]);

  useEffect(() => {
    void fetch(`${API_BASE}/auth/oauth/providers`)
      .then((r) => r.json())
      .then((d) => setOauth((d.providers || []) as Provider[]))
      .catch(() => setOauth(FALLBACK));
  }, []);

  const social = (id: string, configured: boolean, label: string) => {
    if (!configured) {
      toast.error(`${label} login is not configured yet — ask a platform admin to add keys in Settings.`);
      return;
    }
    window.location.href = `${API_BASE}/auth/oauth/${id}/start`;
  };

  const providers = oauth.length ? oauth : FALLBACK;

  return (
    <>
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {providers.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => social(p.id, p.configured, p.label)}
            className="flex items-center justify-center gap-2 rounded-xl border bg-card py-3 font-semibold transition hover:-translate-y-0.5 hover:border-primary disabled:opacity-60"
            aria-label={`Continue with ${p.label}`}
          >
            <SocialLogo id={p.id} className="h-5 w-5" />
            <span>{p.label}</span>
            {!p.configured ? <span className="text-[10px] font-normal text-muted-foreground">off</span> : null}
          </button>
        ))}
      </div>
      <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
        <div className="h-px flex-1 bg-border" />
        {divider}
        <div className="h-px flex-1 bg-border" />
      </div>
    </>
  );
}
