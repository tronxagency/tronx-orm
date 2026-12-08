import { LogOut } from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { ThemeToggle } from "@/components/theme";
import { db } from "@/lib/db";
import { clientScope, requireUser } from "@/lib/session";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "../actions";
import { exitViewAsAction } from "../admin-actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  // Clients only ever use their own portal (/p/<slug>); the agency app is staff-only.
  if (user.role === "CLIENT") redirect(user.client ? `/p/${user.client.slug}` : "/login");
  const scope = { location: { client: clientScope(user) } };
  const [inbox, flags] = await Promise.all([
    db.review.count({ where: { ...scope, replyStatus: { in: ["PENDING_APPROVAL", "NONE", "FAILED"] } } }),
    db.review.count({ where: { ...scope, flagStatus: "SUSPECTED" } }),
  ]);
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <Sidebar isClient={user.role === "CLIENT"} counts={{ inbox: user.role === "CLIENT" ? 0 : inbox, flags }} />
      <div className="flex min-w-0 flex-1 flex-col">
        {user.viewingAs && (
          <form action={exitViewAsAction} className="no-print flex items-center justify-center gap-3 bg-brand-600 px-4 py-1.5 text-xs font-medium text-white">
            <span>Viewing as client: {user.client?.name} (read-only, exactly what they see)</span>
            <button className="rounded bg-white/20 px-2 py-0.5 hover:bg-white/30">Exit client view</button>
          </form>
        )}
        <header className="no-print flex items-center justify-end gap-2 border-b border-zinc-200 bg-white/70 px-4 py-2 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/70">
          <span className="mr-auto truncate text-sm text-zinc-500">
            {user.agency.name}
            {user.role === "CLIENT" && user.client ? ` · ${user.client.name}` : ""}
          </span>
          <span className="hidden text-sm sm:inline">{user.name ?? user.email}</span>
          <Link href="/account" className="btn text-xs">Account</Link>
          <span className="badge bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{user.role.toLowerCase()}</span>
          <ThemeToggle />
          <form action={signOutAction}>
            <button className="btn" aria-label="Sign out">
              <LogOut size={16} />
            </button>
          </form>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
