"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BarChart3, Bot, Building2, FileText, Flag, Inbox, KeyRound, LayoutDashboard, LayoutGrid, Menu, Settings, Swords, X } from "lucide-react";
import { Logo } from "./ui";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/overview", label: "Overview", icon: LayoutGrid },
  { href: "/dashboards", label: "Dashboards", icon: LayoutDashboard },
  { href: "/inbox", label: "Review inbox", icon: Inbox },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/clients", label: "Clients", icon: Building2 },
  { href: "/automation", label: "Automation", icon: Bot, staff: true },
  { href: "/flags", label: "Suspected fakes", icon: Flag, staff: true },
  { href: "/competitors", label: "Competitors", icon: Swords },
  { href: "/reports", label: "Reports", icon: FileText },
  { href: "/admin/logins", label: "Client logins", icon: KeyRound, staff: true },
  { href: "/settings", label: "Settings", icon: Settings, staff: true },
];

export function Sidebar({ isClient, counts }: { isClient: boolean; counts: { inbox: number; flags: number } }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const items = NAV.filter((n) => !(isClient && n.staff));
  const nav = (
    <nav className="flex flex-col gap-1">
      {items.map(({ href, label, icon: Icon }) => {
        const active = path === href || path.startsWith(href + "/");
        const count = href === "/inbox" ? counts.inbox : href === "/flags" ? counts.flags : 0;
        return (
          <Link
            key={href}
            href={href}
            onClick={() => setOpen(false)}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
              active ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
            )}
          >
            <Icon size={17} />
            <span className="flex-1">{label}</span>
            {count > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-[11px] font-semibold text-white">{count}</span>}
          </Link>
        );
      })}
    </nav>
  );
  return (
    <>
      <div className="no-print flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3 lg:hidden dark:border-zinc-800 dark:bg-zinc-900">
        <Logo />
        <button className="btn" onClick={() => setOpen(!open)} aria-label="Menu">
          {open ? <X size={16} /> : <Menu size={16} />}
        </button>
      </div>
      {open && <div className="no-print border-b border-zinc-200 bg-white p-3 lg:hidden dark:border-zinc-800 dark:bg-zinc-900">{nav}</div>}
      <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-6 border-r border-zinc-200 bg-white p-4 lg:flex dark:border-zinc-800 dark:bg-zinc-900">
        <Logo className="px-2 pt-1" />
        {nav}
        <div className="mt-auto px-2 text-[11px] text-zinc-400">TronX Ai Smart Consultancy · Hyderabad</div>
      </aside>
    </>
  );
}
