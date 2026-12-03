import type { Modality } from "./types.js";

export type OutputMode = "local" | "sheets" | "both";

export const SEARCH_CONFIG = {
  // Destino de guardado: "local" (ofertas.csv), "sheets" (Google Sheets) o "both"
  outputMode: "local" as OutputMode,

  // Ruta del archivo CSV local cuando outputMode es "local" o "both"
  localOutputPath: "ofertas.csv",

  // Modalidades permitidas
  allowedModalities: ["remote", "hybrid", "onsite", "unknown"] as Modality[],

  // Activa filtro determinista para LATAM / Argentina / Worldwide y bloquea US/EU/UK only
  latamFriendlyOnly: true,

  // Keywords adicionales de ubicación (vacío = usa solo latamFriendlyOnly)
  locationKeywords: [] as string[],

  // Keywords de rol/stack (vacío = acepta cualquier rol)
  roleKeywords: [
    "frontend",
    "front-end",
    "front end",
    "fullstack",
    "full-stack",
    "full stack",
    "react",
    "next",
    "typescript",
    "javascript",
    "svelte",
    "angular",
    "node",
    ".net",
    "c#",
    "qa",
    "software",
    "developer",
    "engineer",
    "desarrollador",
    "programador",
    "web",
  ] as string[],

  // Palabras que descartan la oferta automáticamente (100% sin IA)
  excludeKeywords: [] as string[],

  // Antigüedad máxima de la publicación en días (0 = sin límite)
  maxAgeDays: 7,

  // Objetivo mínimo de ofertas aprobadas a guardar en Google Sheets por corrida
  targetJobsToSave: 15,

  // Tope máximo de llamadas a Gemini por corrida (gracias a la priorización previa alcanza menos llamadas)
  maxJobsToEvaluateWithAI: 25,

  // Puntaje mínimo determinista (sin IA) requerido para enviar una oferta a Gemini
  minPreScoreForAI: 5,

  // Límites de texto enviado a Gemini por llamada para reducir consumo de tokens
  maxCvCharsForAI: 3500,
  maxDescriptionCharsForAI: 1500,

  // Puntaje mínimo (1-10) para guardar en Google Sheets
  minScoreToSave: 5,
};

export const CANDIDATE_PROFILE = `
Front-End / Full-Stack Developer con base en Buenos Aires, Argentina. Inglés: Advanced / C1, Español: Nativo.
5+ años de experiencia como Front-End / Full-Stack Developer (React, Next.js SSR/SSG, TypeScript, JavaScript, Svelte, Angular, HTML5, CSS3, Sass, Tailwind CSS, Bootstrap, Node.js, .NET 6/C#, Azure, WordPress REST API) + 2 años previos como QA Automation Engineer (Python, Selenium).
Experiencia en liderazgo técnico, code reviews, accesibilidad (a11y) y entornos Agile/Scrum.
Busca oportunidades con buen fit técnico (remoto o híbrido/presencial).
`;
