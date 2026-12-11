import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "./auth";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

type Mode = "signin" | "register" | "forgot";

export const Route = createFileRoute("/$locale/auth")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { mode?: Mode | undefined; claim?: string | undefined; ref?: string | undefined } => ({
    mode: s["mode"] === "register" || s["mode"] === "forgot" ? (s["mode"] as Mode) : undefined,
    claim: typeof s["claim"] === "string" ? s["claim"] : undefined,
    ref: typeof s["ref"] === "string" ? s["ref"] : undefined,
  }),
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    return publicHead({
      locale: locale as PublicLocale,
      path: "/auth",
      titleKey: "auth.meta_title",
      descriptionKey: "auth.meta_description",
      noindex: true,
    });
  },
  component: AuthPage,
});
