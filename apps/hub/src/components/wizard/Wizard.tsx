import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ExternalLink, Plus, Trash2, Upload } from "lucide-react";
import logo from "@/assets/madrasti-logo.png.asset.json";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { validateRegistrationStep, type RegistrationRole } from "@/data/registration";
import { saveDemoDraft } from "@/lib/onboarding-demo";
import { submitTutorApplication, uploadSchoolRegistrationFile, uploadTutorApplicationFile } from "@/lib/api";
import { toast } from "sonner";
import { tx, useLang } from "@/lib/i18n";

export type FieldType = "text" | "email" | "tel" | "date" | "number" | "password" | "time" | "textarea" | "select" | "multi" | "check" | "toggle" | "file" | "repeat" | "week" | "cards";
export type UploadedFile = { name: string; url: string; kind: string; description?: string };
export type Field = {
  key: string;
  label: string;
  type?: FieldType;
  required?: boolean;
  options?: string[];
  fields?: Field[]; // for repeat
  cards?: { name: string; lines: string[] }[];
  full?: boolean;
  /** For file fields that upload to the API during registration */
  docKind?: "id" | "dbs" | "cert" | "security" | "other" | "photo" | "logo" | "cover" | "reg" | "charity";
};
export type Step = { title: string; sub?: string; fields: Field[] };
type Val =
  | string
  | boolean
  | string[]
  | UploadedFile
  | Record<string, unknown>[]
  | Record<string, { on: boolean; start: string; end: string }>;
type Data = Record<string, Val>;

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const DOC_FIELD_KEYS = ["idFront", "idBack", "addressProof", "dbsDoc", "certDoc", "otherDoc", "photo"];

function isUploadedFile(v: unknown): v is UploadedFile {
  return !!v && typeof v === "object" && "url" in (v as object) && "name" in (v as object);
}

export function Wizard({ title, steps, statuses, checklist, role }: { title: string; steps: Step[]; statuses: string[]; checklist?: string[]; role?: RegistrationRole }) {
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [data, setData] = useState<Data>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const step = steps[i];
  const last = i === steps.length - 1;
  const set = (k: string, v: Val) => setData((d) => ({ ...d, [k]: v }));
  if (!step) return null;

  const missing = (s: Step) => validateRegistrationStep(s, data);
  const pwMismatch = step.fields.some((f) => f.key === "confirmPassword") && data["password"] !== data["confirmPassword"];

  const next = async () => {
    const m = last ? steps.flatMap(missing) : missing(step);
    if (pwMismatch) m.push("Passwords must match");
    if (m.length) return setErrors(m);
    setErrors([]);
    if (last) {
      if (role) saveDemoDraft(role, data);
      if (role === "tutor") {
        setSubmitting(true);
        try {
          const subjects = Array.isArray(data.subjects) ? data.subjects.join(", ") : undefined;
          const fullName = String(data.firstName || data.displayName || "").trim();
          const email = String(data.email || "").trim();
          const documents: UploadedFile[] = [];
          for (const key of DOC_FIELD_KEYS) {
            const v = data[key];
            if (isUploadedFile(v)) documents.push(v);
          }
          const form_data: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(data)) {
            if (k === "password" || k === "confirmPassword") continue;
            if (isUploadedFile(v)) continue;
            form_data[k] = v;
          }
          await submitTutorApplication({
            email,
            full_name: fullName,
            subjects,
            city: typeof data.city === "string" ? data.city : undefined,
            bio: typeof data.shortBio === "string" ? data.shortBio : typeof data.bio === "string" ? data.bio : undefined,
            phone: typeof data.mobile === "string" ? data.mobile : undefined,
            password: typeof data.password === "string" ? data.password : undefined,
            form_data,
            documents,
          });
          setSubmitted(true);
          toast.success("Submitted for admin approval");
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Submit failed");
          setSubmitting(false);
          return;
        } finally {
          setSubmitting(false);
        }
      }
      return setDone(true);
    }
    setDir(1);
    setI(i + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const back = () => { setDir(-1); setErrors([]); setI(i - 1); };

  if (done)
    return (
      <Shell title={title}>
        <div className="animate-in zoom-in-95 fade-in rounded-3xl border bg-card p-10 text-center duration-500">
          <CheckCircle2 className="mx-auto h-20 w-20 animate-bounce text-primary" />
          <h1 className="mt-4 text-3xl font-extrabold">{submitted ? "Submitted for approval" : "Your draft is ready"}</h1>
          <p className="mt-2 text-muted-foreground">
            {submitted
              ? "An admin will review your tutor application. You’ll get access after approval."
              : "Complete your remaining details in Registration details, then submit for approval."}
          </p>
          {!submitted ? (
            <p className="mt-2 text-sm text-muted-foreground">Demo only · No account is created. Drafts last until the page is refreshed. Use the matching demo account to continue.</p>
          ) : null}
          <Button asChild className="mt-5"><Link to="/auth">Continue to sign in</Link></Button>
          <div className="mx-auto mt-8 flex max-w-xl flex-wrap justify-center gap-2">
            {statuses.map((s, k) => (
              <span key={s} className={`rounded-full px-3 py-1 text-xs font-bold ${k === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{s}</span>
            ))}
          </div>
          {checklist && (
            <div className="mx-auto mt-8 max-w-md text-start">
              <h2 className="font-bold">Your onboarding checklist</h2>
              <ul className="mt-3 space-y-2">{checklist.map((c) => <li key={c} className="flex items-center gap-2 rounded-xl border p-3 text-sm"><span className="h-4 w-4 rounded border-2 border-primary" />{c}</li>)}</ul>
            </div>
          )}
          <Link to="/" className="mt-8 inline-block rounded-full bg-primary px-7 py-3 font-semibold text-primary-foreground">Back to home</Link>
        </div>
      </Shell>
    );

  return (
    <Shell title={title}>
      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <ol className="hidden space-y-1 lg:block">
          {steps.map((s, k) => (
            <li key={s.title}>
              <Button variant="ghost" disabled={k > i} onClick={() => { setDir(k < i ? -1 : 1); setErrors([]); setI(k); }} className={`h-auto flex w-full items-center justify-start gap-3 rounded-xl px-3 py-2 text-start text-sm whitespace-normal transition ${k === i ? "bg-primary text-primary-foreground" : k < i ? "hover:bg-muted" : "opacity-50"}`}>
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${k < i ? "bg-accent text-accent-foreground" : k === i ? "bg-primary-foreground text-primary" : "bg-muted"}`}>{k < i ? <Check className="h-4 w-4" /> : k + 1}</span>
                {s.title}
              </Button>
            </li>
          ))}
        </ol>
        <div>
          <div className="mb-4 flex items-center justify-between text-sm font-semibold text-muted-foreground">
            <span>Step {i + 1} of {steps.length}</span>
            <span>{Math.round(((i + 1) / steps.length) * 100)}%</span>
          </div>
          <div className="mb-6 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-gradient-to-r from-primary to-glow transition-all duration-700" style={{ width: `${((i + 1) / steps.length) * 100}%` }} />
          </div>
          <div key={i} className={`animate-in fade-in duration-500 ${dir > 0 ? "slide-in-from-right-8" : "slide-in-from-left-8"} rounded-3xl border bg-card p-6 md:p-8`}>
            <h1 className="text-2xl font-extrabold md:text-3xl">{step.title}</h1>
            {step.sub && <p className="mt-1 text-muted-foreground">{step.sub}</p>}
            {last ? <Review steps={steps} data={data} missing={missing} /> : (
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                {step.fields.map((f) => <FieldView key={f.key} f={f} value={data[f.key]} onChange={(v) => set(f.key, v)} uploadEnabled={role === "tutor"} />)}
              </div>
            )}
            {errors.length > 0 && (
              <div role="alert" className="mt-6 animate-in shake rounded-xl bg-destructive/10 p-4 text-sm text-destructive">Please complete: {errors.join(", ")}</div>
            )}
            <div className="mt-8 flex justify-between">
              <Button variant="outline" onClick={back} disabled={i === 0}><ArrowLeft className="h-4 w-4" /> Back</Button>
              <div className="flex flex-wrap justify-end gap-2">
                {!last && !step.fields.some(f => f.required) && <Button variant="ghost" onClick={() => { setErrors([]); setDir(1); setI(i + 1); }}>Skip for now</Button>}
                <Button onClick={() => void next()} disabled={submitting}>
                  {submitting ? "Submitting…" : last ? "Finish registration" : "Continue"} <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div className="pointer-events-none absolute -end-32 -top-32 h-96 w-96 animate-blob rounded-full bg-glow/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -start-32 h-96 w-96 animate-blob rounded-full bg-accent/20 blur-3xl" style={{ animationDelay: "4s" }} />
      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link to="/"><img src={logo.url} alt="Madrasti" className="h-11" /></Link>
        <span className="font-display font-bold text-primary">{title}</span>
      </header>
      <main className="relative mx-auto max-w-6xl px-6 pb-20">{children}</main>
    </div>
  );
}

const inputCls = "w-full rounded-xl border bg-background px-3 py-2.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

export function FieldView({
  f,
  value,
  onChange,
  uploadEnabled = false,
  uploadRole,
}: {
  f: Field;
  value: Val | undefined;
  onChange: (v: Val) => void;
  uploadEnabled?: boolean;
  uploadRole?: RegistrationRole;
}) {
  const [uploading, setUploading] = useState(false);
  useLang();
  const t = f.type ?? "text";
  const label = <span className="mb-1.5 block text-sm font-semibold">{f.label}{f.required && <span className="text-destructive"> *</span>}</span>;
  const wide = f.full || ["textarea", "multi", "repeat", "week", "cards", "file", "check", "toggle"].includes(t);
  const wrap = (el: React.ReactNode) => <div className={wide ? "md:col-span-2" : ""}>{el}</div>;
  const canUpload = uploadEnabled || !!uploadRole;

  if (t === "check" || t === "toggle")
    return wrap(
      <label className="flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-lg border bg-background px-2.5 py-1.5">
        <span className="truncate text-xs font-medium leading-none sm:text-sm">
          {f.label}
          {f.required ? <span className="text-destructive"> *</span> : null}
        </span>
        <Switch
          checked={!!value}
          onCheckedChange={(v) => onChange(v)}
          className="shrink-0"
          aria-label={f.label}
        />
      </label>,
    );
  if (t === "select")
    return wrap(<label>{label}<select value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} className={inputCls}><option value="">{tx("Select…", "اختر…")}</option>{f.options?.map((o) => <option key={o}>{o}</option>)}</select></label>);
  if (t === "multi") {
    const arr = (value as string[]) ?? [];
    return wrap(<div>{label}<div className="flex flex-wrap gap-2">{f.options?.map((o) => { const on = arr.includes(o); return <button type="button" key={o} onClick={() => onChange(on ? arr.filter((x) => x !== o) : [...arr, o])} className={`rounded-full border px-4 py-2 text-sm font-semibold transition hover:-translate-y-0.5 ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary"}`}>{on && <Check className="me-1 inline h-3.5 w-3.5" />}{o}</button>; })}</div></div>);
  }
  if (t === "cards")
    return wrap(<div>{label}<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{f.cards?.map((c) => <button type="button" key={c.name} onClick={() => onChange(c.name)} className={`rounded-2xl border-2 p-4 text-start transition hover:-translate-y-1 ${value === c.name ? "border-primary bg-secondary shadow-[var(--shadow-soft)]" : "hover:border-primary/50"}`}><b className="font-display text-lg">{c.name}</b><ul className="mt-2 space-y-1 text-xs text-muted-foreground">{c.lines.map((l) => <li key={l}>{l}</li>)}</ul></button>)}</div></div>);
  if (t === "file") {
    const uploaded = isUploadedFile(value) ? value : null;
    const displayName = uploaded?.name || (typeof value === "string" ? value : "");
    const onPick = async (file: File | undefined) => {
      if (!file) return;
      if (!canUpload) {
        onChange(file.name);
        return;
      }
      setUploading(true);
      try {
        if (uploadRole === "school" || f.docKind === "logo" || f.docKind === "cover" || f.docKind === "reg" || f.docKind === "charity") {
          const schoolKind =
            f.docKind === "logo" || f.docKind === "cover" || f.docKind === "reg" || f.docKind === "charity"
              ? f.docKind
              : "other";
          const result = await uploadSchoolRegistrationFile(file, schoolKind);
          onChange(result);
        } else {
          const docKind = f.docKind === "photo" ? "other" : f.docKind || "other";
          const kind = f.docKind === "photo" ? "photo" : "doc";
          const result = await uploadTutorApplicationFile(file, {
            kind,
            doc_kind: docKind,
            doc_name: file.name,
          });
          onChange(result);
        }
        toast.success(tx("Document uploaded", "تم رفع المستند"));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : tx("Upload failed", "تعذّر الرفع"));
      } finally {
        setUploading(false);
      }
    };
    return wrap(
      <div>
        {label}
        <label className="block cursor-pointer">
          <div className="flex items-center gap-3 rounded-xl border-2 border-dashed p-3 text-sm text-muted-foreground transition hover:border-primary">
            <Upload className="h-5 w-5 shrink-0 text-primary" />
            <span className="truncate">{uploading ? tx("Uploading…", "جارٍ الرفع…") : displayName || tx("Choose file (PDF or image)…", "اختر ملفًا (PDF أو صورة)…")}</span>
          </div>
          <input
            type="file"
            accept="image/*,.pdf,application/pdf,.doc,.docx"
            className="hidden"
            disabled={uploading}
            onChange={(e) => void onPick(e.target.files?.[0])}
          />
        </label>
        {uploaded?.url ? (
          <a href={uploaded.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            <ExternalLink className="h-3.5 w-3.5" /> {tx("Open uploaded file", "فتح الملف المرفوع")}
          </a>
        ) : null}
      </div>,
    );
  }
  if (t === "textarea")
    return wrap(<label>{label}<textarea rows={4} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} className={inputCls} /></label>);
  if (t === "week") {
    const w = (value as Record<string, { on: boolean; start: string; end: string }>) ?? {};
    return wrap(<div>{label}<div className="space-y-2">{days.map((d) => { const r = w[d] ?? { on: false, start: "09:00", end: "17:00" }; const upd = (p: Partial<typeof r>) => onChange({ ...w, [d]: { ...r, ...p } }); return <div key={d} className="flex flex-wrap items-center gap-3 rounded-xl border p-3"><label className="flex w-40 items-center justify-between gap-2 font-semibold"><span>{d}</span><button type="button" onClick={() => upd({ on: !r.on })} className={`relative h-6 w-11 shrink-0 rounded-full transition ${r.on ? "bg-primary" : "bg-muted-foreground/30"}`} aria-pressed={r.on}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-card shadow transition-all ${r.on ? "start-[22px]" : "start-0.5"}`} /></button></label>{r.on && <><input type="time" value={r.start} onChange={(e) => upd({ start: e.target.value })} className="rounded-lg border px-2 py-1" />–<input type="time" value={r.end} onChange={(e) => upd({ end: e.target.value })} className="rounded-lg border px-2 py-1" /></>}</div>; })}</div></div>);
  }
  if (t === "repeat") {
    const rows = (value as Record<string, unknown>[]) ?? [{}];
    return wrap(
      <div>{label}
        <div className="space-y-4">
          {rows.map((row, k) => (
            <div key={k} className="animate-in fade-in slide-in-from-bottom-2 rounded-2xl border bg-muted/40 p-4">
              <div className="mb-3 flex items-center justify-between"><b>#{k + 1}</b>{rows.length > 1 && <button type="button" aria-label="Remove" onClick={() => onChange(rows.filter((_, j) => j !== k))} className="text-destructive"><Trash2 className="h-4 w-4" /></button>}</div>
              <div className="grid gap-3 md:grid-cols-2">
                {f.fields?.map((sf) => <FieldView key={sf.key} f={sf} value={row[sf.key] as Val} onChange={(v) => onChange(rows.map((r, j) => (j === k ? { ...r, [sf.key]: v } : r)))} uploadEnabled={uploadEnabled} uploadRole={uploadRole} />)}
              </div>
            </div>
          ))}
          <button type="button" onClick={() => onChange([...rows, {}])} className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold hover:border-primary"><Plus className="h-4 w-4" /> {tx("Add another", "إضافة آخر")}</button>
        </div>
      </div>,
    );
  }
  return wrap(<label>{label}<input type={t} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} className={inputCls} /></label>);
}

function show(v: unknown): string {
  if (isUploadedFile(v)) return v.name || tx("Uploaded file", "ملف مرفوع");
  if (Array.isArray(v)) return v.length && typeof v[0] === "object" ? tx(`${v.length} item(s)`, `${v.length} عناصر`) : v.join(", ");
  if (typeof v === "boolean") return v ? tx("Yes", "نعم") : tx("No", "لا");
  if (v && typeof v === "object") return Object.entries(v as Record<string, { on: boolean; start: string; end: string }>).filter(([, r]) => r.on).map(([d, r]) => `${d.slice(0, 3)} ${r.start}-${r.end}`).join(", ") || "—";
  return (v as string) || "—";
}

function Review({ steps, data, missing }: { steps: Step[]; data: Data; missing: (s: Step) => string[] }) {
  useLang();
  const all = steps.slice(0, -1);
  const gaps = all.flatMap((s) => missing(s).map((m) => `${s.title}: ${m}`));
  return (
    <div className="mt-6 space-y-4">
      {gaps.length > 0 && <div className="rounded-xl bg-accent/20 p-4 text-sm"><b>{tx("Missing fields", "حقول ناقصة")}</b><ul className="mt-1 list-disc ps-5">{gaps.map((g) => <li key={g}>{g}</li>)}</ul></div>}
      {all.map((s) => (
        <details key={s.title} className="group rounded-2xl border p-4" open>
          <summary className="cursor-pointer font-bold">{s.title}</summary>
          <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {s.fields.filter((f) => f.type !== "password").map((f) => <div key={f.key} className="flex justify-between gap-2 border-b py-1"><dt className="text-muted-foreground">{f.label}</dt><dd className="text-end font-medium">{show(data[f.key])}</dd></div>)}
          </dl>
        </details>
      ))}
    </div>
  );
}
