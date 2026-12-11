import { useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, Languages, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogOverlay } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useLang } from "@/lib/i18n";
import type { TranslationEdition } from "./quran-translation-api";
import { groupTranslations, searchText } from "./translation-languages";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editions: TranslationEdition[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  loading: boolean;
  error: string | null;
  retry: () => void;
};

export function QuranTranslationPicker(props: Props) {
  const { lang } = useLang();
  const ar = lang === "ar";
  const [search, setSearch] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const groups = useMemo(() => groupTranslations(props.editions, lang), [props.editions, lang]);
  const matches = useMemo(() => {
    if (!props.open) return [];
    const needle = searchText(search);
    if (!needle) return groups;
    return groups
      .map((group) => ({
        ...group,
        editions: group.search.includes(needle)
          ? group.editions
          : group.editions.filter((e) => searchText(`${e.name} ${e.id}`).includes(needle)),
      }))
      .filter((group) => group.editions.length > 0);
  }, [groups, props.open, search]);
  const selectedGroup = useMemo(
    () => groups.find((g) => g.editions.some((e) => e.id === props.selectedId)),
    [groups, props.selectedId],
  );
  const title = ar ? "ترجمة المعاني" : "Translation";
  const manageOpen = (open: boolean) => {
    if (!open) setSearch("");
    props.onOpenChange(open);
  };
  const select = (id: string | null) => {
    props.onSelect(id);
    manageOpen(false);
  };

  return (
    <Dialog.Root open={props.open} onOpenChange={manageOpen}>
      <Dialog.Trigger asChild>
        <Button type="button" size="sm" variant="outline">
          <Languages aria-hidden="true" />
          {title}
          {selectedGroup && (
            <>
              : <bdi>{selectedGroup.label}</bdi>
            </>
          )}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <DialogOverlay />
        <Dialog.Content
          dir={ar ? "rtl" : "ltr"}
          lang={lang}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            searchInput.current?.focus();
          }}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-xl border bg-background p-4 text-foreground shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" size="icon" aria-label={ar ? "إغلاق" : "Close"}>
                <X aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            {ar ? "اختر لغة الترجمة وإصدارها." : "Choose a translation language and edition."}
          </Dialog.Description>
          <Input
            ref={searchInput}
            type="search"
            dir="auto"
            aria-label={ar ? "بحث عن لغة أو إصدار" : "Search languages or editions"}
            placeholder={ar ? "بحث عن لغة أو إصدار" : "Search languages or editions"}
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
          <Button
            type="button"
            variant="outline"
            aria-pressed={!props.selectedId}
            onClick={() => select(null)}
          >
            {!props.selectedId && <Check aria-hidden="true" />}
            {ar ? "بدون ترجمة" : "No translation"}
          </Button>
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            {props.loading && (
              <p role="status">{ar ? "جارٍ تحميل اللغات…" : "Loading languages…"}</p>
            )}
            {props.error && (
              <div role="alert">
                {props.error}{" "}
                <Button type="button" size="sm" variant="outline" onClick={props.retry}>
                  {ar ? "إعادة المحاولة" : "Retry"}
                </Button>
              </div>
            )}
            {!props.loading && !props.error && !matches.length && (
              <p role="status">{ar ? "لم يتم العثور على ترجمات." : "No translations found."}</p>
            )}
            {matches.map((group) => (
              <fieldset key={group.tag ?? group.label} className="mb-3 min-w-0">
                <legend className="w-full">
                  <button
                    type="button"
                    className="w-full rounded-md px-2 py-1.5 text-start font-semibold hover:bg-accent focus-visible:outline-2"
                    onClick={() =>
                      select(
                        (
                          group.editions.find((e) => e.id === props.selectedId) ??
                          group.editions.find((e) => !/transliterat/i.test(e.name)) ??
                          group.editions[0]!
                        ).id,
                      )
                    }
                  >
                    <bdi>{group.label}</bdi>
                    {group.native && (
                      <>
                        {" "}
                        · <bdi lang={group.tag}>{group.native}</bdi>
                      </>
                    )}
                  </button>
                </legend>
                {group.editions.map((edition) => (
                  <button
                    key={edition.id}
                    type="button"
                    aria-pressed={props.selectedId === edition.id}
                    className="flex w-full items-center gap-2 rounded-md px-4 py-1.5 text-start text-sm text-muted-foreground hover:bg-accent focus-visible:outline-2"
                    onClick={() => select(edition.id)}
                  >
                    {props.selectedId === edition.id && (
                      <Check className="size-4" aria-hidden="true" />
                    )}
                    <bdi>{edition.name}</bdi>
                  </button>
                ))}
              </fieldset>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
