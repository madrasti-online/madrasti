import { useEffect, useMemo, useState } from "react";
import { Globe, Save, X } from "lucide-react";
import { toast } from "sonner";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { adminApi } from "@/lib/admin-api";

const KEY = "free_quran_countries";

const CODES =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW".split(
    " ",
  );

type SettingRow = { key: string; value: string | null };

function parse(raw: string | null | undefined): string[] {
  const seen = new Set<string>();
  for (const part of (raw || "").toUpperCase().split(/[\s,;]+/)) {
    if (part.length === 2 && /^[A-Z]{2}$/.test(part)) seen.add(part);
  }
  return [...seen].sort();
}

/** Platform admin: choose the countries where students get Quran free. Arabic stays paid. */
export function AdminFreeQuran() {
  const nameOf = useMemo(() => {
    let dn: Intl.DisplayNames | null = null;
    try {
      dn = new Intl.DisplayNames(["en"], { type: "region" });
    } catch {
      dn = null;
    }
    return (code: string) => (dn ? dn.of(code) || code : code);
  }, []);

  const [selected, setSelected] = useState<string[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [ready, setReady] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const data = await adminApi<{ settings: SettingRow[] }>("/admin/settings");
        const list = parse(data.settings.find((r) => r.key === KEY)?.value);
        setSelected(list);
        setSaved(list);
        const g = await adminApi<{ ready: boolean }>("/admin/settings/geoip");
        setReady(g.ready);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not load the free Quran countries");
      }
    })();
  }, []);

  const dirty = selected.join(",") !== saved.join(",");
  const needle = q.trim().toLowerCase();
  const shown = CODES.filter((c) => !needle || c.toLowerCase() === needle || nameOf(c).toLowerCase().includes(needle));

  const toggle = (code: string) =>
    setSelected((cur) => (cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code].sort()));

  const save = async () => {
    setBusy(true);
    try {
      const data = await adminApi<{ settings: SettingRow[] }>("/admin/settings", {
        method: "PUT",
        body: { settings: { [KEY]: selected.join(", ") } },
      });
      const list = parse(data.settings.find((r) => r.key === KEY)?.value);
      setSelected(list);
      setSaved(list);
      toast.success("Saved. Students from these countries now get Quran free.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold">
          <Globe className="h-6 w-6" /> Free Quran by country
        </h1>
        <div className="flex items-center gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button disabled={busy || !dirty} onClick={() => void save()}>
            <Save className="h-4 w-4" /> {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title="Free Quran by country"
        description="Who gets the Quran without a subscription."
      >
        <p>
          Students whose country is on this list get the Quran for free, with no subscription. Arabic stays paid.
        </p>
        <p>
          The country is detected from the student&apos;s internet address when they open the app; a typed country is
          ignored. Detection needs the country database file on the server (apps/api/data/geoip/country.mmdb).
        </p>
      </GuideDrawer>

      {ready === false ? (
        <p className="text-sm text-amber-700">Country detection is not installed on the server.</p>
      ) : null}

      <div className="rounded-2xl border bg-card p-4">
        <div className="mb-2 text-sm font-semibold">Free for ({selected.length})</div>
        {selected.length === 0 ? (
          <p className="text-sm text-muted-foreground">No countries chosen. Quran needs a subscription everywhere.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {selected.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => toggle(c)}
                className="inline-flex items-center gap-1 rounded-full border bg-primary/10 px-3 py-1 text-xs font-medium"
              >
                {nameOf(c)} ({c}) <X className="h-3 w-3" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border bg-card p-4">
        <input
          className="mb-3 w-full rounded-md border bg-background px-3 py-2 text-sm"
          placeholder="Search a country or code"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="grid max-h-[26rem] grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2 md:grid-cols-3">
          {shown.map((c) => (
            <label key={c} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted">
              <Switch checked={selected.includes(c)} onCheckedChange={() => toggle(c)} />
              <span className="truncate">{nameOf(c)}</span>
              <span className="ms-auto text-xs text-muted-foreground">{c}</span>
            </label>
          ))}
          {shown.length === 0 ? <p className="p-2 text-sm text-muted-foreground">No match.</p> : null}
        </div>
      </div>
    </div>
  );
}
