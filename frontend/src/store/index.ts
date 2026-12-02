import { configureStore } from "@reduxjs/toolkit";
import { baseApi } from "./api/baseApi";
import authReducer from "./authSlice";
import notificationsReducer from "./notificationsSlice";
import { createWsMiddleware } from "./wsMiddleware";

export function createAppStore(options?: { enableWs?: boolean }) {
  const enableWs = options?.enableWs ?? true;
  return configureStore({
    reducer: {
      auth: authReducer,
      notifications: notificationsReducer,
      [baseApi.reducerPath]: baseApi.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(baseApi.middleware, createWsMiddleware(enableWs)),
  });
}

export const store = createAppStore();

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
