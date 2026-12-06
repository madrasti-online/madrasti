import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { API_BASE } from "@/lib/api";
import { apiLogin, getAccessToken, setTokens } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";
import logo from "@/assets/madrasti-logo.png.asset.json";

type Info =
  | { valid: true; email: string; student_name: string | null; class_title: string | null; tutor_name: string | null }
  | { valid: false; reason: string };

export const Route = createFileRoute("/tutor-invite/$token")({
  head: () => ({
    meta: [
      { title: "Join your class — Madrasti" },
      { name: "description", content: "Accept your class invite on Madrasti." },
    ],
  }),
  component: TutorInvitePage,
});

const inputCls =
  "mt-1.5 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

function reasonText(reason: string): string {
  if (reason === "used") return tx("This invite was already used. Sign in to see your work.", "تم استخدام هذه الدعوة من قبل. سجّل الدخول لترى أعمالك.");
  if (reason === "expired") return tx("This invite has expired. Ask your tutor for a new one.", "انتهت صلاحية هذه الدعوة. اطلب من معلمك دعوة جديدة.");
  return tx("This invite link is not valid.", "رابط الدعوة هذا غير صالح.");
}

function TutorInvitePage() {
  useLang();
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const [info, setInfo] = useState<Info | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const loggedIn = Boolean(getAccessToken());

  useEffect(() => {
    void fetch(`${API_BASE}/modules/tutor_tools/tutor-invites/public/${encodeURIComponent(token)}`)
      .then(async (res) => setInfo((await res.json()) as Info))
      .catch(() => setInfo({ valid: false, reason: "not_found" }));
  }, [token]);

  const accept = async () => {
    setBusy(true);
    try {
      let access = getAccessToken();
      if (!access) {
        if (!email.trim() || password.length < 8) {
          throw new Error(
            tx(
              "Enter the email this invite was sent to, and your password.",
              "أدخل البريد الذي وصلته الدعوة، وكلمة المرور.",
            ),
          );
        }
        const tokens = await apiLogin(email.trim(), password);
        setTokens(tokens);
        access = tokens.access_token;
      }
      const res = await fetch(`${API_BASE}/modules/tutor_tools/tutor-invites/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${access}` },
        body: JSON.stringify({ token }),
      });
      const data = (await res.json().catch(() => ({}))) as { detail?: string; class_title?: string };
      if (!res.ok) throw new Error(data.detail || tx(`Could not join (${res.status})`, `تعذّر الانضمام (${res.status})`));
      toast.success(tx(`Joined ${data.class_title || "your class"}`, `تم الانضمام إلى ${data.class_title || "الحصة"}`));
      void navigate({ to: "/dashboard/$page", params: { page: "tutorWork" } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Could not join", "تعذّر الانضمام"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-background md:grid-cols-2">
      {/* Brand panel — same look as the sign-in page */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#03303c] p-12 text-white md:flex">
        <img src={logo.url} alt="مدرستي" className="h-12 w-auto self-start object-contain brightness-0 invert" />
        <div>
          <h2 className="text-3xl font-extrabold leading-tight">
            {tx("Your class, in your own account.", "حصتك، في حسابك الخاص.")}
          </h2>
          <p className="mt-3 max-w-md text-white/75">
            {tx(
              "Homework, Quran work and lessons from your tutor appear here once you join.",
              "الواجبات وأعمال القرآن والدروس من معلمك تظهر هنا بعد الانضمام.",
            )}
          </p>
        </div>
        <p className="text-sm text-white/50">© Madrasti.online</p>
      </aside>

      {/* Form panel */}
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">
          <img src={logo.url} alt="مدرستي" className="mb-8 h-12 w-auto object-contain md:hidden" />

          {!info ? (
            <p className="text-muted-foreground">{tx("Checking your invite…", "جارٍ التحقق من الدعوة…")}</p>
          ) : !info.valid ? (
            <div className="space-y-5">
              <h1 className="text-3xl font-extrabold">{tx("Join your class", "انضم إلى حصتك")}</h1>
              <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm">
                {reasonText(info.reason)}
              </div>
              <Button asChild variant="outline" className="rounded-xl">
                <Link to="/dashboard/$page" params={{ page: "tutorWork" }}>
                  {tx("Go to my work", "اذهب إلى أعمالي")}
                </Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <p className="text-sm text-muted-foreground">{tx("You were invited", "تمت دعوتك")}</p>
                <h1 className="mt-1 text-3xl font-extrabold">{info.class_title || tx("your class", "حصتك")}</h1>
                <p className="mt-3 text-muted-foreground">
                  <span className="font-semibold text-foreground">{info.tutor_name || tx("Your tutor", "معلمك")}</span>{" "}
                  {tx("invited", "دعا")}{" "}
                  <span className="font-semibold text-foreground">{info.student_name || tx("you", "أنت")}</span>{" "}
                  {tx("to join. You will see the homework and lessons they send here.", "للانضمام. ستشاهد هنا الواجبات والدروس التي يرسلها.")}
                </p>
              </div>

              {!loggedIn ? (
                <div className="space-y-4">
                  <label className="block text-sm font-semibold">
                    {tx("Email this invite was sent to", "البريد الذي وصلته الدعوة")}
                    <input
                      className={inputCls}
                      type="email"
                      dir="ltr"
                      placeholder={info.email}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                  <label className="block text-sm font-semibold">
                    {tx("Password", "كلمة المرور")}
                    <input
                      className={inputCls}
                      type="password"
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </label>
                  <p className="text-sm text-muted-foreground">
                    {tx("No account yet?", "ليس لديك حساب؟")}{" "}
                    <Link to="/auth" className="font-semibold text-primary underline-offset-4 hover:underline">
                      {tx("Create one", "أنشئ حسابًا")}
                    </Link>{" "}
                    {tx("with the same email, then open this link again.", "بنفس البريد، ثم افتح هذا الرابط مرة أخرى.")}
                  </p>
                </div>
              ) : (
                <p className="rounded-xl bg-primary/5 p-4 text-sm">
                  {tx("You are signed in. Press join to link your account.", "أنت مسجّل الدخول. اضغط انضمام لربط حسابك.")}
                </p>
              )}

              <Button className="h-12 w-full rounded-xl text-base" disabled={busy} onClick={() => void accept()}>
                {busy
                  ? tx("Joining…", "جارٍ الانضمام…")
                  : tx(`Join ${info.class_title || "class"}`, `انضم إلى ${info.class_title || "الحصة"}`)}
              </Button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
