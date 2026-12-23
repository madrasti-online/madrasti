import { getAccessToken } from "@/lib/api-auth";

const API_BASE =
  (import.meta.env["VITE_API_URL"] as string | undefined) ?? "http://127.0.0.1:8000/api/v1";

async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }
  return res.json() as Promise<T>;
}

export type ApiSchool = {
  id: number;
  name: string;
  name_ar?: string | null;
  slug: string;
  city?: string | null;
  country_code?: string | null;
  address?: string | null;
  postcode?: string | null;
  description?: string | null;
  description_ar?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  logo_url?: string | null;
  cover_image_url?: string | null;
  gallery?: string[];
  is_verified: boolean;
  is_trusted?: boolean;
  ico_number?: string | null;
  is_claimed?: boolean;
  is_featured?: boolean;
  is_listed?: boolean;
  approval_status?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  place_id?: string | null;
  join_code?: string | null;
  classes?: {
    id: number;
    name: string;
    year_label?: string | null;
    description?: string | null;
  }[];
  announcements?: {
    id: number;
    title: string;
    body: string;
    author_name?: string | null;
    created_at?: string | null;
  }[];
  teaching?: {
    subject_code: string;
    label: string;
    label_ar?: string | null;
    days: string[];
  }[];
  languages?: string[];
  display_lang?: "en" | "ar" | string | null;
};

export type ApiTutor = {
  id: number;
  display_name: string;
  display_name_ar?: string | null;
  slug: string;
  city?: string | null;
  country_code?: string | null;
  subjects?: string | null;
  languages?: string[];
  display_lang?: "en" | "ar" | string | null;
  bio?: string | null;
  is_verified: boolean;
  is_featured?: boolean;
  rate_from_gbp?: number | null;
  photo_url?: string | null;
};

export type ApiProduct = {
  id: number;
  slug: string;
  name: string;
  vendor: string;
  category?: string | null;
  description?: string | null;
  price_gbp: number;
  price_label: string;
  stock: number;
  image_url?: string | null;
  status: string;
};

export type ApiCourse = {
  id: number;
  name: string;
  year_label?: string | null;
  teacher_name?: string | null;
  student_count: number;
  capacity?: number | null;
  school: {
    id: number;
    name: string;
    slug: string;
    city?: string | null;
    country_code?: string | null;
    is_featured?: boolean;
    display_lang?: string | null;
  };
};

export type PublicSeo = {
  site_name: string;
  default_meta_title?: string | null;
  default_meta_description?: string | null;
  ga4_measurement_id?: string | null;
  meta_pixel_id?: string | null;
  tiktok_pixel_id?: string | null;
  gsc_verification?: string | null;
  bing_verification?: string | null;
};

export function fetchSchools(params?: {
  q?: string;
  country?: string;
  city?: string;
  subject?: string;
  language?: string;
  lang?: string;
  limit?: number;
  offset?: number;
}) {
  const sp = new URLSearchParams();
  if (params?.q) sp.set("q", params.q);
  if (params?.country) sp.set("country", params.country);
  if (params?.city) sp.set("city", params.city);
  if (params?.subject) sp.set("subject", params.subject);
  if (params?.language) sp.set("language", params.language);
  if (params?.lang) sp.set("lang", params.lang);
  sp.set("limit", String(params?.limit ?? 48));
  if (params?.offset) sp.set("offset", String(params.offset));
  return apiGet<ApiSchool[]>(`/modules/directory/schools?${sp.toString()}`);
}

export function fetchTutors(params?: {
  q?: string;
  country?: string;
  city?: string;
  subject?: string;
  language?: string;
  lang?: string;
  limit?: number;
  offset?: number;
}) {
  const sp = new URLSearchParams();
  if (params?.q) sp.set("q", params.q);
  if (params?.country) sp.set("country", params.country);
  if (params?.city) sp.set("city", params.city);
  if (params?.subject) sp.set("subject", params.subject);
  if (params?.language) sp.set("language", params.language);
  if (params?.lang) sp.set("lang", params.lang);
  sp.set("limit", String(params?.limit ?? 48));
  if (params?.offset) sp.set("offset", String(params.offset));
  return apiGet<ApiTutor[]>(`/modules/directory/tutors?${sp.toString()}`);
}

export function fetchPublicSeo() {
  return apiGet<PublicSeo>("/modules/seo/public");
}

export function fetchSchool(slug: string, lang?: string) {
  const sp = lang ? `?lang=${encodeURIComponent(lang)}` : "";
  return apiGet<ApiSchool>(`/modules/directory/schools/${encodeURIComponent(slug)}${sp}`);
}

export function fetchProducts(params?: { q?: string; category?: string; limit?: number }) {
  const sp = new URLSearchParams();
  if (params?.q) sp.set("q", params.q);
  if (params?.category) sp.set("category", params.category);
  sp.set("limit", String(params?.limit ?? 48));
  return apiGet<ApiProduct[]>(`/modules/marketplace/products?${sp.toString()}`);
}

export function fetchCourses(params?: { q?: string; subject?: string; language?: string; lang?: string; limit?: number }) {
  const sp = new URLSearchParams();
  if (params?.q) sp.set("q", params.q);
  if (params?.subject) sp.set("subject", params.subject);
  if (params?.language) sp.set("language", params.language);
  if (params?.lang) sp.set("lang", params.lang);
  sp.set("limit", String(params?.limit ?? 48));
  return apiGet<ApiCourse[]>(`/modules/directory/courses?${sp.toString()}`);
}

export async function checkoutProduct(payload: {
  product_id: number;
  quantity?: number;
  buyer_email: string;
  buyer_name: string;
  provider?: "stripe" | "paypal" | "simulate" | "bank_wire";
}) {
  const res = await fetch(`${API_BASE}/modules/marketplace/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Checkout failed (${res.status})`);
  return data as {
    id: number;
    status: string;
    total_gbp: number;
    message: string;
    pay_url?: string;
    payment_provider?: string;
  };
}

export type ClaimPayload = {
  listing_type: "school" | "tutor";
  listing_id: number;
  requester_email: string;
  requester_name: string;
  message?: string;
};

export type ClaimResult = {
  id: number;
  status: string;
  message: string;
};

export async function submitClaim(payload: ClaimPayload): Promise<ClaimResult> {
  const res = await fetch(`${API_BASE}/modules/directory/claim`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let detail = `Claim failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (data.detail) detail = data.detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return res.json() as Promise<ClaimResult>;
}

export type EnrolPreferredContact = "whatsapp" | "email" | "call";

export type SchoolEnrolPayload = {
  requester_name: string;
  requester_email: string;
  requester_mobile: string;
  preferred_contact: EnrolPreferredContact;
  note?: string;
};

export type SchoolEnrolResult = {
  id: number;
  status: string;
  message: string;
};

export async function submitSchoolEnrol(
  slug: string,
  payload: SchoolEnrolPayload,
): Promise<SchoolEnrolResult> {
  const res = await fetch(`${API_BASE}/modules/directory/schools/${encodeURIComponent(slug)}/enrol`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let detail = `Enrol failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (typeof data.detail === "string") detail = data.detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return res.json() as Promise<SchoolEnrolResult>;
}

export type TutorApplyPayload = {
  email: string;
  full_name: string;
  subjects?: string;
  city?: string;
  country_code?: string;
  bio?: string;
  phone?: string;
  password?: string;
  form_data?: Record<string, unknown>;
  documents?: { url: string; name: string; kind: string; description?: string }[];
};

export type TeachingOptionLabels = {
  language: string[];
  age_group: string[];
  level: string[];
  subject: string[];
  teaching_type: string[];
};

export type TeachingCatalogOption = {
  id: number;
  category: string;
  label: string;
  label_ar?: string | null;
  code: string;
  is_active: boolean;
  sort_order: number;
};

export type TeachingCatalog = {
  options: {
    language: TeachingCatalogOption[];
    age_group: TeachingCatalogOption[];
    level: TeachingCatalogOption[];
    subject: TeachingCatalogOption[];
    teaching_type: TeachingCatalogOption[];
  };
};

export async function fetchTeachingCatalog(lang: "en" | "ar" = "en"): Promise<TeachingCatalog> {
  const res = await fetch(`${API_BASE}/modules/directory/teaching-options?lang=${lang}`);
  if (!res.ok) throw new Error(`Teaching catalog failed (${res.status})`);
  const data = (await res.json()) as TeachingCatalog;
  return {
    options: {
      language: data.options?.language || [],
      age_group: data.options?.age_group || [],
      level: data.options?.level || [],
      subject: data.options?.subject || [],
      teaching_type: data.options?.teaching_type || [],
    },
  };
}

export async function fetchTeachingOptionLabels(lang: "en" | "ar" = "en"): Promise<TeachingOptionLabels> {
  const res = await fetch(`${API_BASE}/modules/directory/teaching-options?lang=${lang}`);
  if (!res.ok) throw new Error(`Teaching options failed (${res.status})`);
  const data = (await res.json()) as { labels?: TeachingOptionLabels };
  return (
    data.labels || {
      language: [],
      age_group: [],
      level: [],
      subject: [],
      teaching_type: [],
    }
  );
}

export async function uploadTutorApplicationFile(
  file: File,
  opts: { kind?: "photo" | "doc"; doc_kind?: string; doc_name?: string; description?: string } = {},
): Promise<{ url: string; name: string; kind: string; description?: string }> {
  const fd = new FormData();
  fd.append("file", file);
  const qs = new URLSearchParams({
    kind: opts.kind || "doc",
    doc_kind: opts.doc_kind || "other",
  });
  if (opts.doc_name) qs.set("doc_name", opts.doc_name);
  if (opts.description) qs.set("description", opts.description);
  const res = await fetch(`${API_BASE}/modules/directory/tutor-application-uploads?${qs}`, {
    method: "POST",
    body: fd,
  });
  if (!res.ok) {
    let detail = `Upload failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (data.detail) detail = typeof data.detail === "string" ? data.detail : detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return res.json() as Promise<{ url: string; name: string; kind: string; description?: string }>;
}

export async function uploadSchoolRegistrationFile(
  file: File,
  kind: "logo" | "cover" | "reg" | "charity" | "other" | "gallery" = "other",
): Promise<{ url: string; name: string; kind: string }> {
  const fd = new FormData();
  fd.append("file", file);
  const headers: Record<string, string> = {};
  const t = getAccessToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  const res = await fetch(`${API_BASE}/modules/ops/school/media?kind=${encodeURIComponent(kind)}`, {
    method: "POST",
    headers,
    body: fd,
  });
  if (!res.ok) {
    let detail = `Upload failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (data.detail) detail = typeof data.detail === "string" ? data.detail : detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  const data = (await res.json()) as { url?: string; name?: string; kind?: string; logo_url?: string; cover_image_url?: string };
  const url = data.url || data.logo_url || data.cover_image_url || "";
  if (!url) throw new Error("Upload succeeded but no URL returned");
  return { url, name: data.name || file.name, kind: data.kind || kind };
}

export async function submitTutorApplication(payload: TutorApplyPayload): Promise<ClaimResult> {
  const res = await fetch(`${API_BASE}/modules/directory/tutor-applications`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let detail = `Application failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (data.detail) detail = typeof data.detail === "string" ? data.detail : detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return res.json() as Promise<ClaimResult>;
}

/**
 * Resolve upload/media URLs for <img src>.
 * Absolute URLs (e.g. https://api.madrasti.online/uploads/...) are kept as-is —
 * rewriting them onto the hub host breaks production (hub /uploads is 404).
 * Relative /uploads paths are joined to the API origin from VITE_API_URL.
 */
export function mediaUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("//")) return trimmed;
  try {
    let apiRoot = API_BASE.replace(/\/api\/v1\/?$/, "/");
    // Production hub must never resolve /uploads against madrasti.online (404)
    if (typeof window !== "undefined") {
      const host = window.location.hostname;
      if (host === "madrasti.online" || host.endsWith(".madrasti.online")) {
        apiRoot = "https://api.madrasti.online/";
      }
    } else if (!/^https?:\/\//i.test(apiRoot) || apiRoot.includes("127.0.0.1") || apiRoot.includes("localhost")) {
      // SSR/build-time fallback when VITE_API_URL is missing/local
      if (trimmed.startsWith("/uploads/") || trimmed.startsWith("uploads/")) {
        apiRoot = "https://api.madrasti.online/";
      }
    }
    if (trimmed.startsWith("/uploads/") || trimmed.startsWith("uploads/")) {
      const path = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
      return new URL(path, apiRoot).toString();
    }
    if (trimmed.startsWith("/")) return new URL(trimmed, apiRoot).toString();
  } catch {
    /* keep original */
  }
  return trimmed;
}

export { API_BASE };
