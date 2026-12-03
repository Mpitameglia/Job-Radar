import { google } from "googleapis";
import type { DedupState, EvaluatedJob, JobSink } from "../types.js";
import { buildOfferDedupKey, normalizeJobUrl } from "../utils/text.js";
import { OFFER_HEADERS, evaluatedJobToRow } from "./columns.js";

export class GoogleSheetsSink implements JobSink {
  name = "Google Sheets";
  private sheets;
  private spreadsheetId: string;
  private tabName: string;

  constructor() {
    const spreadsheetId = process.env.GOOGLE_SHEETS_ID;
    if (!spreadsheetId) {
      throw new Error("Falta GOOGLE_SHEETS_ID en el archivo .env");
    }

    const auth = new google.auth.GoogleAuth({
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });

    this.sheets = google.sheets({ version: "v4", auth });
    this.spreadsheetId = spreadsheetId;
    this.tabName = process.env.GOOGLE_SHEET_TAB || "Ofertas";
  }

  async ensureHeaders(): Promise<void> {
    const res = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: `${this.tabName}!A1:J1`,
    });

    if (!res.data.values || res.data.values.length === 0) {
      await this.sheets.spreadsheets.values.update({
        spreadsheetId: this.spreadsheetId,
        range: `${this.tabName}!A1:J1`,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [[...OFFER_HEADERS]] },
      });
    }
  }

  async getExistingUrls(): Promise<Set<string>> {
    const { urls } = await this.getExistingDedupState();
    return urls;
  }

  async getExistingDedupState(): Promise<DedupState> {
    const res = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: `${this.tabName}!C2:H`,
    });

    const rows = res.data.values ?? [];
    const urls = new Set<string>();
    const offerKeys = new Set<string>();

    for (const row of rows) {
      const title = row[0] ? String(row[0]) : "";
      const company = row[1] ? String(row[1]) : "";
      const rawUrl = row[5] ? String(row[5]) : "";

      const cleanUrl = normalizeJobUrl(rawUrl);
      if (cleanUrl) urls.add(cleanUrl);

      const offerKey = buildOfferDedupKey(title, company);
      if (offerKey) offerKeys.add(offerKey);
    }

    return { urls, offerKeys };
  }

  async appendJobs(jobs: EvaluatedJob[]): Promise<void> {
    if (jobs.length === 0) return;

    const today = new Date().toISOString().split("T")[0] ?? "";
    const rows = jobs.map((job) => evaluatedJobToRow(job, today));

    await this.sheets.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: `${this.tabName}!A:J`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: rows },
    });
  }
}
