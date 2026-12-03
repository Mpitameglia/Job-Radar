import type { JobOffer, JobSource, Modality } from "../types.js";
import { normalizeJobUrl, stripHtml } from "../utils/text.js";

const LINKEDIN_SEARCH_QUERIES = [
  {
    keywords: "Frontend React TypeScript",
    location: "Argentina",
  },
  {
    keywords: "Full Stack Developer React Node",
    location: "Argentina",
  },
  {
    keywords: "Frontend OR Full Stack Developer",
    location: "Latin America",
    remoteOnly: true,
  },
];

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function inferModality(title: string, location: string): Modality {
  const text = `${title} ${location}`.toLowerCase();
  if (text.includes("híbrido") || text.includes("hibrido") || text.includes("hybrid")) {
    return "hybrid";
  }
  if (text.includes("remote") || text.includes("remoto") || text.includes("remota")) {
    return "remote";
  }
  if (text.includes("presencial") || text.includes("on-site") || text.includes("onsite")) {
    return "onsite";
  }
  return "unknown";
}

function parseLinkedInCards(html: string): JobOffer[] {
  const cards = html.split("<li>").slice(1);
  const offers: JobOffer[] = [];

  for (const card of cards) {
    const urlMatch = card.match(
      /<a[^>]*class="[^"]*base-card__full-link[^"]*"[^>]*href="([^"]+)"/i,
    );
    const titleMatch = card.match(
      /<h3[^>]*class="[^"]*base-search-card__title[^"]*"[^>]*>([\s\S]*?)<\/h3>/i,
    );
    const companyMatch = card.match(
      /<h4[^>]*class="[^"]*base-search-card__subtitle[^"]*"[^>]*>([\s\S]*?)<\/h4>/i,
    );
    const locationMatch = card.match(
      /<span[^>]*class="[^"]*job-search-card__location[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
    );
    const timeMatch = card.match(
      /<time[^>]*datetime="([^"]+)"[^>]*>([\s\S]*?)<\/time>/i,
    );
    const urnMatch = card.match(/urn:li:jobPosting:(\d+)/i);

    if (!urlMatch?.[1] || !titleMatch?.[1]) continue;

    const cleanUrl = normalizeJobUrl(stripHtml(urlMatch[1]));
    const title = stripHtml(titleMatch[1]);
    if (!cleanUrl || !title) continue;

    const company = companyMatch?.[1] ? stripHtml(companyMatch[1]) : "No especificada";
    const location = locationMatch?.[1] ? stripHtml(locationMatch[1]) : "Argentina";
    const publishedDate = timeMatch?.[1]
      ? new Date(timeMatch[1]).toISOString()
      : new Date().toISOString();
    const relativeTime = timeMatch?.[2] ? stripHtml(timeMatch[2]) : "";
    const modality = inferModality(title, location);
    const jobId = urnMatch?.[1] ?? cleanUrl;

    offers.push({
      id: `linkedin-${jobId}`,
      title,
      company,
      location,
      modality,
      url: cleanUrl,
      description: [
        `Puesto: ${title}`,
        `Empresa: ${company}`,
        `Ubicación: ${location}`,
        `Publicado: ${relativeTime || publishedDate.slice(0, 10)}`,
        "Fuente: LinkedIn Jobs (búsqueda pública últimos 7 días).",
      ].join(". "),
      tags: ["linkedin"],
      source: "LinkedIn",
      publishedAt: publishedDate,
    });
  }

  return offers;
}

/**
 * Conector público de búsqueda de LinkedIn Jobs (últimos 7 días: f_TPR=r604800).
 */
export class LinkedInSource implements JobSource {
  name = "LinkedIn";

  async fetchJobs(): Promise<JobOffer[]> {
    const byUrl = new Map<string, JobOffer>();

    for (let i = 0; i < LINKEDIN_SEARCH_QUERIES.length; i++) {
      const query = LINKEDIN_SEARCH_QUERIES[i];
      if (!query) continue;
      const params = new URLSearchParams({
        keywords: query.keywords,
        location: query.location,
        f_TPR: "r604800", // últimos 7 días (604800 segundos)
        start: "0",
      });
      if (query.remoteOnly) {
        params.set("f_WT", "2");
      }

      const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?${params.toString()}`;

      try {
        const res = await fetch(url, {
          headers: {
            "User-Agent": USER_AGENT,
            "Accept-Language": "es-AR,es;q=0.9,en;q=0.8",
          },
        });

        if (!res.ok) {
          console.warn(`[LinkedIn] HTTP ${res.status} para "${query.keywords}"`);
        } else {
          const html = await res.text();
          for (const offer of parseLinkedInCards(html)) {
            if (!byUrl.has(offer.url)) {
              byUrl.set(offer.url, offer);
            }
          }
        }
      } catch (err) {
        console.warn(`[LinkedIn] Error consultando "${query.keywords}":`, err);
      }

      if (i < LINKEDIN_SEARCH_QUERIES.length - 1) {
        await sleep(500);
      }
    }

    return Array.from(byUrl.values());
  }
}
