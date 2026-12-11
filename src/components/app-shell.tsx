import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Contact,
  ArrowLeftRight,
  FileText,
  HandCoins,
  Scale,
  BadgeCheck,
  BarChart3,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  Landmark,
  LayoutDashboard,
  MapPin,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu,
  X,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Settings,
  ShoppingCart,
  Store,
  Target,
  Users,
  Wallet,
  Check,
  Monitor,
  Moon,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { setThemeAnimated, useTheme, type ThemeChoice } from "@/lib/theme";
import { useSlidingIndicator } from "@/hooks/use-motion";
import { ConfirmDialog } from "@/components/kit/confirm-dialog";
import { IconMorph } from "@/components/icon-morph";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/auth-context";
import { useBranches } from "@/hooks/use-branches";
import { isEnabled, showBranches, type Feature } from "@/lib/features";
import { useTenant } from "@/hooks/use-tenant";
import * as auth from "@/services/auth";
import {
  getScopeForUser,
  setCurrentUserId,
  useCurrentUserId,
  type AccessScope,
} from "@/lib/session";
import { roleLabel } from "@/lib/format";
import { UserAvatar } from "@/components/shared";
import { useMemberPhotos } from "@/hooks/use-onboardings";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { useLiveUpdates } from "@/hooks/use-live-updates";
import { BRAND_NAME } from "@/lib/brand";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DemoAccountBanner, DemoAccountMenu } from "@/components/demo-account-switcher";
import { STORAGE_KEYS } from "@/lib/storage-keys";
import { OpenVisitBar } from "@/components/visits/visit-flow";

/**
 * Phone bottom bar: the 4 places each role uses most. "More" opens the rest.
 * Tablet and desktop use the sidebar instead.
 */
const mobileTabs: Record<string, { label: string; icon: LucideIcon; to: NavTo }[]> = {
  owner: [
    { label: "Overview", icon: LayoutDashboard, to: "/" },
    { label: "Sales", icon: ShoppingCart, to: "/sales" },
    { label: "Orders", icon: ClipboardList, to: "/orders" },
    { label: "Stock", icon: Boxes, to: "/inventory" },
  ],
  manager: [
    { label: "Command", icon: LayoutDashboard, to: "/" },
    { label: "Visits", icon: MapPin, to: "/visits" },
    { label: "Orders", icon: ClipboardList, to: "/orders" },
    { label: "Approvals", icon: BadgeCheck, to: "/approvals" },
  ],
  sales_rep: [
    { label: "My day", icon: LayoutDashboard, to: "/" },
    { label: "Visits", icon: MapPin, to: "/visits" },
    { label: "Customers", icon: Contact, to: "/customers" },
    { label: "Orders", icon: ClipboardList, to: "/orders" },
  ],
  storekeeper: [
    { label: "Warehouse", icon: LayoutDashboard, to: "/" },
    { label: "Orders", icon: ClipboardList, to: "/orders" },
    { label: "Stock", icon: Boxes, to: "/inventory" },
    { label: "Customers", icon: Contact, to: "/customers" },
  ],
  accountant: [
    { label: "Money desk", icon: LayoutDashboard, to: "/" },
    { label: "Payments", icon: Wallet, to: "/payment" },
    { label: "Customers", icon: Contact, to: "/customers" },
    { label: "Reports", icon: BarChart3, to: "/reports" },
  ],
  supervisor: [
    { label: "Reports", icon: BarChart3, to: "/" },
    { label: "Settings", icon: Settings, to: "/settings" },
  ],
};

type NavTo =
  | "/" | "/visits" | "/branches" | "/sales" | "/payment" | "/expenses" | "/remittance" | "/owner/remittance"
  | "/inventory" | "/orders" | "/products" | "/targets" | "/stock-movements" | "/audit-log" | "/team"
  | "/reports" | "/settings" | "/approvals" | "/customers" | "/manager-remittances" | "/exchanges"
  | "/tax" | "/payroll" | "/payslips";
type NavItem = {
  label: string;
  icon: LucideIcon;
  to?: NavTo;
  needsSales?: boolean;
  needsBranches?: boolean;
  /** Hidden while this module is switched off in src/lib/features.ts. */
  feature?: Feature;
};
type NavSection = { title: string; items: NavItem[] };

/** Every role uses the same six groups (empty ones drop out), so the sidebar reads the same for everyone. */
const ownerSections: NavSection[] = [
  { title: "Overview", items: [{ label: "Business overview", icon: LayoutDashboard, to: "/" }, { label: "Reports", icon: BarChart3, to: "/reports" }] },
  { title: "Sales", items: [
    { label: "Sales", icon: ShoppingCart, to: "/sales" },
    { label: "Orders", icon: ClipboardList, to: "/orders" },
    { label: "Targets", icon: Target, to: "/targets" },
    { label: "Exchanges", icon: ArrowLeftRight, to: "/exchanges", feature: "exchanges" },
  ] },
  { title: "Customers", items: [{ label: "Customers", icon: Contact, to: "/customers" }, { label: "Visits", icon: MapPin, to: "/visits" }] },
  { title: "Stock", items: [
    { label: "Inventory", icon: Boxes, to: "/inventory" },
    { label: "Products", icon: Package, to: "/products" },
    { label: "Stock movements", icon: ArrowLeftRight, to: "/stock-movements" },
  ] },
  { title: "Money", items: [
    { label: "Payments", icon: Wallet, to: "/payment" },
    { label: "Manager remittances", icon: Landmark, to: "/manager-remittances", feature: "managerRemittances" },
    { label: "Payouts", icon: Landmark, to: "/owner/remittance" },
    { label: "Expenses", icon: Receipt, to: "/expenses" },
    { label: "Payroll", icon: HandCoins, to: "/payroll" },
    { label: "Tax & filing", icon: Scale, to: "/tax" },
  ] },
  { title: "Admin", items: [
    { label: "Team", icon: Users, to: "/team" },
    { label: "Branches", icon: Store, to: "/branches", feature: "multiBranch" },
    { label: "Approvals", icon: BadgeCheck, to: "/approvals" },
    { label: "Audit log", icon: ClipboardCheck, to: "/audit-log" },
    { label: "Settings", icon: Settings, to: "/settings" },
  ] },
];
const managerSections: NavSection[] = [
  { title: "Overview", items: [{ label: "Sales command", icon: LayoutDashboard, to: "/" }, { label: "Reports", icon: BarChart3, to: "/reports" }] },
  { title: "Sales", items: [
    { label: "Sales", icon: ShoppingCart, to: "/sales", needsSales: true },
    { label: "Orders", icon: ClipboardList, to: "/orders" },
    { label: "Approvals", icon: BadgeCheck, to: "/approvals" },
    { label: "Exchanges", icon: ArrowLeftRight, to: "/exchanges", feature: "exchanges" },
  ] },
  { title: "Customers", items: [{ label: "Customers", icon: Contact, to: "/customers" }, { label: "Visits", icon: MapPin, to: "/visits" }] },
  { title: "Stock", items: [{ label: "Inventory", icon: Boxes, to: "/inventory" }, { label: "Products", icon: Package, to: "/products" }] },
  { title: "Money", items: [
    { label: "Payments", icon: Wallet, to: "/payment" },
    { label: "Expenses", icon: Receipt, to: "/expenses" },
    { label: "Remittance", icon: Landmark, to: "/remittance", feature: "managerRemittances" },
  ] },
  { title: "Admin", items: [
    { label: "Team", icon: Users, to: "/team" },
    { label: "Branches", icon: Store, to: "/branches", needsBranches: true, feature: "multiBranch" },
    { label: "Audit log", icon: ClipboardCheck, to: "/audit-log" },
    { label: "My payslips", icon: FileText, to: "/payslips" },
    { label: "Settings", icon: Settings, to: "/settings" },
  ] },
];
const repSections: NavSection[] = [
  { title: "Overview", items: [{ label: "My day", icon: LayoutDashboard, to: "/" }] },
  { title: "Sales", items: [
    { label: "My sales", icon: ShoppingCart, to: "/sales" },
    { label: "Orders", icon: ClipboardList, to: "/orders" },
    { label: "Exchanges", icon: ArrowLeftRight, to: "/exchanges", feature: "exchanges" },
  ] },
  { title: "Customers", items: [{ label: "Customers", icon: Contact, to: "/customers" }, { label: "Visits", icon: MapPin, to: "/visits" }] },
  { title: "Money", items: [{ label: "Payments", icon: Wallet, to: "/payment" }] },
  { title: "Admin", items: [{ label: "My activity", icon: ClipboardCheck, to: "/audit-log" }, { label: "My payslips", icon: FileText, to: "/payslips" }, { label: "Settings", icon: Settings, to: "/settings" }] },
];
const storekeeperSections: NavSection[] = [
  { title: "Overview", items: [{ label: "Warehouse", icon: LayoutDashboard, to: "/" }] },
  { title: "Sales", items: [
    { label: "Order fulfilment", icon: ClipboardList, to: "/orders" },
    { label: "Exchanges", icon: ArrowLeftRight, to: "/exchanges", feature: "exchanges" },
  ] },
  { title: "Customers", items: [{ label: "Customers", icon: Contact, to: "/customers" }] },
  { title: "Stock", items: [
    { label: "Inventory", icon: Boxes, to: "/inventory" },
    { label: "Products", icon: Package, to: "/products" },
    { label: "Stock movements", icon: ArrowLeftRight, to: "/stock-movements" },
    { label: "My approvals", icon: BadgeCheck, to: "/approvals" },
  ] },
  { title: "Admin", items: [{ label: "Audit log", icon: ClipboardCheck, to: "/audit-log" }, { label: "My payslips", icon: FileText, to: "/payslips" }, { label: "Settings", icon: Settings, to: "/settings" }] },
];
/** The Accountant reads the whole business and confirms money; home is the Money desk. */
const accountantSections: NavSection[] = [
  { title: "Overview", items: [{ label: "Money desk", icon: LayoutDashboard, to: "/" }, { label: "Reports", icon: BarChart3, to: "/reports" }] },
  { title: "Sales", items: [{ label: "Sales", icon: ShoppingCart, to: "/sales" }, { label: "Orders", icon: ClipboardList, to: "/orders" }] },
  { title: "Customers", items: [{ label: "Customers", icon: Contact, to: "/customers" }] },
  { title: "Stock", items: [{ label: "Inventory", icon: Boxes, to: "/inventory" }, { label: "Stock movements", icon: ArrowLeftRight, to: "/stock-movements" }] },
  { title: "Money", items: [
    { label: "Payments", icon: Wallet, to: "/payment" },
    { label: "Payroll", icon: HandCoins, to: "/payroll" },
    { label: "Tax & filing", icon: Scale, to: "/tax" },
  ] },
  { title: "Admin", items: [{ label: "My activity", icon: ClipboardCheck, to: "/audit-log" }, { label: "My payslips", icon: FileText, to: "/payslips" }, { label: "Settings", icon: Settings, to: "/settings" }] },
];
/** Supervisors work from their Reports page (home) and their own settings. */
const supervisorSections: NavSection[] = [
  { title: "Overview", items: [{ label: "Reports", icon: BarChart3, to: "/" }] },
  { title: "Admin", items: [{ label: "Settings", icon: Settings, to: "/settings" }] },
];
/** Pages a Supervisor may open; any other page shows a notice instead of an empty screen. */
const supervisorPaths = new Set(["/", "/settings"]);

/** The sidebar sections for this user, with items they may not open left out. */
function visibleSections(scope: AccessScope): NavSection[] {
  return sectionsFor(scope.user.role)
    .map((section) => ({
      ...section,
      items: section.items.filter(
        (i) =>
          (!i.needsSales || scope.canViewSales) &&
          (!i.needsBranches || scope.canViewBranches) &&
          (!i.feature || isEnabled(i.feature)),
      ),
    }))
    .filter((section) => section.items.length > 0);
}

const sectionsFor = (role: string) =>
  role === "accountant"
    ? accountantSections
    : role === "supervisor"
    ? supervisorSections
    : role === "sales_rep"
    ? repSections
    : role === "storekeeper"
      ? storekeeperSections
      : role === "owner"
        ? ownerSections
        : managerSections;



/**
 * The sidebar preference read once per page load. Every screen renders its own
 * AppShell, so without this each navigation would start expanded and then
 * collapse, which looks like the page reloading.
 */
let sidebarCollapsedPreference: boolean | null = null;

/**
 * Pages render only once the sign-in and profile are loaded. Until then the
 * scope has no role, so a page would show "Access restricted" or empty data for
 * a moment on every refresh. Signed-out visitors go to the sign-in page.
 */
function useSessionReady() {
  const { authStatus, profileStatus, profileError, retryProfile } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (authStatus === "unauthenticated") void navigate({ to: "/login", replace: true });
  }, [authStatus, navigate]);
  if (authStatus === "loading" || (authStatus === "authenticated" && (profileStatus === "idle" || profileStatus === "loading")))
    return { ready: false, gate: <SessionScreen title="Loading your account" detail="Checking your sign-in and role." /> };
  if (authStatus === "unauthenticated")
    return { ready: false, gate: <SessionScreen title="Redirecting to sign in" detail="Sign in to continue." /> };
  if (profileStatus !== "loaded")
    return {
      ready: false,
      gate: <SessionScreen title="We couldn't load your account" detail={profileError ?? "Your profile is not active. Contact the Owner."}
        action={profileStatus === "failed" ? <Button size="sm" onClick={() => void retryProfile()}>Try again</Button> : undefined} />,
    };
  return { ready: true, gate: null };
}

function SessionScreen({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return (
    <div role="status" aria-live="polite" className="grid min-h-screen place-items-center bg-background p-6 text-center text-foreground">
      <div><p className="text-body font-medium">{title}</p><p className="mt-1 text-caption text-muted-foreground">{detail}</p>{action && <div className="mt-4">{action}</div>}</div>
    </div>
  );
}

/** Sidebar position of the last page shown, for the direction the next page slides in from. */
let lastNavIndex: number | null = null;

export function AppShell({
  title,
  subtitle,
  showSubtitle = false,
  headerExtra,
  actions,
  filterBar,
  children,
}: {
  title: string;
  subtitle?: string | undefined;
  /** Show the subtitle under the title in the header (pages redesigned in Phase 2). */
  showSubtitle?: boolean;
  headerExtra?: ReactNode;
  actions?: ReactNode;
  /** The global filter bar (Overview and Reports), shown under the title. */
  filterBar?: ReactNode;
  children: ReactNode;
}) {
  // Screens update on their own when others change things (no manual refresh).
  useLiveUpdates();
  const [moreOpen, setMoreOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsedState] = useState(sidebarCollapsedPreference ?? false);
  // Width and padding glide only when the user toggles, never on page load.
  const [sidebarAnimated, setSidebarAnimated] = useState(false);
  const setSidebarCollapsed = (v: boolean) => {
    setSidebarAnimated(true);
    setSidebarCollapsedState(v);
  };
  const [sidebarPreferenceReady, setSidebarPreferenceReady] = useState(sidebarCollapsedPreference !== null);
  useEffect(() => {
    if (sidebarCollapsedPreference !== null) return;
    try {
      sidebarCollapsedPreference = window.localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) === "true";
    } catch {
      sidebarCollapsedPreference = false;
    }
    setSidebarCollapsedState(sidebarCollapsedPreference);
    setSidebarPreferenceReady(true);
  }, []);
  useEffect(() => {
    if (!sidebarPreferenceReady) return;
    sidebarCollapsedPreference = sidebarCollapsed;
    try {
      window.localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, String(sidebarCollapsed));
    } catch {
      // The sidebar remains usable if local storage is unavailable.
    }
  }, [sidebarCollapsed, sidebarPreferenceReady]);
  const session = useSessionReady();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user: authUser } = useAuth();
  const legacyUserId = useCurrentUserId();
  const userId = authUser?.id ?? legacyUserId;
  const scope = getScopeForUser(authUser ?? null, userId);
  const { data: branches = [] } = useBranches();
  const { data: tenant } = useTenant();
  const branch = branches.find((b) => b.id === scope.user.branchId);
  const { data: photos = {} } = useMemberPhotos(!!authUser);

  // Sidebar highlight slides to the current page (hooks stay above the early return).
  const navRef = useRef<HTMLElement>(null);
  const navPill = useSlidingIndicator(navRef, '[aria-current="page"]', [pathname, sidebarCollapsed], "sidebar");
  const tabBarRef = useRef<HTMLElement>(null);
  const tabLine = useSlidingIndicator(tabBarRef, '[aria-current="page"]', [pathname], "bottom-tabs");
  // Slide direction: the page comes in from below when you move down the sidebar, from above when you move up.
  const navIndex = visibleSections(scope)
    .flatMap((section) => section.items)
    .findIndex((i) => i.to && (i.to === "/" ? pathname === "/" : pathname.startsWith(i.to)));
  const [enterFrom] = useState(() =>
    lastNavIndex === null || navIndex < 0 || navIndex === lastNavIndex ? "" : navIndex > lastNavIndex ? "page-from-below" : "page-from-above",
  );
  useEffect(() => {
    if (navIndex >= 0) lastNavIndex = navIndex;
  }, [navIndex]);
  if (!session.ready) return session.gate;

  const sections = visibleSections(scope);
  const tabs = mobileTabs[scope.user.role] ?? [];
  const tabPaths = new Set<string>(tabs.map((t) => t.to));
  const moreSections = sections
    .map((section) => ({ ...section, items: section.items.filter((i) => !i.to || !tabPaths.has(i.to)) }))
    .filter((section) => section.items.length > 0);
  // The sidebar section holding this page: the breadcrumb above the title.
  const sectionTitle = sections.find((section) =>
    section.items.some((i) => i.to && (i.to === "/" ? pathname === "/" : pathname.startsWith(i.to))),
  )?.title;
  const collapsedLg = sidebarCollapsed;
  const sidebarMotion = sidebarAnimated ? "sidebar-glide" : "";
  const roleName = roleLabel[scope.user.role];

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Inset sidebar: a rounded panel floating on the canvas. Tablet = icon rail; desktop follows the saved preference. */}
      <aside
        aria-label="Main navigation"
        className={`fixed inset-y-3 left-3 z-40 hidden w-16 flex-col rounded-2xl border border-sidebar-border bg-sidebar text-sidebar-foreground shadow-panel md:flex ${collapsedLg ? "" : "lg:w-64"} ${sidebarMotion}`}
      >
        <div className={`flex h-16 shrink-0 items-center gap-2 px-4 ${collapsedLg ? "justify-center px-0" : "justify-center lg:justify-between"}`}>
          <Wordmark compact={collapsedLg} />
          <Button
            variant="ghost"
            size="icon"
            className={`size-8 text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground ${collapsedLg ? "hidden" : "hidden lg:inline-flex"}`}
            onClick={() => setSidebarCollapsed(true)}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose />
          </Button>
        </div>
        <TooltipProvider delayDuration={200}>
          <nav ref={navRef} className="relative flex-1 overflow-y-auto px-2.5 pb-3">
            {/* The current page's highlight slides from the last page's item. */}
            <span aria-hidden="true" className="nav-indicator rounded-lg bg-primary shadow-sm" ref={navPill} />
            {sections.map((section) => (
              <div key={section.title} className="mt-4 first:mt-1">
                <p className={`px-2.5 pb-1 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-sidebar-foreground/55 [font-variant-caps:all-small-caps] ${collapsedLg ? "sr-only" : "sr-only lg:not-sr-only lg:block"}`}>
                  {section.title}
                </p>
                <ul className="space-y-px">
                  {section.items.map((item) => (
                    <li key={item.label}>
                      <SidebarLink item={item} collapsed={collapsedLg} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </TooltipProvider>
        {collapsedLg && (
          <div className="hidden justify-center pb-2 lg:flex">
            <Button variant="ghost" size="icon" className="size-8 text-sidebar-foreground/60 hover:bg-sidebar-accent" onClick={() => setSidebarCollapsed(false)} aria-label="Expand sidebar" title="Expand sidebar">
              <PanelLeftOpen />
            </Button>
          </div>
        )}
        <div className="m-2 rounded-xl border border-sidebar-border bg-background/60 p-2">
          <div className={`flex items-center gap-2.5 ${collapsedLg ? "justify-center" : "justify-center lg:justify-start"}`}>
            <UserAvatar name={scope.user.name ?? "—"} src={photos[userId]} size="sm" />
            <div className={`min-w-0 ${collapsedLg ? "hidden" : "hidden lg:block"}`}>
              <p className="truncate text-label font-semibold leading-tight">{scope.user.name ?? "—"}</p>
              <p className="truncate text-caption text-sidebar-foreground/65">{roleName}{branch?.name && showBranches() ? ` · ${branch.name}` : ""}</p>
            </div>
          </div>
        </div>
      </aside>

      <div className={`md:pl-[5.5rem] ${collapsedLg ? "" : "lg:pl-[17.5rem]"} ${sidebarMotion}`}>
        {/* Header bar on every page: breadcrumb + title on the left, page actions and account on the right; the filter bar below when the page has one. */}
        <header className="sticky top-0 z-30 border-b border-border bg-background px-4 sm:px-6 lg:px-8">
          <div className="flex min-h-16 items-center gap-3 py-2.5">
            <span className="md:hidden"><Wordmark compact /></span>
            <div className="min-w-0 flex-1">
              <nav aria-label="Breadcrumb" className="hidden truncate text-caption text-muted-foreground md:block">
                <span>{tenant?.name || BRAND_NAME}</span>
                {sectionTitle && <><ChevronRight aria-hidden className="mx-1 inline size-3" /><span>{sectionTitle}</span></>}
              </nav>
              <h1 className="truncate text-lg font-semibold leading-tight tracking-tight text-foreground md:text-xl">{title}</h1>
              {showSubtitle && subtitle && <p className="truncate text-caption text-muted-foreground md:text-label">{subtitle}</p>}
            </div>
            {(headerExtra || actions) && <div className="hidden items-center gap-2 lg:flex">{headerExtra}{actions}</div>}
            <div className="flex items-center gap-0.5 border-l border-border pl-2">
              <DemoAccountMenu />
              <ThemeToggle />
              <NotificationBell />
              <AccountMenu
                name={scope.user.name ?? "—"}
                email={scope.user.email ?? ""}
                detail={`${roleName}${branch?.name && showBranches() ? ` · ${branch.name}` : tenant?.name ? ` · ${tenant.name}` : ""}`}
                photo={photos[userId]}
                onSignOut={() => auth.signOut(userId)}
              />
            </div>
          </div>
          <DemoAccountBanner />
          {filterBar && <div className="pb-3">{filterBar}</div>}
        </header>
        <main key={pathname} className={`mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 ${tabs.length ? "pb-28 md:pb-8" : ""}`}>
          {scope.user.role === "supervisor" && !isEnabled("supervisor") ? (
            <RestrictedNotice message="Your role is not used in Giggles ERP. Ask the Owner to change it." />
          ) : scope.user.role === "supervisor" && !supervisorPaths.has(pathname) ? (
            <RestrictedNotice message="Supervisors request and open reports from their Reports page." />
          ) : (
            <>
              {(headerExtra || actions) && <div className="mb-5 flex flex-wrap items-center gap-2 lg:hidden">{headerExtra}{actions}</div>}
              {scope.user.role === "sales_rep" && <OpenVisitBar />}
              <div className={`page-enter ${enterFrom}`}>{children}</div>
            </>
          )}
        </main>
      </div>

      {/* Phones: bottom bar for one-thumb use. */}
      {tabs.length > 0 && (
        <nav
          ref={tabBarRef}
          aria-label="Quick navigation"
          className={`fixed inset-x-0 bottom-0 grid border-t ${moreOpen ? "z-[60]" : "z-30"} border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden`}
          style={{ gridTemplateColumns: `repeat(${tabs.length + (moreSections.length ? 1 : 0)}, minmax(0, 1fr))` }}
        >
          {/* The line over the current tab slides between tabs. */}
          <span ref={tabLine} aria-hidden="true" className="nav-indicator before:absolute before:inset-x-6 before:top-0 before:h-0.5 before:rounded-b-full before:bg-primary" />
          {tabs.map(({ label, icon: Icon, to }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === "/" }}
              className="relative flex min-h-14 flex-col items-center justify-center gap-1 text-caption font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              activeProps={{ className: "!text-primary", "aria-current": "page" }}
            >
              <Icon className="size-5" />
              {label}
            </Link>
          ))}
          {moreSections.length > 0 && (
            <button
              type="button"
              data-more-toggle
              onClick={() => setMoreOpen((open) => !open)}
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              className="flex min-h-14 flex-col items-center justify-center gap-1 text-caption font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <IconMorph on={moreOpen} off={Menu} to={X} className="size-5" />
              {moreOpen ? "Close" : "More"}
            </button>
          )}
        </nav>
      )}
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side="bottom"
          // Opens above the bottom bar, whose More button turns into Close.
          className="bottom-[calc(3.5rem+env(safe-area-inset-bottom))] max-h-[75vh] overflow-y-auto rounded-t-2xl px-4 pb-4 pt-5"
          onPointerDownOutside={(e) => {
            if ((e.target as HTMLElement | null)?.closest("[data-more-toggle]")) e.preventDefault();
          }}
        >
          <SheetHeader className="px-1">
            <SheetTitle>More</SheetTitle>
          </SheetHeader>
          <div className="mt-2 space-y-4">
            {moreSections.map((section) => (
              <div key={section.title}>
                <p className="px-1 pb-1.5 text-caption font-medium text-muted-foreground">{section.title}</p>
                <div className="grid grid-cols-3 gap-2">
                  {section.items.map(({ label, icon: Icon, to }) =>
                    to ? (
                      <Link
                        key={label}
                        to={to}
                        onClick={() => setMoreOpen(false)}
                        activeOptions={{ exact: to === "/" }}
                        className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2 text-center text-caption font-medium text-foreground transition-colors hover:bg-muted"
                        activeProps={{ className: "!border-primary/40 !bg-brand-soft !text-primary" }}
                      >
                        <Icon className="size-5 text-muted-foreground" />
                        <span className="leading-tight">{label}</span>
                      </Link>
                    ) : null,
                  )}
                </div>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** "giggles" wordmark: the turquoise "g" mark, with the name beside it on wide screens. */
function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2" aria-label={BRAND_NAME}>
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-sm font-extrabold text-primary-foreground">g</span>
      <span className={`items-baseline gap-1.5 ${compact ? "hidden" : "hidden lg:flex"}`}>
        <span className="text-[1.05rem] font-extrabold tracking-tight">giggles</span>
        <span className="rounded border border-border px-1 text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">ERP</span>
      </span>
    </span>
  );
}

function SidebarLink({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const { label, icon: Icon, to } = item;
  if (!to) {
    return (
      <button
        type="button"
        onClick={() => toast(`${label} is coming in the next phase`)}
        className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-label font-medium text-sidebar-foreground/75 hover:bg-sidebar-accent"
      >
        <Icon className="size-4 shrink-0" />
        <span className={collapsed ? "sr-only" : "sr-only lg:not-sr-only"}>{label}</span>
      </button>
    );
  }
  const link = (
    <Link
      to={to}
      activeOptions={{ exact: to === "/" }}
      className={`nav-nudge relative flex h-9 items-center gap-2.5 rounded-lg text-label font-medium text-sidebar-foreground/75 transition-colors duration-150 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring ${collapsed ? "justify-center px-0" : "justify-center px-0 lg:justify-start lg:px-2.5"}`}
      activeProps={{ className: "!bg-transparent !text-primary-foreground", "aria-current": "page" }}
    >
      <Icon className="size-4 shrink-0" />
      <span className={collapsed ? "sr-only" : "sr-only lg:not-sr-only lg:truncate"}>{label}</span>
    </Link>
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right" className={collapsed ? "" : "lg:hidden"}>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Profile, settings and sign out: top right, as in most SaaS products. */
function AccountMenu({ name, email, detail, photo, onSignOut }: {
  name: string;
  email: string;
  detail: string;
  photo: string | null | undefined;
  onSignOut: () => void;
}) {
  const [confirmOut, setConfirmOut] = useState(false);
  const navigate = useNavigate();
  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Account menu"
          className="ml-1 flex items-center gap-2 rounded-full p-0.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:rounded-md lg:py-1 lg:pl-1 lg:pr-2"
        >
          <UserAvatar name={name} src={photo} size="sm" />
          <span className="hidden max-w-[10rem] truncate text-label font-medium lg:block">{name}</span>
          <ChevronDown className="hidden size-3.5 text-muted-foreground lg:block" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <div className="flex items-center gap-3 px-2.5 py-2">
          <UserAvatar name={name} src={photo} />
          <div className="min-w-0">
            <p className="truncate text-label font-semibold">{name}</p>
            <p className="truncate text-caption text-muted-foreground">{email}</p>
            <p className="truncate text-caption text-muted-foreground">{detail}</p>
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/settings"><Settings className="size-4" />Settings</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:bg-danger-soft focus:text-destructive" onSelect={() => window.setTimeout(() => setConfirmOut(true), 0)}>
          <LogOut className="size-4" />Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <ConfirmDialog
      open={confirmOut}
      onOpenChange={setConfirmOut}
      title="Sign out?"
      description={`You'll need your email and password to get back into ${BRAND_NAME} on this device.`}
      confirmLabel="Sign out"
      tone="primary"
      onConfirm={() => {
        onSignOut();
        void navigate({ to: "/login" });
      }}
    />
    </>
  );
}

/** Light / dark / system switch in the top bar (remembered on this device). */
export function ThemeToggle() {
  const { choice, isDark } = useTheme();
  const trigger = useRef<HTMLButtonElement>(null);
  // The new theme opens as a circle from the toggle button.
  const choose = (value: ThemeChoice) => {
    const r = trigger.current?.getBoundingClientRect();
    setThemeAnimated(value, r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : undefined);
  };
  const options: { value: ThemeChoice; label: string; icon: LucideIcon }[] = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={trigger} variant="ghost" size="icon" aria-label="Change theme" title="Theme" className="overflow-hidden">
          <IconMorph on={isDark} off={Sun} to={Moon} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        {options.map(({ value, label, icon: Icon }) => (
          <DropdownMenuItem key={value} onClick={() => choose(value)}>
            <Icon className="size-4" />
            {label}
            {choice === value && <Check className="ml-auto size-4 text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Renders children only when the current role may use the module; the page itself never mounts otherwise. */
export function RoleGate({
  allow,
  title,
  message,
  children,
}: {
  allow: (scope: AccessScope) => boolean;
  title: string;
  message: string;
  children: ReactNode;
}) {
  const { user: authUser } = useAuth();
  const legacyUserId = useCurrentUserId();
  const userId = authUser?.id ?? legacyUserId;
  const scope = getScopeForUser(authUser ?? null, userId);
  const session = useSessionReady();
  // Decide access only once the role is known, never from the empty pre-load scope.
  if (!session.ready) return session.gate;
  if (!allow(scope))
    return (
      <AppShell title={title}>
        <RestrictedNotice message={message} />
      </AppShell>
    );
  return <>{children}</>;
}

export function RestrictedNotice({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-border bg-card px-6 py-12 text-center shadow-panel">
      <p className="text-body font-medium">Access restricted</p>
      <p className="mt-1 text-caption text-muted-foreground">{message}</p>
    </div>
  );
}
