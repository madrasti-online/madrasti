import { createFileRoute, Link } from "@tanstack/react-router";
import { Mail, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import logo from "@/assets/madrasti-logo.png.asset.json";

export const Route = createFileRoute("/register/school")({
  head: () => ({
    meta: [
      { title: "Register your school — Madrasti" },
      { name: "description", content: "Schools join Madrasti with an invite email from our team." },
      { property: "og:title", content: "Register your school — Madrasti" },
      { property: "og:description", content: "Get an invite and register your school on Madrasti." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RegisterSchoolGate,
});

function RegisterSchoolGate() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-12">
      <img src={logo.url} alt="مدرستي" className="mb-6 h-14 w-auto self-start object-contain" />
      <h1 className="text-3xl font-extrabold">Register your school</h1>
      <p className="mt-3 text-muted-foreground">
        Schools join Madrasti with an <b>invite email</b> from our team. Open the link in that email to create your
        account and school profile.
      </p>
      <div className="mt-6 rounded-3xl border bg-card p-6 shadow-[var(--shadow-soft)]">
        <div className="flex gap-3">
          <Mail className="h-6 w-6 shrink-0 text-primary" />
          <div className="text-sm">
            <p className="font-semibold">Have an invite?</p>
            <p className="mt-1 text-muted-foreground">
              Use the button in your email, or paste the invite link (it looks like{" "}
              <code className="rounded bg-muted px-1">/invite/school?token=…</code>).
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button asChild>
            <a href="mailto:hello@madrasti.online?subject=School%20registration%20invite">
              Request an invite <ArrowRight />
            </a>
          </Button>
          <Button asChild variant="outline">
            <Link to="/auth">Sign in</Link>
          </Button>
        </div>
      </div>
      <p className="mt-6 text-xs text-muted-foreground">
        Local testing: run{" "}
        <code className="rounded bg-muted px-1">.\scripts\invite-school.ps1 -Email you@school.com -SchoolName "…"</code>{" "}
        then open the printed link.
      </p>
    </div>
  );
}
