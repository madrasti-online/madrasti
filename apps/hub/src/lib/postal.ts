const NAME_TO_CODE: Record<string, string> = {
  "united kingdom": "GB",
  "united states": "US",
  canada: "CA",
  ireland: "IE",
  australia: "AU",
  "new zealand": "NZ",
  germany: "DE",
  france: "FR",
  netherlands: "NL",
  belgium: "BE",
  sweden: "SE",
  norway: "NO",
  denmark: "DK",
  turkey: "TR",
  "saudi arabia": "SA",
  "united arab emirates": "AE",
  qatar: "QA",
  kuwait: "KW",
  bahrain: "BH",
  oman: "OM",
  egypt: "EG",
  jordan: "JO",
  morocco: "MA",
  pakistan: "PK",
  india: "IN",
  malaysia: "MY",
  indonesia: "ID",
};

export function normalizeCountryCode(raw: string | null | undefined): string {
  const value = String(raw || "").trim();
  if (!value) return "";
  if (value.length === 2) return value.toUpperCase();
  return NAME_TO_CODE[value.toLowerCase()] || value.toUpperCase();
}

export function postalField(country: string | null | undefined): { label: string; placeholder: string } {
  const code = normalizeCountryCode(country);
  if (code === "US" || code === "PR") return { label: "ZIP code", placeholder: "10001" };
  if (code === "GB") return { label: "Postcode", placeholder: "SW1A 1AA" };
  if (code === "IE") return { label: "Eircode", placeholder: "D02 X285" };
  if (code === "IN") return { label: "PIN code", placeholder: "110001" };
  if (code === "CA") return { label: "Postal code", placeholder: "K1A 0B1" };
  if (code === "AU" || code === "NZ") return { label: "Postcode", placeholder: code === "AU" ? "2000" : "6011" };
  return { label: "Postal code", placeholder: "Postal code" };
}
