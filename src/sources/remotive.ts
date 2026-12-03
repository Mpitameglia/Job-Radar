import type { JobOffer, JobSource } from "../types.js";

interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  category: string;
  tags: string[];
  publication_date: string;
  candidate_required_location: string;
  description: string;
}

export class RemotiveSource implements JobSource {
  name = "Remotive";

  async fetchJobs(): Promise<JobOffer[]> {
    const res = await fetch("https://remotive.com/api/remote-jobs?limit=50");
    if (!res.ok) {
      throw new Error(`Remotive HTTP ${res.status}`);
    }

    const data = (await res.json()) as { jobs?: RemotiveJob[] };
    const jobs = data.jobs ?? [];

    return jobs.map((job) => ({
      id: `remotive-${job.id}`,
      title: job.title,
      company: job.company_name,
      location: job.candidate_required_location || "Worldwide",
      modality: "remote",
      url: job.url,
      description: stripHtml(job.description),
      tags: job.tags ?? [],
      source: this.name,
      publishedAt: job.publication_date,
    }));
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
