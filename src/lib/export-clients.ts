import writeExcelFile from "write-excel-file/node";
import { db } from "./db";
import { appUrl } from "./env";
import { mapsLink, resourceId } from "./gbp/types";
import { createClientLogin } from "./onboarding";
import { generatePassword, hashPassword } from "./passwords";
import { fmtDate } from "./utils";

export const EXPORT_HEADERS = [
  "Client",
  "Address",
  "GBP Account ID",
  "Location ID / Business ID",
  "Place ID",
  "Maps link",
  "Login URL",
  "Login email",
  "Password",
  "Contact email",
  "Auto-reply status",
  "Last sync",
] as const;

export const PASSWORD_HIDDEN = "set — reset to view";

export interface ExportOptions {
  /** Create a login for every client that has none (password shown in this export only). */
  createMissing?: boolean;
  /** Reset every client login's password (shown in this export only). */
  resetAll?: boolean;
}

/**
 * One row per client location (a client with no location still gets one row).
 * Passwords appear ONLY for logins created or reset during this export;
 * everything else says "set — reset to view" (we only store bcrypt hashes).
 */
export async function buildExportRows(agencyId: string, opts: ExportOptions = {}) {
  const clients = await db.client.findMany({
    where: { agencyId },
    orderBy: { name: "asc" },
    include: { locations: { orderBy: { title: "asc" }, include: { rule: true } }, users: { where: { role: "CLIENT" }, orderBy: { createdAt: "asc" } } },
  });
  const shown = new Map<string, string>(); // userId → plaintext for this export only
  const rows: string[][] = [];
  for (const c of clients) {
    let users: { id: string; email: string; passwordHash: string | null }[] = c.users;
    if (!users.length && opts.createMissing) {
      const created = await createClientLogin({ agencyId }, c);
      shown.set(created.userId, created.password);
      users = [{ id: created.userId, email: created.login, passwordHash: "x" }];
    } else if (opts.resetAll) {
      for (const u of users) {
        const pw = generatePassword();
        await db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(pw), passwordChangedAt: new Date(), failedAttempts: 0, lockedUntil: null } });
        shown.set(u.id, pw);
      }
    }
    const login = users[0];
    const password = login ? (shown.get(login.id) ?? (login.passwordHash ? PASSWORD_HIDDEN : "no password — reset to set one")) : "";
    const locs = c.locations.length ? c.locations : [null];
    for (const l of locs) {
      rows.push([
        c.status === "DISABLED" ? `${c.name} (disabled)` : c.name,
        l?.address ?? "",
        l ? resourceId(l.googleAccountName) : "",
        l ? resourceId(l.googleLocationName) : "",
        l?.placeId ?? "",
        l ? mapsLink(l) : "",
        `${appUrl()}/login`,
        login?.email ?? "",
        password,
        c.contactEmail ?? "",
        !l ? "no location" : l.rule?.autoReply ? `ON (${l.rule.autoPostRatings}★)` : "OFF",
        l?.lastSyncedAt ? fmtDate(l.lastSyncedAt, true) : "never",
      ]);
    }
  }
  return rows;
}

export async function buildClientsExport(agencyId: string, opts: ExportOptions = {}): Promise<Buffer> {
  const rows = await buildExportRows(agencyId, opts);
  const header = EXPORT_HEADERS.map((h) => ({ value: h, fontWeight: "bold" as const, backgroundColor: "#E5E7EB" }));
  const data = [header, ...rows.map((r) => r.map((v) => ({ value: v, type: String })))];
  const widths = [30, 44, 22, 24, 30, 40, 34, 30, 24, 30, 16, 20];
  return (await writeExcelFile(data, { columns: widths.map((width) => ({ width })), stickyRowsCount: 1, sheet: "Clients & logins" }).toBuffer()) as Buffer;
}
