import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/api";
import { getPublicLocaleOverride } from "@/lib/i18n";

const CHAT_LAUNCHER = "/brand/madrasti-chat-launcher.png";

declare global {
  interface Window {
    chatwootSDK?: { run: (opts: { websiteToken: string; baseUrl: string }) => void };
    chatwootSettings?: Record<string, unknown>;
    $chatwoot?: { toggle: (state?: "open" | "close") => void; isOpen?: boolean };
  }
}

/** Public chat launcher. Uses the full provided icon (no crop). */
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
          hideMessageBubble: true,
          position: "left",
          locale: mapped,
          type: "standard",
          launcherTitle: "Chat with us",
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
    <button
      type="button"
      aria-label="تحدث معنا — Chat with us"
      disabled={!ready}
      onClick={() => window.$chatwoot?.toggle()}
      className="fixed bottom-5 start-5 z-[60] inline-flex h-auto w-[126px] items-center justify-center bg-transparent p-0 shadow-none transition hover:scale-[1.03] disabled:opacity-60"
    >
      <img
        src={CHAT_LAUNCHER}
        alt="تحدث معنا — Chat with us"
        width={126}
        height={37}
        className="h-auto w-full max-w-[126px] object-contain object-center"
        draggable={false}
      />
    </button>
  );
}
