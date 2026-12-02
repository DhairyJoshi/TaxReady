import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { AuthResponse, UserSummary } from "../types/api";

export interface AuthState {
  user: UserSummary | null;
  accessToken: string | null;
  refreshToken: string | null;
}

const STORAGE_KEY = "taxready_auth_v1";

function loadPersistedAuth(): AuthState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { user: null, accessToken: null, refreshToken: null };
    }
    const parsed = JSON.parse(raw) as Partial<AuthState>;
    return {
      user: parsed.user ?? null,
      accessToken: parsed.accessToken ?? null,
      refreshToken: parsed.refreshToken ?? null,
    };
  } catch {
    return { user: null, accessToken: null, refreshToken: null };
  }
}

function savePersistedAuth(state: AuthState): void {
  try {
    if (!state.user || !state.accessToken) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage unavailability in headless test environments.
  }
}

const initialState: AuthState = loadPersistedAuth();

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setCredentials(state, action: PayloadAction<AuthResponse>) {
      state.user = action.payload.user;
      state.accessToken = action.payload.access;
      state.refreshToken = action.payload.refresh;
      savePersistedAuth(state);
    },
    updateAccessToken(state, action: PayloadAction<string>) {
      state.accessToken = action.payload;
      savePersistedAuth(state);
    },
    updateUserProfile(state, action: PayloadAction<UserSummary>) {
      state.user = action.payload;
      savePersistedAuth(state);
    },
    logout(state) {
      state.user = null;
      state.accessToken = null;
      state.refreshToken = null;
      savePersistedAuth(state);
    },
  },
});

export const { setCredentials, updateAccessToken, updateUserProfile, logout } = authSlice.actions;
export default authSlice.reducer;
