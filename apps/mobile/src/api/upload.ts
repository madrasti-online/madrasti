import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";

export type UploadFileParts = { uri: string; name: string; type: string };

/**
 * Crop / picker URIs (content://, ph://, file://) often break multipart upload.
 * Copy into cache as a real file path the native FormData bridge can read.
 */
export async function prepareUploadFile(
  uri: string,
  name: string,
  mimeType: string,
): Promise<UploadFileParts> {
  const safeName = name.replace(/[^\w.\-]+/g, "_") || `upload-${Date.now()}.jpg`;
  const ext = safeName.includes(".") ? safeName.slice(safeName.lastIndexOf(".")) : ".jpg";
  const type = (mimeType || "").trim() || (ext === ".png" ? "image/png" : ext === ".pdf" ? "application/pdf" : "image/jpeg");
  const base = FileSystem.cacheDirectory || "";
  // cacheDirectory already includes a trailing slash / file:// prefix on native
  const dest = `${base}upload-${Date.now()}${ext}`;
  let outUri = uri;
  try {
    await FileSystem.copyAsync({ from: uri, to: dest });
    outUri = dest;
  } catch {
    outUri = uri;
  }
  if (Platform.OS === "android" && outUri && !outUri.startsWith("file://") && !outUri.startsWith("content://")) {
    outUri = `file://${outUri}`;
  }
  return { uri: outUri, name: safeName, type };
}

/** React Native FormData expects { uri, name, type }, not a web Blob. */
export function appendUploadFile(form: FormData, field: string, file: UploadFileParts) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  form.append(field, { uri: file.uri, name: file.name, type: file.type } as any);
}
