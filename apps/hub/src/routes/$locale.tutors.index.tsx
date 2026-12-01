import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/$locale/tutors/")({
  beforeLoad: ({ params }) => {
    const locale = params.locale;
    if (locale === "en" || locale === "ar") {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("madrasti-lang", locale);
      }
    }
    throw redirect({ to: "/tutors" });
  },
});
