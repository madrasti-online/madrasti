import type { ReactNode } from "react";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tx, useLang } from "@/lib/i18n";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type GuideDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
};

/** Side drawer for how-to content. Prefer this over long notes on the page. */
export function GuideDrawer({ open, onOpenChange, title, description, children }: GuideDrawerProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader className="pb-4 text-start">
          <SheetTitle>{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : null}
        </SheetHeader>
        <div className="space-y-4 text-sm text-muted-foreground">{children}</div>
      </SheetContent>
    </Sheet>
  );
}

/** Outline control labeled Guide — place in the page header actions. */
export function GuideButton({ onClick }: { onClick: () => void }) {
  useLang();
  return (
    <Button type="button" variant="outline" onClick={onClick}>
      <BookOpen className="h-4 w-4" /> {tx("Guide", "الدليل")}
    </Button>
  );
}
