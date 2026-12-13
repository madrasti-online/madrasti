import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/api";
import { getPublicLocaleOverride } from "@/lib/i18n";

const VOXBULK_ICON = "https://admin.voxbulk.com/favicon.png";
const VOXBULK_URL = "https://voxbulk.com";

declare global {
  interface Window {
    chatwootSDK?: { run: (opts: { websiteToken: string; baseUrl: string }) => void };
    chatwootSettings?: Record<string, unknown>;
    $chatwoot?: { toggle: (state?: "open" | "close") => void; isOpen?: boolean };
  }
}

/** Public chat launcher powered by VoxBulk. Email is optional in Chatwoot inbox settings. */
export function ChatwootWidget() {
  const [ready, setReady] = useState(false);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const onReady = () => {
      if (!cancelled) setReady(true);
    };
    window.addEventListener("chatwoot:ready", onReady);

    void fetch(`${API_BASE}/modules/engagement/public/widget`)
      .then((r) => r.json())
      .then((cfg: { enabled?: boolean; base_url?: string; website_token?: string; locale_map?: Record<string, string> }) => {
        if (cancelled || !cfg?.enabled || !cfg.website_token || !cfg.base_url) return;
        setEnabled(true);
        if (document.getElementById("cw-widget-script")) {
          setReady(true);
          return;
        }
        const loc = getPublicLocaleOverride() || "en";
        const mapped = (cfg.locale_map || {})[loc] || "en";
        window.chatwootSettings = {
          // Custom VoxBulk launcher replaces the default Chatwoot bubble.
          hideMessageBubble: true,
          position: "left",
          locale: mapped,
          type: "standard",
          launcherTitle: "Chat",
          showUnreadMessagesDialog: true,
        };
        const s = document.createElement("script");
        s.id = "cw-widget-script";
        s.src = `${cfg.base_url.replace(/\/$/, "")}/packs/js/sdk.js`;
        s.defer = true;
        s.async = true;
        s.onload = () => {
          window.chatwootSDK?.run({ websiteToken: cfg.website_token as string, baseUrl: cfg.base_url as string });
        };
        document.body.appendChild(s);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      window.removeEventListener("chatwoot:ready", onReady);
    };
  }, []);

  if (!enabled) return null;

  return (
    <div className="fixed bottom-5 start-5 z-[60] flex flex-col items-start gap-2">
      <a
        href={VOXBULK_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-full bg-card/95 px-2.5 py-1 text-[11px] font-medium text-muted-foreground shadow-sm ring-1 ring-border backdrop-blur hover:text-foreground"
      >
        Powered by Voxbulk
      </a>
      <button
        type="button"
        aria-label="Open chat"
        disabled={!ready}
        onClick={() => window.$chatwoot?.toggle()}
        className="grid h-14 w-14 place-items-center rounded-full bg-[#0f766e] text-white shadow-lg ring-2 ring-white/80 transition hover:scale-105 disabled:opacity-60"
      >
        <img src={VOXBULK_ICON} alt="" width={28} height={28} className="h-7 w-7 rounded-md object-contain" />
      </button>
    </div>
  );
}
