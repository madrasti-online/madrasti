import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { fetchSchools, fetchTutors } from "@/lib/api";
import { tx, useLang } from "@/lib/i18n";

export function ParentFindSchool() {
  const { lang } = useLang();
  const [q, setQ] = useState("");
  const [code, setCode] = useState("");
  const [rows, setRows] = useState<Array<{ id: number; name: string; slug: string; city?: string | null; join_code?: string | null }>>([]);
  const [error, setError] = useState("");

  const search = () => {
    setError("");
    void fetchSchools({ ...(q.trim() ? { q: q.trim() } : {}), lang: lang === "ar" ? "ar" : "en", limit: 30 })
      .then(setRows)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not search schools"));
  };

  useEffect(() => {
    search();
    // Load the first school list once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4 p-6" dir={lang === "ar" ? "rtl" : "ltr"}>
      <h1 className="text-xl font-bold">{tx("Find a school", "ابحث عن مدرسة")}</h1>
      <p className="text-sm text-muted-foreground">{tx("Search schools, then join with the school code.", "ابحث عن المدارس ثم انضم برمز المدرسة.")}</p>
      <div className="flex gap-2">
        <input className="flex-1 rounded-md border bg-background px-3 py-2 text-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("School name", "اسم المدرسة")} />
        <Button type="button" onClick={search}>{tx("Search", "بحث")}</Button>
      </div>
      <div className="flex gap-2">
        <input className="flex-1 rounded-md border bg-background px-3 py-2 text-sm" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={tx("School code", "رمز المدرسة")} />
        <Button asChild disabled={!code.trim()}>
          <Link to="/join/$code" params={{ code: code.trim() || "code" }}>{tx("Join with code", "الانضمام بالرمز")}</Link>
        </Button>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.slug || row.id} className="rounded-lg border p-3">
            <div className="font-medium">{row.name}</div>
            <div className="text-sm text-muted-foreground">{row.city}</div>
            <Button asChild variant="outline" className="mt-2">
              {row.join_code ? (
                <Link to="/join/$code" params={{ code: row.join_code }}>{tx("Join this school", "الانضمام إلى هذه المدرسة")}</Link>
              ) : (
                <Link to="/schools/$slug" params={{ slug: row.slug }}>{tx("Open school", "فتح المدرسة")}</Link>
              )}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ParentFindTutor() {
  const { lang } = useLang();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Array<{ id: number; display_name: string; slug: string; subjects?: string | null; city?: string | null }>>([]);
  const [error, setError] = useState("");

  const search = () => {
    setError("");
    void fetchTutors({ ...(q.trim() ? { q: q.trim() } : {}), lang: lang === "ar" ? "ar" : "en", limit: 30 })
      .then(setRows)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not search tutors"));
  };

  useEffect(() => {
    search();
    // Load the first tutor list once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4 p-6" dir={lang === "ar" ? "rtl" : "ltr"}>
      <h1 className="text-xl font-bold">{tx("Find a tutor", "ابحث عن معلم")}</h1>
      <div className="flex gap-2">
        <input className="flex-1 rounded-md border bg-background px-3 py-2 text-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("Tutor name", "اسم المعلم")} />
        <Button type="button" onClick={search}>{tx("Search", "بحث")}</Button>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.slug || row.id} className="rounded-lg border p-3">
            <div className="font-medium">{row.display_name}</div>
            <div className="text-sm text-muted-foreground">{[row.subjects, row.city].filter(Boolean).join(" · ")}</div>
            <Button asChild className="mt-2">
              <Link to="/tutors/$slug" params={{ slug: row.slug }}>{tx("View and book", "عرض وحجز")}</Link>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
