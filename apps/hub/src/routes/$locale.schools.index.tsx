import { createFileRoute, redirect } from "@tanstack/react-router";

/** SEO entry: /en/schools and /ar/schools set language then open schools. */
export const Route = createFileRoute("/$locale/schools/")({
  beforeLoad: ({ params }) => {
    const locale = params.locale;
    if (locale === "en" || locale === "ar") {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("madrasti-lang", locale);
      }
    }
    throw redirect({ to: "/schools" });
  },
});
