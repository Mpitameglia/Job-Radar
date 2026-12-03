import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import path from "node:path";
import type { DedupState, EvaluatedJob, JobSink } from "../types.js";
import { SEARCH_CONFIG } from "../config.js";
import { buildOfferDedupKey, normalizeJobUrl } from "../utils/text.js";
import { OFFER_HEADERS, evaluatedJobToRow } from "./columns.js";

const UTF8_BOM = "\uFEFF";

function escapeCsvField(value: string | number): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatCsvRow(values: readonly (string | number)[]): string {
  return values.map(escapeCsvField).join(",");
}

/**
 * Parsea un CSV RFC 4180 respetando comillas, comillas escapadas ("") y saltos internos.
 */
function parseCsvRows(rawContent: string): string[][] {
  const content = rawContent.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];

    if (inQuotes) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (content[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

/**
 * Persiste ofertas evaluadas en un archivo CSV local compatible con Excel (UTF-8 BOM)
 * sin requerir Google Sheets ni credenciales externas.
 */
export class LocalCsvSink implements JobSink {
  name: string;
  private filePath: string;

  constructor(outputPath?: string) {
    const configured =
      outputPath ||
      process.env.LOCAL_OUTPUT_PATH?.trim() ||
      SEARCH_CONFIG.localOutputPath;
    this.filePath = path.isAbsolute(configured)
      ? configured
      : path.resolve(process.cwd(), configured);
    this.name = `Archivo local (${path.basename(this.filePath)})`;
  }

  async ensureHeaders(): Promise<void> {
    const dir = path.dirname(this.filePath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }

    if (!existsSync(this.filePath) || readFileSync(this.filePath, "utf-8").trim() === "") {
      const headerLine = `${UTF8_BOM}${formatCsvRow(OFFER_HEADERS)}\n`;
      writeFileSync(this.filePath, headerLine, "utf-8");
    }
  }

  async getExistingDedupState(): Promise<DedupState> {
    const urls = new Set<string>();
    const offerKeys = new Set<string>();

    if (!existsSync(this.filePath)) {
      return { urls, offerKeys };
    }

    const raw = readFileSync(this.filePath, "utf-8");
    const rows = parseCsvRows(raw);

    // Saltar fila 0 (encabezados)
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row) continue;

      const title = row[2] ?? "";
      const company = row[3] ?? "";
      const rawUrl = row[7] ?? "";

      const cleanUrl = normalizeJobUrl(rawUrl);
      if (cleanUrl) urls.add(cleanUrl);

      const offerKey = buildOfferDedupKey(title, company);
      if (offerKey) offerKeys.add(offerKey);
    }

    return { urls, offerKeys };
  }

  async appendJobs(jobs: EvaluatedJob[]): Promise<void> {
    if (jobs.length === 0) return;

    await this.ensureHeaders();

    const today = new Date().toISOString().split("T")[0] ?? "";
    const lines = jobs
      .map((job) => formatCsvRow(evaluatedJobToRow(job, today)))
      .join("\n");

    const existing = readFileSync(this.filePath, "utf-8");
    const prefix = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
    appendFileSync(this.filePath, `${prefix}${lines}\n`, "utf-8");
  }
}
