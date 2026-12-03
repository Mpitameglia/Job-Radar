import type { JobOffer, JobSource } from "../types.js";

interface HimalayasJob {
  guid: string;
  title: string;
  companyName: string;
  applicationLink: string;
  locationRestrictions?: string[];
  timezoneRestrictions?: number[];
  categories?: string[];
  description?: string;
  excerpt?: string;
  pubDate?: number;
}

export class HimalayasSource implements JobSource {
  name = "Himalayas";

  async fetchJobs(): Promise<JobOffer[]> {
    const endpoints = [
      "https://himalayas.app/jobs/api/search?country=AR&limit=20",
      "https://himalayas.app/jobs/api/search?worldwide=true&limit=20",
    ];

    const byUrl = new Map<string, HimalayasJob>();

    for (const url of endpoints) {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          console.warn(`[Himalayas] HTTP ${res.status} en ${url}`);
          continue;
        }

        const data = (await res.json()) as { jobs?: HimalayasJob[] };
        for (const job of data.jobs ?? []) {
          if (job.applicationLink && !byUrl.has(job.applicationLink)) {
            byUrl.set(job.applicationLink, job);
          }
        }
      } catch (err) {
        console.warn(`[Himalayas] Error consultando ${url}:`, err);
      }
    }

    return Array.from(byUrl.values()).map((job) => {
      const locations =
        job.locationRestrictions && job.locationRestrictions.length > 0
          ? job.locationRestrictions.join(", ")
          : "Worldwide";

      const rawText = job.description || job.excerpt || "";

      return {
        id: `himalayas-${job.guid}`,
        title: job.title,
        company: job.companyName,
        location: locations,
        modality: "remote",
        url: job.applicationLink,
        description: stripHtml(rawText),
        tags: job.categories ?? [],
        source: this.name,
        publishedAt: job.pubDate
          ? new Date(job.pubDate * 1000).toISOString()
          : new Date().toISOString(),
      };
    });
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
