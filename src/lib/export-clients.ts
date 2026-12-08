import writeExcelFile from "write-excel-file/node";
import { db } from "./db";
import { appUrl } from "./env";
import { mapsLink, resourceId } from "./gbp/types";
import { createClientLogin } from "./onboarding";
import { generatePassword, hashPassword } from "./passwords";
import { fmtDate } from "./utils";

export const EXPORT_HEADERS = [
  "Client",
  "Category",
  "Address",
  "GBP Account ID",
  "Location ID / Business ID",
  "Place ID",
  "Maps link",
  "Portal URL",
  "Login URL",
  "Login email",
  "Password",
  "Contact email",
  "Auto-reply status",
  "Last sync",
  "Total reviews",
  "Avg rating",
  "Unreplied count",
] as const;

export const PASSWORD_HIDDEN = "set — reset to view";

export interface ExportOptions {
  /** Create a login for every client that has none (password shown in this export only). */
  createMissing?: boolean;
  /** Reset every client login's password (shown in this export only). */
  resetAll?: boolean;
  /** Plaintext passwords already handed out (login → password), e.g. from the previous private sheet. Never stored. */
  knownPasswords?: Map<string, string>;
}

/**
 * One row per client location (a client with no location still gets one row).
 * Passwords appear ONLY for logins created or reset during this export;
 * everything else says "set — reset to view" (we only store bcrypt hashes).
 */
export async function buildExportRows(agencyId: string, opts: ExportOptions = {}) {
  const clients = await db.client.findMany({
    where: { agencyId, status: { not: "MERGED" } },
    orderBy: { name: "asc" },
    include: { locations: { orderBy: { title: "asc" }, include: { rule: true } }, users: { where: { role: "CLIENT" }, orderBy: { createdAt: "asc" } } },
  });
  // Members of brand groups: their logins/rows stay per original location.
  const members = await db.client.findMany({ where: { agencyId, status: "MERGED" }, include: { users: { where: { role: "CLIENT" }, orderBy: { createdAt: "asc" } } } });
  const memberById = new Map(members.map((m) => [m.id, m]));
  const stats = await db.review.groupBy({
    by: ["locationId"],
    where: { location: { client: { agencyId } } },
    _count: { _all: true },
    _avg: { rating: true },
  });
  const unrep = await db.review.groupBy({ by: ["locationId"], where: { replyStatus: { not: "POSTED" }, location: { client: { agencyId } } }, _count: { _all: true } });
  const statByLoc = new Map(stats.map((x) => [x.locationId, x]));
  const unrepByLoc = new Map(unrep.map((x) => [x.locationId, x._count._all]));
  const shown = new Map<string, string>(); // userId → plaintext for this export only
  const rows: string[][] = [];
  type U = { id: string; email: string; passwordHash: string | null };
  const memo = new Map<string, U[]>();
  const resolveUsers = async (c: { id: string; name: string; slug: string }, existing: U[]) => {
    if (memo.has(c.id)) return memo.get(c.id)!;
    let users: U[] = existing;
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
    memo.set(c.id, users);
    return users;
  };
  const pwFor = (login: U | undefined) =>
    login ? (shown.get(login.id) ?? (login.passwordHash ? (opts.knownPasswords?.get(login.email) ?? PASSWORD_HIDDEN) : "no password — reset to set one")) : "";
  for (const c of clients) {
    const ownUsers = c.isGroup && !c.users.length ? [] : await resolveUsers(c, c.users);
    const portal = `${appUrl()}/p/${c.slug}`;
    const locs = c.locations.length ? c.locations : [null];
    for (const l of locs) {
      const member = l?.homeClientId ? memberById.get(l.homeClientId) : undefined;
      const users = member ? await resolveUsers(member, member.users) : ownUsers;
      const login = users[0];
      const password = pwFor(login);
      const name = member ? `${c.name} — ${member.name}` : c.name;
      rows.push([
        c.status === "DISABLED" ? `${name} (disabled)` : name,
        c.category,
        l?.address ?? "",
        l ? resourceId(l.googleAccountName) : "",
        l ? resourceId(l.googleLocationName) : "",
        l?.placeId ?? "",
        l ? mapsLink(l) : "",
        portal,
        `${portal}/login`,
        login?.email ?? "",
        password,
        member?.contactEmail || c.contactEmail || "needs email",
        !l ? "no location" : l.rule?.autoReply ? `ON (${l.rule.autoPostRatings}★)` : "OFF",
        l?.lastSyncedAt ? fmtDate(l.lastSyncedAt, true) : "never",
        l ? String(statByLoc.get(l.id)?._count._all ?? 0) : "",
        l ? (statByLoc.get(l.id)?._avg.rating ? statByLoc.get(l.id)!._avg.rating!.toFixed(2) : "") : "",
        l ? String(unrepByLoc.get(l.id) ?? 0) : "",
      ]);
    }
  }
  return rows;
}

export async function buildClientsExport(agencyId: string, opts: ExportOptions = {}): Promise<Buffer> {
  const rows = await buildExportRows(agencyId, opts);
  const header = EXPORT_HEADERS.map((h) => ({ value: h, fontWeight: "bold" as const, backgroundColor: "#E5E7EB" }));
  const data = [header, ...rows.map((r) => r.map((v) => ({ value: v, type: String })))];
  const widths = [34, 22, 44, 22, 24, 30, 40, 44, 50, 36, 24, 30, 16, 20, 14, 12, 14];
  const bold = (value: string) => ({ value, fontWeight: "bold" as const });
  const adminRows = [
    [bold("Agency admin"), bold("")],
    [{ value: "Admin login URL", type: String }, { value: `${appUrl()}/login`, type: String }],
    [{ value: "Admin login ID", type: String }, { value: process.env.ADMIN_LOGIN_EMAIL || "admin@tronx-orm", type: String }],
    [{ value: "Admin password", type: String }, { value: "Kept privately on the box (not in this sheet). Owner can also sign in with Google (tronx.agency@gmail.com).", type: String }],
    [{ value: "Client portals", type: String }, { value: `Each client signs in at its own portal: ${appUrl()}/p/<client>/login (see “Portal URL”). A client login only works on its own portal. ${appUrl()}/login also still works.`, type: String }],
    [{ value: "Note", type: String }, { value: "Client passwords appear only for logins created or reset in this export; otherwise “set — reset to view”.", type: String }],
  ];
  return (await writeExcelFile(
    [
      { sheet: "Clients & logins", data, columns: widths.map((width) => ({ width })), stickyRowsCount: 1 },
      { sheet: "Agency admin", data: adminRows, columns: [{ width: 22 }, { width: 110 }] },
    ],
  ).toBuffer()) as Buffer;
}
