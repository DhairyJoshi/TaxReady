import type { UnknownAction } from "@reduxjs/toolkit";
import { logout, updateAccessToken } from "../authSlice";

const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ||
  "http://localhost:8000";

let activeRefreshPromise: Promise<string | null> | null = null;

/** Refresh the access JWT using a shared single-flight lock across REST and WebSocket. */
export function refreshAccessTokenOnce(
  refreshToken: string,
  dispatch: (action: UnknownAction) => unknown
): Promise<string | null> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh: refreshToken }),
      });
      if (!response.ok) {
        dispatch(logout());
        return null;
      }
      const data = (await response.json()) as { access?: string };
      if (data?.access) {
        dispatch(updateAccessToken(data.access));
        return data.access;
      }
      dispatch(logout());
      return null;
    } catch {
      dispatch(logout());
      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}
