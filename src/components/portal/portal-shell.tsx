import Link from "next/link";
import { Suspense } from "react";
import { LogOut } from "lucide-react";
import { ThemeToggle } from "@/components/theme";
import { portalSignOutAction } from "@/app/portal-actions";
import type { PortalAccess } from "@/lib/portal";
import { ClientAvatar } from "./avatar";
import { LocationSwitcher } from "./location-switcher";

const TABS = [
  { key: "overview", label: "Overview", href: "" },
  { key: "reviews", label: "Reviews", href: "/reviews" },
  { key: "negative", label: "Negative & Flagged", href: "/negative" },
  { key: "insights", label: "Insights", href: "/insights" },
  { key: "rankings", label: "Rankings & Competitors", href: "/rankings" },
  { key: "automation", label: "Automation", href: "/automation" },
  { key: "report", label: "Monthly report", href: "/report" },
  { key: "account", label: "Account & Terms", href: "/account" },
] as const;

export function PortalShell({
  access,
  tab,
  locations,
  loc,
  alerts,
  children,
}: {
  alerts?: number;
  access: PortalAccess;
  tab: (typeof TABS)[number]["key"];
  locations?: { id: string; title: string; address: string | null }[];
  loc?: string;
  children: React.ReactNode;
}) {
  const { client, staff, user } = access;
  const base = `/p/${client.slug}`;
  const q = loc ? `?loc=${loc}` : "";
  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950" style={{ ["--brand" as string]: client.color }}>
      {staff && (
        <div className="no-print flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-1.5 text-center text-xs font-medium text-white" style={{ background: client.color }}>
          <span>Agency view of {client.name}’s portal (read-only, exactly what the client sees)</span>
          <Link href={`/admin/clients/${client.id}`} className="rounded bg-white/20 px-2 py-0.5 hover:bg-white/30">Back to admin</Link>
        </div>
      )}
      <header className="no-print border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <ClientAvatar name={client.name} color={client.color} logoUrl={client.logoUrl} size={40} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold sm:text-lg">{client.name}</h1>
            <p className="truncate text-xs text-zinc-500">{client.category} · Google reviews progress · managed by TRONX</p>
          </div>
          <ThemeToggle />
          {!staff && (
            <form action={portalSignOutAction}>
              <input type="hidden" name="portal" value={client.slug} />
              <button className="btn" aria-label="Sign out" title={`Sign out ${user.email}`}>
                <LogOut size={16} />
              </button>
            </form>
          )}
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 sm:px-4">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`${base}${t.href}${t.key === "account" || t.key === "automation" ? "" : q}`}
              className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tab === t.key ? "font-semibold" : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"}`}
              style={tab === t.key ? { borderColor: client.color, color: client.color } : undefined}
            >
              {t.label}
              {t.key === "negative" && alerts ? <span className="ml-1.5 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">{alerts}</span> : null}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl space-y-4 p-4 sm:p-6">
        {locations && locations.length > 1 && (
          <div className="no-print flex flex-wrap items-center gap-2">
            <span className="text-sm text-zinc-500">Location</span>
            <Suspense>
              <LocationSwitcher locations={locations} value={loc ?? ""} />
            </Suspense>
          </div>
        )}
        {children}
      </main>
      <footer className="no-print space-y-1 py-6 text-center text-xs text-zinc-400">
        <p>Powered by TronX ORM · data from Google Business Profile</p>
        <p>
          <Link href={`${base}/account#terms`} className="hover:underline">Portal Terms</Link> · <Link href={`${base}/account#review-policy`} className="hover:underline">Review Reply Guidelines</Link> ·{" "}
          <Link href={`${base}/account#automation-consent`} className="hover:underline">Automation Consent</Link> · <Link href={`${base}/account#privacy`} className="hover:underline">Data Privacy</Link>
        </p>
      </footer>
    </div>
  );
}
