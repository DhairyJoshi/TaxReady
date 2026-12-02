import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Clock,
  FileCheck2,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Send,
  Settings,
  User,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { RootState } from "../../store";
import { logout } from "../../store/authSlice";
import { markAllRead } from "../../store/notificationsSlice";
import { getUserInitials } from "../../utils/user";
import { StatusBadge } from "../ui/StatusBadge";
import { TaxReadyLogo } from "../ui/TaxReadyLogo";

const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ||
  "http://localhost:8000";

export function AppShell({ children }: { children: ReactNode }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useSelector((state: RootState) => state.auth.user);
  const refreshToken = useSelector((state: RootState) => state.auth.refreshToken);
  const { liveFeed, unreadCount } = useSelector((state: RootState) => state.notifications);

  const [bellOpen, setBellOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [headerSearch, setHeaderSearch] = useState("");

  const menusRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const searchParams = new URLSearchParams(location.search);
  const activeStatus = searchParams.get("status") ?? "";

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menusRef.current && !menusRef.current.contains(event.target as Node)) {
        setBellOpen(false);
        setUserMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setBellOpen(false);
        setUserMenuOpen(false);
        setMobileNavOpen(false);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleToggleBell = () => {
    const next = !bellOpen;
    setUserMenuOpen(false);
    setBellOpen(next);
    if (next && unreadCount > 0) {
      dispatch(markAllRead());
    }
  };

  const handleToggleUserMenu = () => {
    setBellOpen(false);
    setUserMenuOpen((prev) => !prev);
  };

  const handleHeaderSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = headerSearch.trim();
    const nextParams = new URLSearchParams();
    if (q) nextParams.set("search", q);
    const qs = nextParams.toString();
    navigate(qs ? `/dashboard?${qs}` : "/dashboard");
    setMobileNavOpen(false);
  };

  const menuNav = [
    {
      label: "Dashboard",
      to: "/dashboard",
      active: location.pathname === "/dashboard" && !activeStatus,
      Icon: LayoutDashboard,
    },
    {
      label: "Drafts",
      to: "/dashboard?status=DRAFT",
      active: location.pathname === "/dashboard" && activeStatus === "DRAFT",
      Icon: FolderKanban,
    },
    {
      label: "Submitted",
      to: "/dashboard?status=SUBMITTED",
      active: location.pathname === "/dashboard" && activeStatus === "SUBMITTED",
      Icon: Send,
    },
    {
      label: "In review",
      to: "/dashboard?status=IN_REVIEW",
      active: location.pathname === "/dashboard" && activeStatus === "IN_REVIEW",
      Icon: Clock,
    },
    {
      label: "Changes requested",
      to: "/dashboard?status=CHANGES_REQUESTED",
      active: location.pathname === "/dashboard" && activeStatus === "CHANGES_REQUESTED",
      Icon: AlertTriangle,
    },
    {
      label: "Filed returns",
      to: "/dashboard?status=FILED",
      active: location.pathname === "/dashboard" && activeStatus === "FILED",
      Icon: FileCheck2,
    },
  ];

  const generalNav = [
    {
      label: "Profile",
      to: "/profile",
      active: location.pathname === "/profile",
      Icon: User,
    },
    {
      label: "Settings",
      to: "/settings",
      active: location.pathname === "/settings",
      Icon: Settings,
    },
  ];

  const renderSidebarContent = (isMobileDrawer: boolean) => (
    <div className="flex min-h-full flex-col justify-between gap-6 px-4 py-5">
      <div className="space-y-5">
        <div className="flex items-center justify-between px-2">
          <Link
            to="/dashboard"
            onClick={() => setMobileNavOpen(false)}
            className="flex cursor-pointer items-center"
          >
            <TaxReadyLogo size="sm" />
          </Link>
          {isMobileDrawer && (
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileNavOpen(false)}
              className="icon-circle-btn lg:hidden"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {isMobileDrawer && (
          <form onSubmit={handleHeaderSearch} className="relative sm:hidden">
            <Search
              className="pointer-events-none absolute top-3 left-3.5 h-3.5 w-3.5 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Mobile search filings"
              value={headerSearch}
              onChange={(e) => setHeaderSearch(e.target.value)}
              placeholder="Search filing or client"
              className="search-pill-input pr-3 pl-9"
            />
          </form>
        )}

        <nav aria-label="Sidebar navigation" className="space-y-6">
          <div>
            <p className="px-3 text-[11px] font-medium uppercase tracking-wider text-muted">
              Menu
            </p>
            <ul className="mt-2 space-y-1">
              {menuNav.map(({ label, to, active, Icon }) => (
                <li key={label}>
                  <Link
                    to={to}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex cursor-pointer items-center gap-3 rounded-app px-3 py-2.5 text-[13px] font-medium transition-colors duration-150 ${
                      active
                        ? "bg-brand-deep text-surface"
                        : "text-body hover:bg-subtle hover:text-ink"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? "text-surface" : "text-muted"}`}
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="px-3 text-[11px] font-medium uppercase tracking-wider text-muted">
              General
            </p>
            <ul className="mt-2 space-y-1">
              {generalNav.map(({ label, to, active, Icon }) => (
                <li key={label}>
                  <Link
                    to={to}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex cursor-pointer items-center gap-3 rounded-app px-3 py-2.5 text-[13px] font-medium transition-colors duration-150 ${
                      active
                        ? "bg-brand-deep text-surface"
                        : "text-body hover:bg-subtle hover:text-ink"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? "text-surface" : "text-muted"}`}
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </nav>
      </div>

      {user && (
        <div className="hero-blue-card relative overflow-hidden p-4">
          <svg
            viewBox="0 0 160 120"
            fill="none"
            aria-hidden="true"
            className="pointer-events-none absolute -right-6 -bottom-6 h-28 w-36 text-surface/10"
          >
            <circle cx="110" cy="80" r="64" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="110" cy="80" r="44" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <p className="text-[11px] font-medium text-accent-border">TaxReady Workspace</p>
          <p className="mt-1 truncate text-sm font-semibold text-surface">{user.name}</p>
          <p className="truncate text-xs text-surface/75">{user.email}</p>
          <Link
            to="/profile"
            onClick={() => setMobileNavOpen(false)}
            className="mt-3.5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-surface/15 px-3 py-1.5 text-xs font-medium text-surface transition-colors duration-150 hover:bg-surface/25"
          >
            <span>View profile</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-brand-deep focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-surface"
      >
        Skip to main content
      </a>

      {/* Desktop Left Sidebar */}
      <aside className="scroll-region hidden w-64 shrink-0 overflow-x-hidden overflow-y-auto border-r border-line bg-surface lg:sticky lg:top-0 lg:block lg:h-screen">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 bg-ink/40"
          />
          <aside className="scroll-region relative z-50 h-full w-72 max-w-[85vw] overflow-x-hidden overflow-y-auto border-r border-line bg-surface">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-surface">
          <div className="flex h-16 items-center justify-between gap-3 px-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                aria-label="Open navigation"
                onClick={() => setMobileNavOpen(true)}
                className="icon-circle-btn shrink-0 lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>

              <Link to="/dashboard" className="flex shrink-0 cursor-pointer items-center lg:hidden">
                <TaxReadyLogo size="sm" />
              </Link>

              <form onSubmit={handleHeaderSearch} className="relative hidden w-full max-w-xs sm:block">
                <Search
                  className="pointer-events-none absolute top-3 left-3.5 h-3.5 w-3.5 text-muted"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label="Quick search filings"
                  value={headerSearch}
                  onChange={(e) => setHeaderSearch(e.target.value)}
                  placeholder="Search filing or client"
                  className="search-pill-input pr-12 pl-9"
                />
                <span className="pointer-events-none absolute top-2 right-2.5 rounded-full border border-line bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted">
                  Ctrl K
                </span>
              </form>
            </div>

            <div ref={menusRef} className="flex shrink-0 items-center gap-2 sm:gap-2.5">
              <Link to="/settings" aria-label="Settings" className="icon-circle-btn">
                <Settings className="h-4 w-4" aria-hidden="true" />
              </Link>

              <div className="relative">
                <button
                  type="button"
                  aria-label="Notifications"
                  aria-expanded={bellOpen}
                  onClick={handleToggleBell}
                  className="icon-circle-btn relative"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span
                      data-testid="ws-unread-badge"
                      className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-surface"
                    >
                      {unreadCount}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <div className="popover-surface fixed inset-x-3 top-18 z-40 p-3.5 sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-80">
                    <div className="mb-2 flex items-center justify-between border-b border-line pb-2">
                      <span className="text-xs font-semibold text-muted">Notifications</span>
                      <button
                        type="button"
                        onClick={() => setBellOpen(false)}
                        className="cursor-pointer text-xs font-medium text-accent hover:underline"
                      >
                        Close
                      </button>
                    </div>
                    {liveFeed.length === 0 ? (
                      <p className="py-4 text-center text-xs text-muted">
                        No real-time updates yet.
                      </p>
                    ) : (
                      <ul className="scroll-region max-h-64 space-y-1.5 overflow-y-auto pr-1">
                        {liveFeed.map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setBellOpen(false);
                                navigate(`/filings/${item.case_id}`);
                              }}
                              className="w-full cursor-pointer rounded-app border border-line p-2.5 text-left transition-colors duration-150 hover:bg-canvas"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-xs font-semibold text-ink">
                                  {item.title}
                                </span>
                                <StatusBadge status={item.new_status} />
                              </div>
                              <p className="mt-1 text-[11px] text-muted">
                                Updated by {item.actor_name}
                              </p>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {user && (
                <div className="relative">
                  <button
                    type="button"
                    aria-label="User menu"
                    aria-expanded={userMenuOpen}
                    aria-haspopup="menu"
                    onClick={handleToggleUserMenu}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-accent-border bg-accent-subtle text-xs font-semibold text-accent transition-colors duration-150 hover:bg-brand-deep hover:text-surface"
                  >
                    {getUserInitials(user.name)}
                  </button>

                  {userMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Account menu"
                      className="popover-surface scroll-region absolute right-0 mt-2 max-h-[calc(100vh-5rem)] w-64 max-w-[calc(100vw-1.5rem)] overflow-y-auto p-2.5"
                    >
                      <div className="border-b border-line px-2.5 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-accent-border bg-accent-subtle text-xs font-semibold text-accent">
                            {getUserInitials(user.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-ink">{user.name}</p>
                            <p className="truncate text-[11px] text-muted">{user.email}</p>
                          </div>
                        </div>
                      </div>

                      <div className="mt-1.5 space-y-1">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setUserMenuOpen(false);
                            navigate("/profile");
                          }}
                          className="flex w-full cursor-pointer items-center gap-2 rounded-app px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors duration-150 hover:bg-subtle"
                        >
                          <User className="h-4 w-4 text-body" aria-hidden="true" />
                          <span>Profile</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setUserMenuOpen(false);
                            navigate("/settings");
                          }}
                          className="flex w-full cursor-pointer items-center gap-2 rounded-app px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors duration-150 hover:bg-subtle"
                        >
                          <Settings className="h-4 w-4 text-body" aria-hidden="true" />
                          <span>Settings</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setUserMenuOpen(false);
                            if (refreshToken && typeof fetch === "function") {
                              fetch(`${API_BASE_URL}/auth/logout`, {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ refresh: refreshToken }),
                                keepalive: true,
                              }).catch(() => undefined);
                            }
                            dispatch(logout());
                            navigate("/login");
                          }}
                          className="flex w-full cursor-pointer items-center gap-2 rounded-app px-2.5 py-2 text-left text-xs font-medium text-danger-text transition-colors duration-150 hover:bg-danger-bg"
                        >
                          <LogOut className="h-4 w-4" aria-hidden="true" />
                          <span>Log out</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-6 sm:py-6 lg:px-8">
          {children}
        </main>

        <footer className="border-t border-line bg-surface">
          <div className="mx-auto flex max-w-7xl flex-col gap-1 px-3 py-3.5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <span>TaxReady Compliance Portal</span>
            <span>Role-isolated filing and audit workspace</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
