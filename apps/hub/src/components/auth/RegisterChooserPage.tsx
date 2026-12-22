import { PageShell } from "@/components/site/SiteHeader";
import { RegisterRolePicker } from "@/components/auth/RegisterRolePicker";
import { LocaleLink } from "@/components/site/LocaleLink";
import { useLang } from "@/lib/i18n";

export function RegisterChooserPage() {
  const { t } = useLang();
  const label = (key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  };

  return (
    <PageShell>
      <section className="mx-auto max-w-6xl px-6 py-12">
        <h1 className="text-4xl font-extrabold tracking-tight">
          {label("register.choose_title", "Choose how to join")}
        </h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          {label("register.choose_lead", "School, tutor, or student and parent.")}
        </p>
        <div className="mt-8">
          <RegisterRolePicker size="lg" />
        </div>
        <p className="mt-8 text-sm text-muted-foreground">
          {label("register.already", "Already have an account?")}{" "}
          <LocaleLink path="/auth" className="font-semibold text-primary">
            {label("nav.sign_in", "Sign in")}
          </LocaleLink>
        </p>
      </section>
    </PageShell>
  );
}
