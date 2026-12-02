import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { WsFilingUpdatedEvent } from "../types/api";

export type WsConnectionStatus = "disconnected" | "connecting" | "connected";

export interface ToastItem {
  id: string;
  type: "success" | "error" | "info";
  title: string;
  message?: string;
}

export interface LiveNotificationItem extends WsFilingUpdatedEvent {
  id: string;
  read: boolean;
}

export interface NotificationsState {
  wsStatus: WsConnectionStatus;
  liveFeed: LiveNotificationItem[];
  unreadCount: number;
  toasts: ToastItem[];
}

const initialState: NotificationsState = {
  wsStatus: "disconnected",
  liveFeed: [],
  unreadCount: 0,
  toasts: [],
};

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const notificationsSlice = createSlice({
  name: "notifications",
  initialState,
  reducers: {
    setWsStatus(state, action: PayloadAction<WsConnectionStatus>) {
      state.wsStatus = action.payload;
    },
    pushLiveNotification(state, action: PayloadAction<WsFilingUpdatedEvent>) {
      state.liveFeed.unshift({
        ...action.payload,
        id: makeId(),
        read: false,
      });
      if (state.liveFeed.length > 25) {
        state.liveFeed.length = 25;
      }
      state.unreadCount += 1;
    },
    markAllRead(state) {
      state.unreadCount = 0;
      for (const item of state.liveFeed) {
        item.read = true;
      }
    },
    markCaseRead(state, action: PayloadAction<string>) {
      for (const item of state.liveFeed) {
        if (item.case_id === action.payload) {
          item.read = true;
        }
      }
      state.unreadCount = state.liveFeed.filter((item) => !item.read).length;
    },
    pushToast(state, action: PayloadAction<Omit<ToastItem, "id">>) {
      state.toasts.push({
        id: makeId(),
        ...action.payload,
      });
    },
    dismissToast(state, action: PayloadAction<string>) {
      state.toasts = state.toasts.filter((t) => t.id !== action.payload);
    },
    clearNotifications(state) {
      state.liveFeed = [];
      state.unreadCount = 0;
      state.wsStatus = "disconnected";
    },
  },
});

export const {
  setWsStatus,
  pushLiveNotification,
  markAllRead,
  markCaseRead,
  pushToast,
  dismissToast,
  clearNotifications,
} = notificationsSlice.actions;

export default notificationsSlice.reducer;
