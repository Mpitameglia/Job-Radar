import type { EvaluatedJob } from "../types.js";
import { normalizeJobUrl } from "../utils/text.js";

export const OFFER_HEADERS = [
  "Fecha",
  "Score",
  "Título",
  "Empresa",
  "Modalidad",
  "Ubicación",
  "Fuente",
  "Link",
  "Resumen IA",
  "Motivo Fit",
] as const;

export function evaluatedJobToRow(
  job: EvaluatedJob,
  dateStr = new Date().toISOString().split("T")[0] ?? "",
): (string | number)[] {
  return [
    dateStr,
    job.aiScore,
    job.title,
    job.company,
    job.modality,
    job.location,
    job.source,
    normalizeJobUrl(job.url),
    job.aiSummary,
    job.aiMatchReason,
  ];
}
