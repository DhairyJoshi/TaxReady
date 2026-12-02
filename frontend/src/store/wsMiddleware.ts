import type { Middleware } from "@reduxjs/toolkit";
import type { WsFilingUpdatedEvent } from "../types/api";
import { baseApi } from "./api/baseApi";
import { refreshAccessTokenOnce } from "./api/refreshSession";
import { logout, setCredentials, updateAccessToken, type AuthState } from "./authSlice";
import {
  clearNotifications,
  pushLiveNotification,
  pushToast,
  setWsStatus,
} from "./notificationsSlice";

const WS_BASE_URL =
  (import.meta.env.VITE_WS_URL as string | undefined)?.replace(/\/$/, "") ||
  "ws://localhost:8000";

export function createWsMiddleware(enabled = true): Middleware {
  let socket: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let attempts = 0;
  let activeToken: string | null = null;
  let lastRefreshedForToken: string | null = null;
  let intentionalClose = false;

  const clearTimer = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const closeSocket = () => {
    intentionalClose = true;
    clearTimer();
    if (socket) {
      const closing = socket;
      socket = null;
      closing.onopen = null;
      closing.onmessage = null;
      closing.onclose = null;
      closing.close();
    }
  };

  return (storeApi) => {
    const connect = (token: string) => {
      if (!enabled || typeof WebSocket === "undefined") {
        return;
      }
      if (socket && activeToken === token && socket.readyState <= WebSocket.OPEN) {
        return;
      }

      closeSocket();
      intentionalClose = false;
      activeToken = token;
      storeApi.dispatch(setWsStatus("connecting"));

      const ws = new WebSocket(`${WS_BASE_URL}/ws/sync/?token=${encodeURIComponent(token)}`);
      socket = ws;

      ws.onopen = () => {
        if (socket !== ws) return;
        attempts = 0;
        lastRefreshedForToken = null;
        storeApi.dispatch(setWsStatus("connected"));
      };

      ws.onmessage = (msgEvent) => {
        if (socket !== ws) return;
        try {
          const payload = JSON.parse(String(msgEvent.data)) as WsFilingUpdatedEvent;
          if (payload.type !== "FILING_UPDATED") {
            return;
          }

          storeApi.dispatch(
            baseApi.util.invalidateTags([
              { type: "Filing", id: payload.case_id },
              "FilingList",
              "DashboardMetrics",
            ])
          );

          const state = storeApi.getState() as { auth: AuthState };
          const currentUserId = state.auth.user?.id;
          if (payload.actor_id !== currentUserId) {
            storeApi.dispatch(pushLiveNotification(payload));
            const label =
              payload.event === "STATUS_CHANGED"
                ? `${payload.title} moved to ${payload.new_status.replaceAll("_", " ")}`
                : payload.event === "REMINDER_SENT"
                  ? `Reminder sent for ${payload.title} by ${payload.actor_name}`
                  : payload.event === "DOCUMENT_UPDATED"
                    ? `Supporting document updated on ${payload.title} by ${payload.actor_name}`
                    : payload.event === "COMMENT_ADDED"
                      ? `New message on ${payload.title} from ${payload.actor_name}`
                      : `${payload.title} updated by ${payload.actor_name}`;
            storeApi.dispatch(
              pushToast({
                type: "info",
                title: "Live Status Sync",
                message: label,
              })
            );
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = (closeEvent) => {
        if (socket !== ws) return;
        socket = null;
        storeApi.dispatch(setWsStatus("disconnected"));
        if (intentionalClose || !activeToken) {
          return;
        }
        if (closeEvent.code === 4001) {
          const state = storeApi.getState() as { auth: AuthState };
          const refreshToken = state.auth.refreshToken;
          if (!refreshToken || lastRefreshedForToken === activeToken) {
            return;
          }
          lastRefreshedForToken = activeToken;
          void refreshAccessTokenOnce(refreshToken, storeApi.dispatch).then((fresh) => {
            if (!fresh) {
              activeToken = null;
            }
          });
          return;
        }
        const delayMs = Math.min(15000, 1000 * 2 ** attempts);
        attempts += 1;
        clearTimer();
        reconnectTimer = window.setTimeout(() => {
          if (activeToken) {
            connect(activeToken);
          }
        }, delayMs);
      };
    };

    // Connect automatically if auth was hydrated from localStorage
    const initialAuth = (storeApi.getState() as { auth: AuthState }).auth;
    if (initialAuth.accessToken) {
      queueMicrotask(() => connect(initialAuth.accessToken!));
    }

    return (next) => (action) => {
      const result = next(action);

      if (setCredentials.match(action)) {
        connect(action.payload.access);
      } else if (updateAccessToken.match(action)) {
        connect(action.payload);
      } else if (logout.match(action)) {
        activeToken = null;
        closeSocket();
        storeApi.dispatch(clearNotifications());
        storeApi.dispatch(baseApi.util.resetApiState());
      }

      return result;
    };
  };
}
