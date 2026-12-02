import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { AppShell } from "../components/layout/AppShell";
import { ProfilePage } from "../pages/ProfilePage";
import { SettingsPage } from "../pages/SettingsPage";
import { createAppStore } from "../store";
import { setCredentials } from "../store/authSlice";

afterEach(() => {
  cleanup();
});

const user = {
  id: "prep-1",
  name: "Elena Vance, CPA",
  email: "preparer@taxready.demo",
  role: "PREPARER" as const,
  created_at: "2026-01-15T10:30:00Z",
};

describe("AppShell rounded avatar menu and ProfilePage", () => {
  it("hides role label from header and user menu, uses rounded avatar, and shows all details on ProfilePage", () => {
    const store = createAppStore({ enableWs: false });
    store.dispatch(setCredentials({ user, access: "t", refresh: "r" }));

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route
              path="/dashboard"
              element={
                <AppShell>
                  <div>Dashboard content</div>
                </AppShell>
              }
            />
            <Route
              path="/profile"
              element={
                <AppShell>
                  <ProfilePage />
                </AppShell>
              }
            />
            <Route
              path="/settings"
              element={
                <AppShell>
                  <SettingsPage />
                </AppShell>
              }
            />
            <Route path="/login" element={<div>Login screen</div>} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    // Neither live sync nor PREPARER role appears in the header
    expect(screen.queryByText(/Live sync/i)).not.toBeInTheDocument();
    expect(screen.queryByText("PREPARER")).not.toBeInTheDocument();

    const avatarBtn = screen.getByRole("button", { name: /User menu/i });
    expect(avatarBtn).toHaveClass("rounded-full");
    expect(avatarBtn).toHaveTextContent("EV");

    fireEvent.click(avatarBtn);

    // User menu shows name, email, Profile, Settings, Log out — NO role label
    const accountMenu = screen.getByRole("menu", { name: /Account menu/i });
    expect(within(accountMenu).getByText("Elena Vance, CPA")).toBeInTheDocument();
    expect(within(accountMenu).getByText("preparer@taxready.demo")).toBeInTheDocument();
    expect(within(accountMenu).queryByText("PREPARER")).not.toBeInTheDocument();
    expect(within(accountMenu).getByRole("menuitem", { name: /Profile/i })).toBeInTheDocument();
    expect(within(accountMenu).getByRole("menuitem", { name: /Settings/i })).toBeInTheDocument();
    expect(within(accountMenu).getByRole("menuitem", { name: /Log out/i })).toBeInTheDocument();

    // Navigate to User Profile page and verify all details are displayed
    fireEvent.click(within(accountMenu).getByRole("menuitem", { name: /Profile/i }));
    const main = screen.getByRole("main");
    expect(within(main).getByRole("heading", { name: /User profile/i })).toBeInTheDocument();
    expect(within(main).getByText("Elena Vance, CPA")).toBeInTheDocument();
    expect(within(main).getByText("preparer@taxready.demo")).toBeInTheDocument();
    expect(within(main).getByText("PREPARER")).toBeInTheDocument();
    expect(within(main).getByText("prep-1")).toBeInTheDocument();

    // Navigate to Settings from user menu and verify role moved here
    fireEvent.click(screen.getByRole("button", { name: /User menu/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Settings/i }));
    expect(within(screen.getByRole("main")).getByRole("heading", { name: /Account settings/i })).toBeInTheDocument();
    expect(within(screen.getByRole("main")).getByText("PREPARER")).toBeInTheDocument();

    // Log out from user menu
    fireEvent.click(screen.getByRole("button", { name: /User menu/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Log out/i }));
    expect(store.getState().auth.accessToken).toBeNull();
    expect(screen.getByText("Login screen")).toBeInTheDocument();
  });

  it("opens and closes the mobile navigation drawer with search input", () => {
    const store = createAppStore({ enableWs: false });
    store.dispatch(setCredentials({ user, access: "t", refresh: "r" }));

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route
              path="/dashboard"
              element={
                <AppShell>
                  <div>Dashboard content</div>
                </AppShell>
              }
            />
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Open navigation/i }));
    expect(screen.getByLabelText(/Mobile search filings/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Close navigation/i }));
    expect(screen.queryByLabelText(/Mobile search filings/i)).not.toBeInTheDocument();
  });
});
