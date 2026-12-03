import type { JobOffer, JobSource, Modality } from "../types.js";
import { normalizeJobUrl, stripHtml } from "../utils/text.js";

const COMPUTRABAJO_ENDPOINTS = [
  "https://ar.computrabajo.com/trabajo-de-desarrollador?pubdate=7",
  "https://ar.computrabajo.com/trabajo-de-programador?pubdate=7",
  "https://ar.computrabajo.com/empleos-de-informatica-y-telecom?pubdate=7",
];

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function parseRelativeDateEs(rawText: string): string {
  const text = rawText.toLowerCase().trim();
  const now = Date.now();
  const HOUR = 3_600_000;
  const DAY = 86_400_000;

  if (text.includes("hoy") || text.includes("recién") || text.includes("ahora")) {
    return new Date(now).toISOString();
  }
  if (text.includes("ayer")) {
    return new Date(now - DAY).toISOString();
  }

  const minMatch = text.match(/hace\s+(\d+)\s+minuto/);
  if (minMatch?.[1]) {
    return new Date(now - parseInt(minMatch[1], 10) * 60_000).toISOString();
  }

  const hourMatch = text.match(/hace\s+(\d+)\s+hora/);
  if (hourMatch?.[1]) {
    return new Date(now - parseInt(hourMatch[1], 10) * HOUR).toISOString();
  }

  const dayMatch = text.match(/hace\s+(\d+)\s+d[ií]a/);
  if (dayMatch?.[1]) {
    return new Date(now - parseInt(dayMatch[1], 10) * DAY).toISOString();
  }

  if (text.includes("más de") || text.includes("semana") || text.includes("mes")) {
    return new Date(now - 30 * DAY).toISOString();
  }

  // Fallback conservador: si viene dentro de ?pubdate=7 sin texto reconocible
  return new Date(now).toISOString();
}

function inferModality(articleHtml: string, title: string): Modality {
  const text = stripHtml(articleHtml).toLowerCase() + " " + title.toLowerCase();
  if (
    text.includes("presencial y remoto") ||
    text.includes("híbrido") ||
    text.includes("hibrido") ||
    text.includes("hybrid")
  ) {
    return "hybrid";
  }
  if (
    text.includes("teletrabajo") ||
    text.includes("desde casa") ||
    text.includes("100% remoto") ||
    text.includes("remoto") ||
    text.includes("remote")
  ) {
    return "remote";
  }
  return "onsite";
}

function parseComputrabajoArticles(html: string): JobOffer[] {
  const blocks = html.split("<article").slice(1);
  const offers: JobOffer[] = [];

  for (const rawBlock of blocks) {
    const block = rawBlock.split("</article>")[0] ?? rawBlock;

    const idMatch = block.match(/data-id=['"]([^'"]+)['"]/i);
    const linkMatch = block.match(
      /<a[^>]*class="[^"]*js-o-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i,
    );
    if (!linkMatch?.[1] || !linkMatch?.[2]) continue;

    const rawHref = stripHtml(linkMatch[1]);
    const fullUrl = rawHref.startsWith("http")
      ? rawHref
      : `https://ar.computrabajo.com${rawHref}`;
    const cleanUrl = normalizeJobUrl(fullUrl);
    const title = stripHtml(linkMatch[2]);
    if (!cleanUrl || !title) continue;

    const companyLinkMatch = block.match(
      /<a[^>]*offer-grid-article-company-url[^>]*>([\s\S]*?)<\/a>/i,
    );
    const companyFallbackMatch = block.match(
      /<p[^>]*class="[^"]*dFlex[^"]*mt5[^"]*"[^>]*>([\s\S]*?)<\/p>/i,
    );
    let company = "Empresa confidencial";
    if (companyLinkMatch?.[1]) {
      company = stripHtml(companyLinkMatch[1]) || company;
    } else if (companyFallbackMatch?.[1]) {
      const cleaned = stripHtml(companyFallbackMatch[1])
        .replace(/^\d+[.,]\d+\s*/, "")
        .trim();
      if (cleaned) company = cleaned;
    }

    const locationMatch = block.match(
      /<p[^>]*class="fs16 fc_base mt5"[^>]*>([\s\S]*?)<\/p>/i,
    );
    const locationRaw = locationMatch?.[1] ? stripHtml(locationMatch[1]) : "Argentina";
    const location = locationRaw.includes("Argentina")
      ? locationRaw
      : `${locationRaw}, Argentina`;

    const dateMatch = block.match(
      /<p[^>]*class="fs13 fc_aux mt15"[^>]*>([\s\S]*?)<\/p>/i,
    );
    const dateText = dateMatch?.[1] ? stripHtml(dateMatch[1]) : "";
    const publishedAt = parseRelativeDateEs(dateText);
    const modality = inferModality(block, title);

    offers.push({
      id: `computrabajo-${idMatch?.[1] ?? cleanUrl}`,
      title,
      company,
      location,
      modality,
      url: cleanUrl,
      description: [
        `Puesto: ${title}`,
        `Empresa: ${company}`,
        `Ubicación: ${location}`,
        `Modalidad detectada: ${modality}`,
        dateText ? `Publicado: ${dateText}` : "",
        "Fuente: Computrabajo Argentina (últimos 7 días).",
      ]
        .filter(Boolean)
        .join(". "),
      tags: ["computrabajo", "argentina"],
      source: "Computrabajo",
      publishedAt,
    });
  }

  return offers;
}

/**
 * Conector para Computrabajo Argentina filtrado a publicaciones de los últimos 7 días (?pubdate=7).
 */
export class ComputrabajoSource implements JobSource {
  name = "Computrabajo";

  async fetchJobs(): Promise<JobOffer[]> {
    const byUrl = new Map<string, JobOffer>();

    for (let i = 0; i < COMPUTRABAJO_ENDPOINTS.length; i++) {
      const url = COMPUTRABAJO_ENDPOINTS[i];
      if (!url) continue;
      try {
        const res = await fetch(url, {
          headers: {
            "User-Agent": USER_AGENT,
            "Accept-Language": "es-AR,es;q=0.9,en;q=0.8",
          },
        });

        if (!res.ok) {
          console.warn(`[Computrabajo] HTTP ${res.status} en ${url}`);
        } else {
          const html = await res.text();
          for (const offer of parseComputrabajoArticles(html)) {
            if (!byUrl.has(offer.url)) {
              byUrl.set(offer.url, offer);
            }
          }
        }
      } catch (err) {
        console.warn(`[Computrabajo] Error consultando ${url}:`, err);
      }

      if (i < COMPUTRABAJO_ENDPOINTS.length - 1) {
        await sleep(400);
      }
    }

    return Array.from(byUrl.values());
  }
}
