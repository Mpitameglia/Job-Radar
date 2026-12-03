import "dotenv/config";
import type { EvaluatedJob, JobOffer, JobSink, JobSource } from "./types.js";
import { SEARCH_CONFIG, type OutputMode } from "./config.js";
import { LinkedInSource } from "./sources/linkedin.js";
import { ComputrabajoSource } from "./sources/computrabajo.js";
import { HimalayasSource } from "./sources/himalayas.js";
import { RemoteOkSource } from "./sources/remoteok.js";
import { RemotiveSource } from "./sources/remotive.js";
import { ArbeitnowSource } from "./sources/arbeitnow.js";
import { filterJobsDeterministically } from "./pipeline/filter.js";
import { evaluateJobWithAI } from "./pipeline/enrich.js";
import { GoogleSheetsSink } from "./sinks/googleSheets.js";
import { LocalCsvSink } from "./sinks/localCsv.js";
import { normalizeJobUrl } from "./utils/text.js";
import { loadCandidateProfile } from "./utils/cv.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function resolveOutputMode(): OutputMode {
  const envMode = process.env.OUTPUT_MODE?.trim().toLowerCase();
  if (envMode === "local" || envMode === "sheets" || envMode === "both") {
    return envMode;
  }
  return SEARCH_CONFIG.outputMode;
}

function createSinks(mode: OutputMode): JobSink[] {
  const sinks: JobSink[] = [];
  if (mode === "local" || mode === "both") {
    sinks.push(new LocalCsvSink());
  }
  if (mode === "sheets" || mode === "both") {
    sinks.push(new GoogleSheetsSink());
  }
  return sinks;
}

async function main() {
  const cv = loadCandidateProfile();
  console.log(
    `0. Perfil cargado desde ${cv.sourceLabel} (${cv.text.length} chars, ${cv.detectedKeywords.length} skills detectadas).`,
  );

  const outputMode = resolveOutputMode();
  const sinks = createSinks(outputMode);
  console.log(
    `1. Inicializando destino de guardado (${sinks.map((s) => s.name).join(" + ")})...`,
  );

  const existingUrls = new Set<string>();
  const existingOfferKeys = new Set<string>();
  for (const sink of sinks) {
    await sink.ensureHeaders();
    const state = await sink.getExistingDedupState();
    for (const u of state.urls) existingUrls.add(u);
    for (const k of state.offerKeys) existingOfferKeys.add(k);
  }
  console.log(
    `   -> ${existingUrls.size} ofertas ya registradas para evitar duplicados.`,
  );

  console.log("2. Descargando ofertas de fuentes (sin IA)...");
  const sources: JobSource[] = [
    new LinkedInSource(),
    new ComputrabajoSource(),
    new HimalayasSource(),
    new RemoteOkSource(),
    new RemotiveSource(),
    new ArbeitnowSource(),
  ];

  const allJobs: JobOffer[] = [];
  const seenInRun = new Set<string>();

  for (const source of sources) {
    try {
      const jobs = await source.fetchJobs();
      let uniqueFromSource = 0;
      for (const job of jobs) {
        const normalizedUrl = normalizeJobUrl(job.url);
        if (normalizedUrl && !seenInRun.has(normalizedUrl)) {
          seenInRun.add(normalizedUrl);
          allJobs.push({ ...job, url: normalizedUrl });
          uniqueFromSource++;
        }
      }
      console.log(
        `   -> ${source.name}: ${jobs.length} obtenidas (${uniqueFromSource} únicas).`,
      );
    } catch (err) {
      console.error(`   -> Error en ${source.name}:`, err);
    }
  }

  console.log(
    `3. Filtrando (últimos ${SEARCH_CONFIG.maxAgeDays} días) y priorizando por score determinista (sin IA)...`,
  );
  const filteredJobs = filterJobsDeterministically(
    allJobs,
    existingUrls,
    existingOfferKeys,
    cv.detectedKeywords,
  );
  console.log(
    `   -> ${filteredJobs.length} ofertas superaron el pre-filtro (preScore >= ${SEARCH_CONFIG.minPreScoreForAI}).`,
  );

  const maxToEvaluate = Math.min(
    filteredJobs.length,
    SEARCH_CONFIG.maxJobsToEvaluateWithAI,
  );
  console.log(
    `4. Evaluando hasta ${maxToEvaluate} ofertas priorizadas con Gemini (objetivo: guardar ${SEARCH_CONFIG.targetJobsToSave})...`,
  );

  const evaluatedJobs: EvaluatedJob[] = [];
  let aiCallsMade = 0;

  for (let i = 0; i < maxToEvaluate; i++) {
    if (evaluatedJobs.length >= SEARCH_CONFIG.targetJobsToSave) {
      break;
    }

    const job = filteredJobs[i];
    if (!job) continue;

    try {
      aiCallsMade++;
      const evaluated = await evaluateJobWithAI(job, cv.text);
      console.log(
        `   -> [pre:${job.preScore ?? 0} | IA:${evaluated.aiScore}/10] ${job.title} @ ${job.company} (${job.source})`,
      );
      if (evaluated.aiScore >= SEARCH_CONFIG.minScoreToSave) {
        evaluatedJobs.push(evaluated);
      }
    } catch (err) {
      console.error(`   -> Error evaluando "${job.title}":`, err);
    }

    if (
      i < maxToEvaluate - 1 &&
      evaluatedJobs.length < SEARCH_CONFIG.targetJobsToSave
    ) {
      await sleep(800);
    }
  }

  // Ordenar las ofertas aprobadas por puntaje de IA descendente antes de guardarlas
  evaluatedJobs.sort((a, b) => b.aiScore - a.aiScore);

  console.log(
    `5. Guardando ${evaluatedJobs.length} ofertas en ${sinks.map((s) => s.name).join(" + ")} (llamadas a Gemini usadas: ${aiCallsMade})...`,
  );
  for (const sink of sinks) {
    await sink.appendJobs(evaluatedJobs);
  }
  console.log("¡Corrida finalizada!");
}

main().catch((err) => {
  console.error("Error fatal en la ejecución:", err);
  process.exit(1);
});
