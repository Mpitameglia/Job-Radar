const TRACKING_QUERY_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "refid",
  "trackingid",
  "position",
  "pagenum",
  "trk",
  "trkinfo",
  "currentjobid",
  "originalSubdomain",
]);

/**
 * Decodifica entidades HTML comunes (nombradas y numéricas) y limpia espacios.
 */
export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(parseInt(dec, 10)),
    )
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

/**
 * Remueve etiquetas HTML y normaliza espacios en blanco.
 */
export function stripHtml(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normaliza una URL quitando fragmentos (#...) y parámetros de tracking
 * para deduplicar ofertas entre corridas y fuentes.
 */
export function normalizeJobUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    parsed.hash = "";
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (
        TRACKING_QUERY_PARAMS.has(key) ||
        TRACKING_QUERY_PARAMS.has(key.toLowerCase()) ||
        key.toLowerCase().startsWith("utm_")
      ) {
        parsed.searchParams.delete(key);
      }
    }
    const normalized = parsed.toString();
    return normalized.endsWith("/") && parsed.pathname !== "/"
      ? normalized.slice(0, -1)
      : normalized;
  } catch {
    return trimmed.split("#")[0] ?? trimmed;
  }
}

/**
 * Genera una clave estable (título + empresa) para evitar ofertas repetidas
 * publicadas en distintos portales con URLs diferentes.
 */
export function buildOfferDedupKey(title: string, company: string): string {
  const clean = (value: string) =>
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();

  const cleanTitle = clean(title);
  const cleanCompany = clean(company);
  if (!cleanTitle) return "";
  return `${cleanTitle}::${cleanCompany}`;
}
