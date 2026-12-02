import type { FilingDocument } from "../types/api";

const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ||
  "http://localhost:8000";

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_DOCUMENT_EXTENSIONS = new Set([".pdf", ".png", ".jpg", ".jpeg", ".csv"]);

export function validateClientDocumentFile(file: File): string | null {
  const lower = file.name.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf(".");
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : "";
  if (!ext || !ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
    return "Unsupported file format. Please choose PDF, PNG, JPG, or CSV.";
  }
  if (file.size <= 0) {
    return "Selected file is empty.";
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return "File exceeds the 10 MB upload limit.";
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export async function downloadFilingDocument(
  caseId: string,
  doc: FilingDocument,
  accessToken: string | null
): Promise<void> {
  const headers: HeadersInit = {};
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  const response = await fetch(`${API_BASE_URL}/filings/${caseId}/documents/${doc.id}/download`, {
    headers,
  });
  if (!response.ok) {
    throw new Error("Unable to download supporting document.");
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = doc.original_name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
