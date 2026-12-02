import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import type { ApiErrorBody } from "../types/api";

export interface ParsedApiError {
  code: string;
  message: string;
  fieldErrors: Record<string, string>;
}

function isApiErrorBody(data: unknown): data is ApiErrorBody {
  return (
    typeof data === "object" &&
    data !== null &&
    "code" in data &&
    "message" in data
  );
}

export function parseApiError(error: unknown, fallback = "An unexpected error occurred."): ParsedApiError {
  if (!error || typeof error !== "object") {
    return { code: "UNKNOWN_ERROR", message: fallback, fieldErrors: {} };
  }

  const err = error as FetchBaseQueryError & { data?: unknown; message?: string };
  if (isApiErrorBody(err.data)) {
    const fieldErrors: Record<string, string> = {};
    if (err.data.details && typeof err.data.details === "object") {
      for (const [key, val] of Object.entries(err.data.details)) {
        if (Array.isArray(val) && val.length > 0) {
          fieldErrors[key] = String(val[0]);
        } else if (typeof val === "string") {
          fieldErrors[key] = val;
        }
      }
    }
    const nonField = fieldErrors.non_field_errors;
    return {
      code: err.data.code,
      message: nonField || err.data.message || fallback,
      fieldErrors,
    };
  }

  if (typeof err.message === "string" && err.message.trim()) {
    return { code: "CLIENT_ERROR", message: err.message, fieldErrors: {} };
  }

  return { code: "NETWORK_ERROR", message: fallback, fieldErrors: {} };
}
