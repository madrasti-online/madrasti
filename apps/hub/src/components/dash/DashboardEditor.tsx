import { useMemo, useState } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Download, Pencil, Plus, Save, Search, Settings2, Trash2, X, ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { dashboards, type PageSpec } from "@/data/dashboards";
import { canEditRecords, columnKey, editorFields, validateRecord, type EditableRecord, type RecordFields } from "@/data/dashboard-editor";
import { dashboardQuery, persistRecord, persistSettings, removeRecord, type DashboardData } from "@/lib/dashboard-data";
import type { DashboardUser } from "@/lib/dashboard-session";
import { DashPage, DIcon } from "@/components/dash/DashPage";

export function DashboardEditor({ spec, user, settingsOpen = false }: { spec: PageSpec; user: DashboardUser; settingsOpen?: boolean }) {
  const query = dashboardQuery(user, spec);
  const { data } = useSuspenseQuery(query);
  const classesSpec = dashboards[user.role].find(p => p.id === "classes") ?? spec;
  const { data: classData } = useSuspenseQuery(dashboardQuery(user, classesSpec));
  const client = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<"new" | "edit" | "settings" | null>(settingsOpen ? "settings" : null);
  const [record, setRecord] = useState<EditableRecord | null>(null);
  const [values, setValues] = useState<RecordFields>({});
  const [settings, setSettings] = useState(data.settings);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<EditableRecord | null>(null);
  const editable = canEditRecords(user.role, spec.id);
  const fields = useMemo(() => editorFields(spec, user.role), [spec, user.role]);
  const columns = (spec.cols ?? "Title,Status").split(",");
  const recordTitle = (r: EditableRecord) => r.fields[columnKey(columns[0] ?? "Title")] || "record";
  const classNames = [...new Set(classData.records.map(r => r.fields["class"] ?? r.fields["title"] ?? "").filter(Boolean))];
  const shown = data.records.filter(r => Object.values(r.fields).join(" ").toLowerCase().includes(search.toLowerCase()));
  const { cols: _cols, rows: _rows, actions: _actions, ...analytics } = spec;
  const changeData = (next: DashboardData) => client.setQueryData(query.queryKey, next);
  const close = () => { setEditor(null); setErrors({}); if (settingsOpen) void navigate({ to: "/dashboard/$page", params: { page: spec.id }, search: {}, replace: true }); };
  const openRecord = (existing?: EditableRecord) => {
    setRecord(existing ?? null); setValues(existing ? { ...existing.fields } : { status: data.settings.defaultStatus, ...(user.role === "tutor" ? { teacher: user.name } : {}) });
    setErrors({}); setEditor(existing ? "edit" : "new");
  };
  const save = async () => {
    const validation = validateRecord(fields, values);
    if (Object.keys(validation).length) { setErrors(validation); return; }
    setBusy(true);
    try {
      const next = { id: record?.id ?? crypto.randomUUID(), fields: { ...values } };
      await persistRecord(user, spec.id, next, editor === "new");
      changeData({ ...data, records: editor === "new" ? [next, ...data.records] : data.records.map(r => r.id === next.id ? next : r) });
      if (data.settings.notifications) toast.success(user.mode === "demo" ? "Saved in this demo session" : "Changes saved"); close();
    } catch (error) { setErrors({ form: error instanceof Error ? error.message : "Could not save changes" }); } finally { setBusy(false); }
  };
  const savePreferences = async () => {
    setBusy(true);
    try { await persistSettings(user, spec.id, settings); changeData({ ...data, settings }); if (settings.notifications) toast.success(user.mode === "demo" ? "Preferences updated for this demo session" : "Preferences saved"); close(); }
    catch (error) { setErrors({ form: error instanceof Error ? error.message : "Could not save preferences" }); } finally { setBusy(false); }
  };
  const deleteSelected = async () => {
    if (!deleting) return;
    setBusy(true);
    try { await removeRecord(user, deleting.id); changeData({ ...data, records: data.records.filter(r => r.id !== deleting.id) }); setDeleting(null); if (data.settings.notifications) toast.success("Record deleted"); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not delete record"); } finally { setBusy(false); }
  };
  const exportRecords = () => {
    const quote = (s: string) => `"${(/^[=+@-]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
    const csv = [columns.map(quote).join(","), ...shown.map(r => columns.map(c => quote(r.fields[columnKey(c)] ?? "")).join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a"); link.href = url; link.download = `${spec.id}.csv`; link.click(); URL.revokeObjectURL(url);
  };
  return <div className="space-y-6">
    {user.mode === "demo" ? <DashPage spec={analytics} /> : <h1 className="flex items-center gap-3 text-3xl font-extrabold"><DIcon name={spec.icon} className="h-7 w-7 text-primary" />{spec.label}</h1>}
    <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground"><span className="h-2 w-2 rounded-full bg-primary" />{user.mode === "demo" ? "Demo session · changes reset on refresh" : "Saved to your account"}</div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => { setSettings(data.settings); setEditor("settings"); setErrors({}); }}><Settings2 />Settings</Button>
        <Button variant="outline" size="icon" title="Export CSV" aria-label="Export CSV" onClick={exportRecords}><Download /></Button>
        {editable && <Button disabled={!data.settings.enabled} onClick={() => openRecord()}><Plus />{spec.id === "homework" ? "Add homework" : spec.id === "assessments" ? "Add assessment" : ["classes", "onlineOps"].includes(spec.id) ? "Add class" : (spec.actions?.split(",")[0]?.match(/^(Add|Create|New|Set|Upload|Issue|Invite)/) ? spec.actions.split(",")[0] : "Add record")}</Button>}
      </div>
    </div>
    {data.settings.description && <p className="text-muted-foreground">{data.settings.description}</p>}
    {!data.settings.enabled && editable && <div className="border-l-4 border-accent bg-accent/10 p-3 text-sm">New records are paused.</div>}
    <section className="overflow-hidden rounded-lg border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><h2 className="font-bold">{data.records.length} records</h2><label className="relative"><Search className="absolute start-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label={`Search ${spec.label}`} placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} className="w-56 max-w-full ps-9" /></label></div>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/60 text-xs uppercase text-muted-foreground"><tr>{columns.map(c => <th key={c} className="whitespace-nowrap px-4 py-3 text-start">{c}</th>)}{editable && <th className="px-4 py-3 text-end">Actions</th>}</tr></thead><tbody>
        {shown.map(r => <tr key={r.id} className="border-t hover:bg-muted/30">{columns.map((c, i) => <td key={c} className={`max-w-72 px-4 py-3 ${i === 0 ? "font-semibold" : "text-muted-foreground"}`}><span className="block truncate">{r.fields[columnKey(c)] || "—"}</span></td>)}{editable && <td className="px-4 py-2"><div className="flex justify-end gap-1"><Button variant="ghost" size="icon" aria-label={`Edit ${recordTitle(r)}`} title="Edit record" onClick={() => openRecord(r)}><Pencil /></Button><Button variant="ghost" size="icon" className="text-destructive" aria-label={`Delete ${recordTitle(r)}`} title="Delete record" onClick={() => setDeleting(r)}><Trash2 /></Button></div></td>}</tr>)}
        {!shown.length && <tr><td colSpan={columns.length + (editable ? 1 : 0)} className="py-14 text-center text-muted-foreground">{search ? "No matching records" : "No records yet"}</td></tr>}
      </tbody></table></div>
    </section>
    <Sheet open={editor !== null} onOpenChange={open => { if (!open && !busy) close(); }}><SheetContent className="flex h-dvh w-full flex-col gap-0 p-0 sm:max-w-xl">
      <SheetHeader className="border-b px-6 py-6 text-start"><div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">{editor === "settings" ? <Settings2 className="h-5 w-5" /> : <ClipboardCheck className="h-5 w-5" />}</div><SheetTitle>{editor === "settings" ? `${spec.label} settings` : editor === "new" ? `Add ${spec.id === "homework" ? "homework" : spec.id === "assessments" ? "assessment" : ["classes", "onlineOps"].includes(spec.id) ? "class" : "record"}` : "Edit record"}</SheetTitle><SheetDescription>{user.mode === "demo" ? "Demo session" : user.name}</SheetDescription></SheetHeader>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={e => { e.preventDefault(); void (editor === "settings" ? savePreferences() : save()); }}>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {editor === "settings" ? <div className="space-y-6">
            {editable && <div className="flex items-center justify-between gap-4"><Label htmlFor="page-enabled">Allow new records</Label><Switch id="page-enabled" checked={settings.enabled} onCheckedChange={enabled => setSettings(s => ({ ...s, enabled }))} /></div>}
            <div className="flex items-center justify-between gap-4"><Label htmlFor="page-notifications">Show save confirmations</Label><Switch id="page-notifications" checked={settings.notifications} onCheckedChange={notifications => setSettings(s => ({ ...s, notifications }))} /></div>
            <div className="space-y-2"><Label htmlFor="default-status">Default record status</Label><select id="default-status" value={settings.defaultStatus} onChange={e => setSettings(s => ({ ...s, defaultStatus: e.target.value }))} className="h-10 w-full rounded-md border bg-background px-3 text-sm">{["Draft", "Active", "Open", "Scheduled", "Published"].map(s => <option key={s}>{s}</option>)}</select></div>
            <div className="space-y-2"><Label htmlFor="page-description">Section note</Label><Textarea id="page-description" value={settings.description} onChange={e => setSettings(s => ({ ...s, description: e.target.value }))} rows={4} /></div>
          </div> : <Tabs defaultValue="details"><TabsList className="mb-5 w-full"><TabsTrigger value="details" className="flex-1">Details</TabsTrigger><TabsTrigger value="preview" className="flex-1">Preview</TabsTrigger></TabsList><TabsContent value="details" className="space-y-4">
            {fields.map(field => {
              const id = `record-${field.key}`;
              const options = field.key === "class" && ["homework", "assessments"].includes(spec.id) ? classNames : field.options ?? [];
              const selected = values[field.key] ?? "";
              return <div key={field.key} className="space-y-2"><Label htmlFor={id}>{field.label}{field.required && <span className="text-destructive"> *</span>}</Label>
                {field.type === "textarea" ? <Textarea id={id} value={selected} onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))} rows={field.key === "questions" ? 6 : 4} /> : field.type === "select" ? <select id={id} value={selected} onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))} className="h-10 w-full rounded-md border bg-background px-3 text-sm"><option value="">Select {field.label.toLowerCase()}</option>{[...new Set([...options, ...(selected ? [selected] : [])])].map(o => <option key={o}>{o}</option>)}</select> : <Input id={id} type={field.type} value={selected} min={field.type === "number" ? 1 : undefined} onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))} />}
                {field.key === "class" && !classNames.length && ["homework", "assessments"].includes(spec.id) && <Button type="button" variant="link" className="h-auto px-0" onClick={() => { close(); void navigate({ to: "/dashboard/$page", params: { page: "classes" }, search: {} }); }}>Add a class first →</Button>}
                {errors[field.key] && <p className="text-sm text-destructive" role="alert">{errors[field.key]}</p>}
              </div>;
            })}
          </TabsContent><TabsContent value="preview"><dl className="space-y-4">{fields.filter(f => values[f.key]).map(f => <div key={f.key}><dt className="text-xs font-semibold uppercase text-muted-foreground">{f.label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm">{values[f.key]}</dd></div>)}</dl></TabsContent></Tabs>}
          {errors["form"] && <p role="alert" className="mt-4 text-sm text-destructive">{errors["form"]}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t bg-background px-6 py-4"><Button type="button" variant="outline" disabled={busy} onClick={close}><X />Cancel</Button><Button type="submit" disabled={busy}><Save />{busy ? "Saving…" : "Save changes"}</Button></div>
      </form>
    </SheetContent></Sheet>
    <AlertDialog open={deleting !== null} onOpenChange={open => { if (!open && !busy) setDeleting(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this record?</AlertDialogTitle><AlertDialogDescription>{deleting ? recordTitle(deleting) : "This record"} will be removed. This cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); void deleteSelected(); }}>{busy ? "Deleting…" : "Delete record"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}