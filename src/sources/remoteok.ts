import type { JobOffer, JobSource } from "../types.js";

interface RemoteOkJob {
  id?: string;
  slug?: string;
  position?: string;
  company?: string;
  location?: string;
  tags?: string[];
  description?: string;
  url?: string;
  apply_url?: string;
  date?: string;
}

export class RemoteOkSource implements JobSource {
  name = "RemoteOK";

  async fetchJobs(): Promise<JobOffer[]> {
    const res = await fetch("https://remoteok.com/api", {
      headers: {
        "User-Agent": "latam-job-radar/1.0",
      },
    });

    if (!res.ok) {
      throw new Error(`RemoteOK HTTP ${res.status}`);
    }

    const raw = (await res.json()) as RemoteOkJob[];
    // El primer ítem del array en RemoteOK suele ser aviso legal/metadata sin `position`
    const jobs = raw
      .filter((item) => Boolean(item.position && (item.apply_url || item.url)))
      .slice(0, 40);

    return jobs.map((job, idx) => ({
      id: `remoteok-${job.id || job.slug || idx}`,
      title: job.position!,
      company: job.company || "No especificada",
      location: job.location || "Worldwide",
      modality: "remote",
      url: job.apply_url || job.url!,
      description: stripHtml(job.description || ""),
      tags: job.tags ?? [],
      source: this.name,
      publishedAt: job.date || new Date().toISOString(),
    }));
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
