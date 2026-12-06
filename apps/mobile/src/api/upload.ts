import * as FileSystem from "expo-file-system/legacy";
import { Image, Platform } from "react-native";

export type UploadFileParts = { uri: string; name: string; type: string };

/** API shrinks images server-side; keep a generous client cap only as a safety net. */
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_OTHER_BYTES = 25 * 1024 * 1024;

function withFileScheme(uri: string): string {
  if (!uri) return uri;
  if (uri.startsWith("file://") || uri.startsWith("content://") || uri.startsWith("ph://")) return uri;
  return Platform.OS === "android" ? `file://${uri}` : uri;
}

/** Expo crop / picker URIs often die before OkHttp reads them — rewrite to a stable cache file. */
async function materializeStableFile(uri: string, dest: string): Promise<string> {
  const copied = await ensureReadableCopy(uri, dest);
  // Base64 round-trip forces a real on-disk file FormData can open after ExpoCropImageActivity closes.
  try {
    const b64 = await FileSystem.readAsStringAsync(copied, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (!b64 || b64.length < 8) {
      throw new Error("empty");
    }
    const stable = `${FileSystem.cacheDirectory || ""}upload-stable-${Date.now()}${dest.includes(".") ? dest.slice(dest.lastIndexOf(".")) : ".jpg"}`;
    await FileSystem.writeAsStringAsync(stable, b64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return withFileScheme(stable);
  } catch {
    return withFileScheme(copied);
  }
}

function assertImageDecodable(uri: string): Promise<void> {
  return new Promise((resolve, reject) => {
    Image.getSize(
      uri,
      () => resolve(),
      () => reject(new Error("This photo can't be read after crop. Try another image.")),
    );
  });
}

function guessMime(ext: string, mimeType: string): string {
  const fromArg = (mimeType || "").trim().toLowerCase();
  if (fromArg && fromArg !== "application/octet-stream") return fromArg;
  const e = ext.toLowerCase();
  if (e === ".png") return "image/png";
  if (e === ".webp") return "image/webp";
  if (e === ".gif") return "image/gif";
  if (e === ".pdf") return "application/pdf";
  if (e === ".doc") return "application/msword";
  if (e === ".docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (e === ".odt") return "application/vnd.oasis.opendocument.text";
  if (e === ".rtf") return "application/rtf";
  if (e === ".txt") return "text/plain";
  if (e === ".xls") return "application/vnd.ms-excel";
  if (e === ".xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (e === ".m4a" || e === ".mp4" || e === ".aac") return "audio/mp4";
  if (e === ".jpg" || e === ".jpeg") return "image/jpeg";
  return fromArg || "application/octet-stream";
}

function isImageMime(mime: string): boolean {
  return mime.startsWith("image/");
}

/** RN FormData + Android choke on HEIC/AVIF and mismatched extensions. Prefer JPEG labels. */
function normalizeImageParts(name: string, mime: string): { name: string; type: string } {
  const lower = mime.toLowerCase();
  const awkward =
    /heic|heif|avif|tiff|bmp|svg|octet-stream/i.test(lower) ||
    !lower.startsWith("image/");
  if (awkward) {
    const base = name.replace(/\.[^.]+$/, "") || `upload-${Date.now()}`;
    return { name: `${base}.jpg`, type: "image/jpeg" };
  }
  if (lower === "image/jpg") return { name, type: "image/jpeg" };
  // Keep png/gif/webp/jpeg as-is when extension matches
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")).toLowerCase() : "";
  if (lower === "image/jpeg" && ext !== ".jpg" && ext !== ".jpeg") {
    const base = name.replace(/\.[^.]+$/, "") || `upload-${Date.now()}`;
    return { name: `${base}.jpg`, type: "image/jpeg" };
  }
  if (lower === "image/png" && ext !== ".png") {
    const base = name.replace(/\.[^.]+$/, "") || `upload-${Date.now()}`;
    return { name: `${base}.png`, type: "image/png" };
  }
  return { name, type: mime };
}

async function ensureReadableCopy(uri: string, dest: string): Promise<string> {
  try {
    await FileSystem.copyAsync({ from: uri, to: dest });
    return dest;
  } catch {
    if (uri.startsWith("content://") || uri.startsWith("ph://")) {
      try {
        await FileSystem.downloadAsync(uri, dest);
        return dest;
      } catch {
        throw new Error("This file can't be read. Try another photo or document.");
      }
    }
    // Already a file path — verify it exists
    const info = await FileSystem.getInfoAsync(uri).catch(() => null);
    if (info && "exists" in info && info.exists) return uri;
    throw new Error("This file can't be read. Try another photo or document.");
  }
}

/**
 * Crop / picker URIs (content://, ph://, file://) often break multipart upload.
 * Copy into cache as a real file path the native FormData bridge can read.
 * Throws a clear message for unreadable / empty / oversized images — never
 * silently hand a broken URI to fetch (that surfaces as "Cannot reach API").
 */
export async function prepareUploadFile(
  uri: string,
  name: string,
  mimeType: string,
): Promise<UploadFileParts> {
  if (!uri || !String(uri).trim()) {
    throw new Error("No file selected.");
  }

  let safeName = name.replace(/[^\w.\-]+/g, "_") || `upload-${Date.now()}.jpg`;
  let ext = safeName.includes(".") ? safeName.slice(safeName.lastIndexOf(".")) : ".jpg";
  let type = guessMime(ext, mimeType);

  if (isImageMime(type) || /\.(jpe?g|png|gif|webp|heic|heif|avif)$/i.test(safeName) || !mimeType) {
    const norm = normalizeImageParts(safeName, type || "image/jpeg");
    safeName = norm.name;
    type = norm.type;
    ext = safeName.includes(".") ? safeName.slice(safeName.lastIndexOf(".")) : ".jpg";
  }

  const base = FileSystem.cacheDirectory || "";
  const dest = `${base}upload-${Date.now()}${ext}`;
  let outUri =
    isImageMime(type) || /\.(jpe?g|png|gif|webp)$/i.test(ext)
      ? await materializeStableFile(uri, dest)
      : withFileScheme(await ensureReadableCopy(uri, dest));

  const info = await FileSystem.getInfoAsync(outUri).catch(() => null);
  const size =
    info && "exists" in info && info.exists && typeof (info as { size?: number }).size === "number"
      ? (info as { size: number }).size
      : null;

  if (size === 0) {
    throw new Error("This file is empty or corrupted. Pick another one.");
  }
  const max = isImageMime(type) ? MAX_IMAGE_BYTES : MAX_OTHER_BYTES;
  if (size != null && size > max) {
    const mb = Math.round(max / (1024 * 1024));
    throw new Error(`File is too large (max ${mb}MB).`);
  }

  if (isImageMime(type)) {
    await assertImageDecodable(outUri);
  }

  return { uri: outUri, name: safeName, type };
}

/** React Native FormData expects { uri, name, type }, not a web Blob. */
export function appendUploadFile(form: FormData, field: string, file: UploadFileParts) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  form.append(field, { uri: file.uri, name: file.name, type: file.type } as any);
}

export type NativeUploadResult = {
  status: number;
  body: string;
};

/**
 * Android RN fetch + FormData often dies after ExpoCrop with "Network request failed"
 * even when the API is fine. Native multipart upload bypasses that bridge.
 */
export async function uploadMultipartNative(
  url: string,
  file: UploadFileParts,
  headers: Record<string, string>,
  fieldName = "file",
): Promise<NativeUploadResult> {
  const result = await FileSystem.uploadAsync(url, file.uri, {
    httpMethod: "POST",
    uploadType: FileSystem.FileSystemUploadType.MULTIPART,
    fieldName,
    mimeType: file.type,
    headers,
  });
  return { status: result.status, body: result.body ?? "" };
}
