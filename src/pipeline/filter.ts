import type { JobOffer } from "../types.js";
import { SEARCH_CONFIG } from "../config.js";
import { buildOfferDedupKey, normalizeJobUrl } from "../utils/text.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const BLOCKED_REGION_PATTERNS = [
  "us only",
  "usa only",
  "united states only",
  "u.s. only",
  "eu only",
  "europe only",
  "european union only",
  "uk only",
  "united kingdom only",
  "canada only",
  "australia only",
];

const LATAM_OR_GLOBAL_KEYWORDS = [
  "latam",
  "latin america",
  "south america",
  "argentina",
  "buenos aires",
  "capital federal",
  "caba",
  "gba",
  "córdoba",
  "cordoba",
  "rosario",
  "santa fe",
  "mendoza",
  "tucumán",
  "tucuman",
  "la plata",
  "mar del plata",
  "neuquén",
  "neuquen",
  "misiones",
  "salta",
  "brazil",
  "brasil",
  "chile",
  "colombia",
  "mexico",
  "méxico",
  "peru",
  "perú",
  "uruguay",
  "worldwide",
  "anywhere",
  "global",
  "americas",
];

function isPublishedWithinDays(publishedAt: string, maxAgeDays: number): boolean {
  if (maxAgeDays <= 0) return true;
  const publishedMs = Date.parse(publishedAt);
  if (Number.isNaN(publishedMs)) return false;

  const ageMs = Date.now() - publishedMs;
  // Tolera hasta 24h por diferencias de huso horario
  return ageMs >= -DAY_MS && ageMs <= maxAgeDays * DAY_MS;
}

function isLatamOrGlobalCompatible(job: JobOffer): boolean {
  const locText = `${job.location} ${job.tags.join(" ")}`.toLowerCase();
  const fullText =
    `${job.title} ${job.location} ${job.tags.join(" ")} ${job.description}`.toLowerCase();

  // Descartar si indica explícitamente restricción a otra región (incluso en la descripción)
  if (BLOCKED_REGION_PATTERNS.some((pattern) => fullText.includes(pattern))) {
    return false;
  }

  // Aceptar código ISO "AR" en locationRestrictions (ej. Himalayas ?country=AR)
  const locationTokens = job.location
    .split(/[,/|]/)
    .map((token) => token.trim().toLowerCase());
  if (locationTokens.includes("ar")) {
    return true;
  }

  // Aceptar si menciona LATAM, países/ciudades de la región o worldwide/anywhere/global
  if (LATAM_OR_GLOBAL_KEYWORDS.some((kw) => locText.includes(kw))) {
    return true;
  }

  // En vacantes remotas donde location viene genérico ("remote" o vacío), permitir
  if (
    job.modality === "remote" &&
    (job.location.trim() === "" || job.location.toLowerCase() === "remote")
  ) {
    return true;
  }

  return false;
}

const GENERIC_ROLE_WORDS = new Set([
  "software",
  "developer",
  "engineer",
  "desarrollador",
  "programador",
  "web",
]);

const HIGH_PRIORITY_LATAM_TERMS = [
  "argentina",
  "buenos aires",
  "capital federal",
  "caba",
  "gba",
  "latam",
  "latin america",
  "south america",
];

/**
 * Calcula un puntaje determinista (0 tokens) para priorizar las vacantes más afines
 * antes de gastar llamadas a Gemini.
 */
function scoreJobDeterministically(
  job: JobOffer,
  cvKeywords: string[],
): number {
  let score = 0;
  const titleLower = job.title.toLowerCase();
  const tagsLower = job.tags.join(" ").toLowerCase();
  const descLower = job.description.toLowerCase();
  const locLower = job.location.toLowerCase();

  const priorityKeywords = Array.from(
    new Set([
      ...cvKeywords.map((k) => k.toLowerCase()),
      ...SEARCH_CONFIG.roleKeywords.map((k) => k.toLowerCase()),
    ]),
  );

  let titleMatches = 0;
  let tagMatches = 0;
  let descMatches = 0;

  for (const kw of priorityKeywords) {
    const isGeneric = GENERIC_ROLE_WORDS.has(kw);
    if (titleLower.includes(kw)) {
      titleMatches += isGeneric ? 2 : 4;
    } else if (tagsLower.includes(kw)) {
      tagMatches += isGeneric ? 1 : 2;
    } else if (descLower.includes(kw)) {
      descMatches += isGeneric ? 0 : 1;
    }
  }

  score += Math.min(titleMatches, 14);
  score += Math.min(tagMatches, 6);
  score += Math.min(descMatches, 4);

  // Bonus por cercanía geográfica / modalidad remota
  if (HIGH_PRIORITY_LATAM_TERMS.some((term) => locLower.includes(term))) {
    score += 3;
  } else if (locLower.includes("worldwide") || locLower.includes("anywhere")) {
    score += 1;
  }

  if (job.modality === "remote") {
    score += 2;
  } else if (job.modality === "hybrid") {
    score += 1;
  }

  // Bonus por frescura de la publicación
  const publishedMs = Date.parse(job.publishedAt);
  if (!Number.isNaN(publishedMs)) {
    const ageDays = (Date.now() - publishedMs) / DAY_MS;
    if (ageDays <= 1) score += 3;
    else if (ageDays <= 3) score += 2;
    else if (ageDays <= 7) score += 1;
  }

  // Pequeño bonus si la oferta trae descripción rica
  if (job.description.length > 250) {
    score += 1;
  }

  return score;
}

export function filterJobsDeterministically(
  jobs: JobOffer[],
  existingUrls: Set<string>,
  existingOfferKeys: Set<string> = new Set(),
  cvKeywords: string[] = [],
): JobOffer[] {
  const seenUrls = new Set<string>(existingUrls);
  const seenOfferKeys = new Set<string>(existingOfferKeys);
  const prioritized: JobOffer[] = [];

  for (const job of jobs) {
    const cleanUrl = normalizeJobUrl(job.url);
    const offerKey = buildOfferDedupKey(job.title, job.company);

    // 1. Deduplicación contra Google Sheets y dentro de la misma corrida (por URL y por Título+Empresa)
    if (!cleanUrl || seenUrls.has(cleanUrl)) {
      continue;
    }
    if (offerKey && seenOfferKeys.has(offerKey)) {
      continue;
    }

    // 2. Antigüedad máxima (últimos N días)
    if (!isPublishedWithinDays(job.publishedAt, SEARCH_CONFIG.maxAgeDays)) {
      continue;
    }

    // 3. Filtro por modalidad
    if (!SEARCH_CONFIG.allowedModalities.includes(job.modality)) {
      continue;
    }

    // 4. Filtro de compatibilidad LATAM / Worldwide
    if (SEARCH_CONFIG.latamFriendlyOnly && !isLatamOrGlobalCompatible(job)) {
      continue;
    }

    const searchableText = [
      job.title,
      job.company,
      job.location,
      job.tags.join(" "),
      job.description,
    ]
      .join(" ")
      .toLowerCase();

    // 5. Palabras excluyentes (descarte inmediato sin IA)
    if (SEARCH_CONFIG.excludeKeywords.length > 0) {
      const hasExcluded = SEARCH_CONFIG.excludeKeywords.some((kw) =>
        searchableText.includes(kw.toLowerCase()),
      );
      if (hasExcluded) continue;
    }

    // 6. Ubicación específica (si se definieron keywords adicionales)
    if (SEARCH_CONFIG.locationKeywords.length > 0) {
      const locationText =
        `${job.location} ${job.tags.join(" ")}`.toLowerCase();
      const matchesLocation = SEARCH_CONFIG.locationKeywords.some((kw) =>
        locationText.includes(kw.toLowerCase()),
      );
      if (!matchesLocation) continue;
    }

    // 7. Roles / Stack (si se definieron keywords)
    if (SEARCH_CONFIG.roleKeywords.length > 0) {
      const titleAndTags = `${job.title} ${job.tags.join(" ")}`.toLowerCase();
      const matchesRole = SEARCH_CONFIG.roleKeywords.some((kw) =>
        titleAndTags.includes(kw.toLowerCase()),
      );
      if (!matchesRole) continue;
    }

    // 8. Pre-scoring determinista y umbral mínimo para no gastar tokens en ofertas flojas
    const preScore = scoreJobDeterministically(job, cvKeywords);
    if (preScore < SEARCH_CONFIG.minPreScoreForAI) {
      continue;
    }

    seenUrls.add(cleanUrl);
    if (offerKey) seenOfferKeys.add(offerKey);
    prioritized.push({ ...job, preScore });
  }

  // Ordenar por mayor preScore determinista y, a igualdad, por publicación más reciente
  return prioritized.sort((a, b) => {
    const scoreDiff = (b.preScore ?? 0) - (a.preScore ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  });
}
