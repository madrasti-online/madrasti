export type LessonPage = { text: string; images: string[] };
export type LessonDocument = { name: string; pages: LessonPage[]; original: string; mime: string };
const readDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
export async function readLesson(file: File): Promise<LessonDocument> {
  if (file.size > 8 * 1024 * 1024) throw new Error("Please choose a file smaller than 8 MB.");
  const ext = file.name.split(".").at(-1)?.toLowerCase();
  if (
    !["pptx", "ppt", "docx", "doc", "pdf", "txt", "png", "jpg", "jpeg", "webp"].includes(ext || "")
  )
    throw new Error("Choose a PowerPoint, Word, PDF, text or image file.");
  const original = await readDataUrl(file);
  const pages: LessonPage[] = [];
  if (file.type.startsWith("image/")) pages.push({ text: "", images: [original] });
  else if (ext === "pdf") {
    const pdf = await import("pdfjs-dist");
    const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
    pdf.GlobalWorkerOptions.workerSrc = worker.default;
    const document = await pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
      .promise;
    if (document.numPages > 60) throw new Error("Please upload up to 60 pages at a time.");
    for (let i = 1; i <= document.numPages; i++) {
      const page = await document.getPage(i);
      const viewport = page.getViewport({ scale: 1.3 });
      const canvas = window.document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("PDF preview is not supported.");
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      pages.push({ text: "", images: [canvas.toDataURL("image/jpeg", 0.75)] });
    }
    await document.cleanup();
  } else if (ext === "docx") {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    const paragraphs = result.value.split("\n\n");
    for (let i = 0; i < paragraphs.length; i += 8)
      pages.push({ text: paragraphs.slice(i, i + 8).join("\n\n"), images: [] });
  } else if (ext === "pptx") {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const paths = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
      .sort((a, b) => Number(a.match(/slide(\d+)/)?.[1]) - Number(b.match(/slide(\d+)/)?.[1]));
    for (const path of paths) {
      const slide = zip.file(path);
      if (!slide) continue;
      const xml = new DOMParser().parseFromString(await slide.async("string"), "text/xml");
      const text = Array.from(xml.getElementsByTagName("a:p"))
        .map((p) =>
          Array.from(p.getElementsByTagName("a:t"))
            .map((n) => n.textContent)
            .join(""),
        )
        .filter(Boolean)
        .join("\n\n");
      const images: string[] = [];
      const relPath = path.replace("slides/", "slides/_rels/") + ".rels";
      const relFile = zip.file(relPath);
      if (relFile) {
        const rels = new DOMParser().parseFromString(await relFile.async("string"), "text/xml");
        for (const rel of Array.from(rels.getElementsByTagName("Relationship"))) {
          const target = rel.getAttribute("Target");
          if (!target?.startsWith("../media/")) continue;
          const asset = zip.file("ppt/" + target.slice(3));
          if (!asset || !/\.(png|jpe?g|webp)$/i.test(target)) continue;
          images.push(
            "data:image/" +
              (/\.png$/i.test(target) ? "png" : /\.webp$/i.test(target) ? "webp" : "jpeg") +
              ";base64," +
              (await asset.async("base64")),
          );
        }
      }
      pages.push({ text, images });
    }
  } else if (ext === "txt") pages.push({ text: await file.text(), images: [] });
  // Legacy Office files remain available as downloads; browser-safe previews require modern Office or PDF.
  if (!pages.length)
    pages.push({
      text: "Preview unavailable for this file. Download the original document.",
      images: [],
    });
  const doc = { name: file.name, pages, original, mime: file.type };
  if (JSON.stringify(doc).length > 20 * 1024 * 1024)
    throw new Error("This preview is too large. Split the document into smaller files.");
  return doc;
}
