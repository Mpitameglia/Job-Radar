export type Modality = "remote" | "hybrid" | "onsite" | "unknown";

export interface JobOffer {
  id: string;
  title: string;
  company: string;
  location: string;
  modality: Modality;
  url: string;
  description: string;
  tags: string[];
  source: string;
  publishedAt: string;
  preScore?: number;
}

export interface EvaluatedJob extends JobOffer {
  aiScore: number;
  aiSummary: string;
  aiMatchReason: string;
}

export interface JobSource {
  name: string;
  fetchJobs(): Promise<JobOffer[]>;
}

export interface DedupState {
  urls: Set<string>;
  offerKeys: Set<string>;
}

export interface JobSink {
  name: string;
  ensureHeaders(): Promise<void>;
  getExistingDedupState(): Promise<DedupState>;
  appendJobs(jobs: EvaluatedJob[]): Promise<void>;
}
