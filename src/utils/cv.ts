import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { CANDIDATE_PROFILE, SEARCH_CONFIG } from "../config.js";

const DEFAULT_CV_FILES = ["cv.md", "cv.txt", "CV.md", "CV.txt"];
const PDF_CANDIDATES = ["cv.pdf", "CV.pdf"];

const KNOWN_TECH_KEYWORDS = [
  "react",
  "next.js",
  "nextjs",
  "typescript",
  "javascript",
  "svelte",
  "angular",
  "vue",
  "html",
  "css",
  "sass",
  "tailwind",
  "bootstrap",
  "node.js",
  "nodejs",
  "nestjs",
  "express",
  ".net",
  "c#",
  "python",
  "java",
  "sql",
  "postgres",
  "postgresql",
  "mongodb",
  "graphql",
  "docker",
  "aws",
  "azure",
  "wordpress",
  "rest api",
  "ssr",
  "ssg",
  "qa",
  "selenium",
  "playwright",
  "cypress",
  "jest",
  "vitest",
  "a11y",
  "accessibility",
  "scrum",
  "agile",
  "frontend",
  "front-end",
  "fullstack",
  "full-stack",
  "backend",
  "tech lead",
];

export interface LoadedCandidateProfile {
  text: string;
  sourceLabel: string;
  detectedKeywords: string[];
}

/**
 * Extrae keywords técnicas presentes en el CV para alimentar la priorización determinista
 * sin gastar tokens de IA.
 */
export function extractCvKeywords(profileText: string): string[] {
  const lower = profileText.toLowerCase();
  const found = new Set<string>();

  for (const kw of KNOWN_TECH_KEYWORDS) {
    if (lower.includes(kw)) {
      found.add(kw);
    }
  }

  return Array.from(found);
}

function compactCvText(rawText: string, maxChars: number): string {
  const normalized = rawText
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, maxChars).trim()}\n[CV truncado para ahorrar tokens]`;
}

/**
 * Carga el perfil del candidato desde un archivo local (CV_PATH, cv.md o cv.txt).
 * Si no existe ninguno, usa CANDIDATE_PROFILE de config.ts.
 */
export function loadCandidateProfile(
  cwd = process.cwd(),
): LoadedCandidateProfile {
  const envPath = process.env.CV_PATH?.trim();
  const candidates = envPath ? [envPath, ...DEFAULT_CV_FILES] : DEFAULT_CV_FILES;

  for (const relOrAbs of candidates) {
    const resolved = path.isAbsolute(relOrAbs)
      ? relOrAbs
      : path.join(cwd, relOrAbs);

    if (!existsSync(resolved)) continue;

    if (resolved.toLowerCase().endsWith(".pdf")) {
      console.warn(
        `[CV] El archivo "${relOrAbs}" es PDF y no hay parser PDF instalado. Copiá el texto a cv.md o cv.txt para leerlo sin dependencias.`,
      );
      continue;
    }

    const content = readFileSync(resolved, "utf-8").trim();
    if (!content) continue;

    const text = compactCvText(content, SEARCH_CONFIG.maxCvCharsForAI);
    return {
      text,
      sourceLabel: path.basename(resolved),
      detectedKeywords: extractCvKeywords(text),
    };
  }

  for (const pdfFile of PDF_CANDIDATES) {
    if (existsSync(path.join(cwd, pdfFile))) {
      console.warn(
        `[CV] Detecté "${pdfFile}", pero para no requerir librerías externas ni enviar PDFs pesados a la API, copiá tu CV en cv.md o cv.txt.`,
      );
      break;
    }
  }

  const fallback = compactCvText(
    CANDIDATE_PROFILE,
    SEARCH_CONFIG.maxCvCharsForAI,
  );
  return {
    text: fallback,
    sourceLabel: "src/config.ts (CANDIDATE_PROFILE)",
    detectedKeywords: extractCvKeywords(fallback),
  };
}
