import { createFileRoute, redirect } from "@tanstack/react-router";

/** /en and /ar set language then open home. */
export const Route = createFileRoute("/$locale/")({
  beforeLoad: ({ params }) => {
    const locale = params.locale;
    if (locale === "en" || locale === "ar") {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("madrasti-lang", locale);
      }
    }
    throw redirect({ to: "/" });
  },
});
