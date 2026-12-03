import type { JobOffer, JobSource, Modality } from "../types.js";

interface ArbeitnowJob {
  slug: string;
  company_name: string;
  title: string;
  description: string;
  remote: boolean;
  url: string;
  tags: string[];
  location: string;
  created_at: number;
}

export class ArbeitnowSource implements JobSource {
  name = "Arbeitnow";

  async fetchJobs(): Promise<JobOffer[]> {
    const res = await fetch("https://www.arbeitnow.com/api/job-board-api");
    if (!res.ok) {
      throw new Error(`Arbeitnow HTTP ${res.status}`);
    }

    const data = (await res.json()) as { data?: ArbeitnowJob[] };
    const jobs = data.data ?? [];

    return jobs.slice(0, 50).map((job) => {
      const modality: Modality = job.remote ? "remote" : "onsite";
      return {
        id: `arbeitnow-${job.slug}`,
        title: job.title,
        company: job.company_name,
        location: job.location || "No especificada",
        modality,
        url: job.url,
        description: job.description
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
        tags: job.tags ?? [],
        source: this.name,
        publishedAt: new Date(job.created_at * 1000).toISOString(),
      };
    });
  }
}
