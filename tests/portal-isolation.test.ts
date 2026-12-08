import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const DB_FILE = `/tmp/tronx-orm-portal-${process.pid}.db`;
process.env.DATABASE_URL = `file:${DB_FILE}`;
process.env.TOKEN_ENCRYPTION_KEY = "b".repeat(64);
process.env.AUTH_URL = "https://portal.test";

// The signed-in user is controlled by the test.
let signedIn: unknown = null;
vi.mock("../src/lib/session", () => ({
  currentUser: async () => signedIn,
  canEdit: (u: { role: string }) => u.role === "OWNER" || u.role === "MANAGER",
}));

type Db = typeof import("../src/lib/db").db;
let db: Db;
let portal: typeof import("../src/lib/portal");
let groups: typeof import("../src/lib/groups");
let data: typeof import("../src/lib/portal-data");
let exporter: typeof import("../src/lib/export-clients");

beforeAll(async () => {
  execSync("npx prisma db push", { env: { ...process.env, DATABASE_URL: `file:${DB_FILE}` }, stdio: "ignore" });
  db = (await import("../src/lib/db")).db;
  portal = await import("../src/lib/portal");
  groups = await import("../src/lib/groups");
  data = await import("../src/lib/portal-data");
  exporter = await import("../src/lib/export-clients");
});
afterAll(async () => {
  await db?.$disconnect();
  rmSync(DB_FILE, { force: true });
});

const redirectTarget = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    const d = String((e as { digest?: string }).digest ?? (e as Error).message);
    if (d.includes("NEXT_HTTP_ERROR_FALLBACK;404") || d.includes("NEXT_NOT_FOUND")) return "404";
    return d.split(";")[2] ?? d; // NEXT_REDIRECT;replace;<url>;307;
  }
};

async function seed() {
  await db.user.deleteMany({});
  await db.agency.deleteMany({});
  const agency = await db.agency.create({ data: { name: "TRONX", slug: `a${Math.random()}` } });
  const mk = async (name: string, slug: string) => {
    const c = await db.client.create({ data: { agencyId: agency.id, name, slug } });
    const l = await db.location.create({ data: { clientId: c.id, googleAccountName: "accounts/1", googleLocationName: `locations/${slug}`, title: name } });
    await db.review.create({ data: { locationId: l.id, googleReviewName: `r-${slug}`, reviewerName: "G", rating: 5, comment: "Great food and staff", createTime: new Date(), updateTime: new Date() } });
    const u = await db.user.create({ data: { email: `${slug}@tronx-orm`, role: "CLIENT", agencyId: agency.id, clientId: c.id, passwordHash: "x" } });
    return { c, l, u };
  };
  const a = await mk("Oktober - The Brewery", "oktober");
  const b = await mk("CMR Family Mall · Hyderabad", "cmr-hyd");
  const b2 = await mk("CMR Family Mall · Warangal", "cmr-wgl");
  const owner = await db.user.create({ data: { email: `o${Math.random()}@x.com`, role: "OWNER", agencyId: agency.id } });
  return { agency, a, b, b2, owner };
}
const asClient = async (userId: string) => {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { client: true, agency: true } });
  if (u.client?.mergedIntoId) {
    const g = await db.client.findUniqueOrThrow({ where: { id: u.client.mergedIntoId } });
    return { ...u, clientId: g.id, client: g, viewingAs: false };
  }
  return { ...u, viewingAs: false };
};

describe("portal tenant isolation", () => {
  it("a client never reaches another slug (URL tampering) and APIs refuse other tenants", async () => {
    const { a, b, owner } = await seed();
    signedIn = null;
    expect(await redirectTarget(portal.requirePortal("oktober"))).toBe("/p/oktober/login");
    expect(await redirectTarget(portal.requirePortal("does-not-exist"))).toBe("404");

    signedIn = await asClient(a.u.id);
    expect(await redirectTarget(portal.requirePortal("oktober"))).toBe("ok");
    expect(await redirectTarget(portal.requirePortal("cmr-hyd"))).toBe("/p/oktober");
    expect(await redirectTarget(portal.requirePortal("cmr-hyd", "/reviews"))).toBe("/p/oktober/reviews");
    expect(await redirectTarget(portal.requirePortal("nope"))).toBe("/p/oktober");
    expect(await portal.portalAccess(b.c.id)).toBeNull();
    expect(await portal.portalAccess(a.c.id)).not.toBeNull();

    signedIn = { ...(await db.user.findUniqueOrThrow({ where: { id: owner.id }, include: { client: true, agency: true } })), viewingAs: false };
    expect(await redirectTarget(portal.requirePortal("cmr-hyd"))).toBe("ok");
    expect((await portal.portalAccess(b.c.id))?.staff).toBe(true);
    // staff of another agency cannot open it
    const other = await db.agency.create({ data: { name: "X", slug: `x${Math.random()}` } });
    signedIn = { id: "z", role: "OWNER", agencyId: other.id, clientId: null, client: null, viewingAs: false };
    expect(await redirectTarget(portal.requirePortal("cmr-hyd"))).toBe("404");
  });

  it("brand grouping is reversible and member logins resolve to the group portal", async () => {
    const { agency, a, b, b2 } = await seed();
    const g = await groups.groupClients(agency.id, [b.c.id, b2.c.id], "CMR Family Mall");
    expect(g.slug).toBe("cmr-family-mall");
    const locs = await db.location.findMany({ where: { clientId: g.id } });
    expect(locs.map((l) => l.homeClientId).sort()).toEqual([b.c.id, b2.c.id].sort());
    expect((await db.client.findUniqueOrThrow({ where: { id: b.c.id } })).status).toBe("MERGED");
    expect((await db.client.findUniqueOrThrow({ where: { id: g.id } })).category).toBe("Shopping Mall");

    signedIn = await asClient(b.u.id);
    expect(await redirectTarget(portal.requirePortal("cmr-family-mall"))).toBe("ok");
    expect(await redirectTarget(portal.requirePortal("cmr-hyd"))).toBe("/p/cmr-family-mall"); // member slug → group
    expect(await redirectTarget(portal.requirePortal("oktober"))).toBe("/p/cmr-family-mall");
    const d = await data.portalDashboard(g.id, "Shopping Mall");
    expect(d.locations).toHaveLength(2);
    expect(d.total).toBe(2);
    const one = await data.portalDashboard(g.id, "Shopping Mall", locs[0].id);
    expect(one.total).toBe(1);
    // a location id from another tenant is ignored (falls back to own locations only)
    const tampered = await data.portalDashboard(g.id, "Shopping Mall", a.l.id);
    expect(tampered.location).toBeNull();
    expect(tampered.total).toBe(2);

    const rows = await exporter.buildExportRows(agency.id);
    const col = (h: string) => (exporter.EXPORT_HEADERS as readonly string[]).indexOf(h);
    const cmrRows = rows.filter((r) => r[col("Client")].startsWith("CMR Family Mall —"));
    expect(cmrRows).toHaveLength(2);
    expect(cmrRows.map((r) => r[col("Login email")]).sort()).toEqual(["cmr-hyd@tronx-orm", "cmr-wgl@tronx-orm"]);
    expect(cmrRows.every((r) => r[col("Portal URL")] === "https://portal.test/p/cmr-family-mall")).toBe(true);

    await groups.ungroup(agency.id, g.id);
    expect(await db.client.findUnique({ where: { id: g.id } })).toBeNull();
    expect((await db.location.findUniqueOrThrow({ where: { id: b.l.id } })).clientId).toBe(b.c.id);
    expect((await db.client.findUniqueOrThrow({ where: { id: b.c.id } })).status).toBe("ACTIVE");
    expect(await db.review.count({ where: { location: { clientId: b.c.id } } })).toBe(1);
    signedIn = await asClient(b.u.id);
    expect(await redirectTarget(portal.requirePortal("cmr-hyd"))).toBe("ok");
  });
});
