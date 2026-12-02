import { ChevronLeft, ChevronRight, Download, X, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LessonDocument } from "./documents";
import type { Lang } from "./templates";
export function LessonViewer({
  document,
  page,
  isAdmin,
  onPage,
  onClose,
  lang,
  children,
  canNavigate,
  canClose,
}: {
  document: LessonDocument;
  page: number;
  isAdmin: boolean;
  onPage: (n: number) => void;
  onClose: () => void;
  lang: Lang;
  children?: React.ReactNode;
  canNavigate?: boolean;
  canClose?: boolean;
}) {
  const current = document.pages[page];
  return (
    <div className="lesson-viewer" aria-label="Shared document">
      <div className="lesson-bar">
        <FileText size={16} />
        <strong>{document.name}</strong>
        <a
          href={document.original}
          download={document.name}
          title="Download document"
          aria-label="Download document"
        >
          <Download size={18} />
        </a>
        {(isAdmin || canClose) && (
          <Button
            variant="ghost"
            size="icon"
            title="Close document"
            aria-label="Close workspace"
            onClick={onClose}
          >
            <X />
          </Button>
        )}
      </div>
      {children ?? (
        <div className="lesson-page" dir="auto">
          {current?.text && <div className="lesson-text">{current.text}</div>}
          {current?.images.map((image, i) => (
            <img key={i} src={image} alt={`${document.name} — page ${page + 1}`} />
          ))}
        </div>
      )}
      <div className="lesson-pagination">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Previous slide"
          disabled={!(canNavigate ?? isAdmin) || page === 0}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft />
        </Button>
        <span>
          {lang === "en" ? "Page" : "صفحة"} {page + 1} / {document.pages.length}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Next slide"
          disabled={!(canNavigate ?? isAdmin) || page + 1 >= document.pages.length}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
