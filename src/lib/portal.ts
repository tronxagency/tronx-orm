import { notFound, redirect } from "next/navigation";
import { db } from "./db";
import { currentUser, canEdit, type CurrentUser } from "./session";

export const portalPath = (slug: string) => `/p/${slug}`;

export async function portalUrl(slug: string) {
  const { appUrl } = await import("./env");
  return `${appUrl()}${portalPath(slug)}`;
}

/** Find the portal client for a slug; member slugs of a brand group resolve to the group. */
export async function findPortalClient(slug: string) {
  const c = await db.client.findFirst({ where: { slug: slug.toLowerCase() } });
  if (!c) return null;
  if (c.mergedIntoId) {
    const g = await db.client.findUnique({ where: { id: c.mergedIntoId } });
    return g ? { client: g, redirectFrom: c.slug } : null;
  }
  return { client: c, redirectFrom: null as string | null };
}

export type PortalAccess = { user: CurrentUser; client: NonNullable<Awaited<ReturnType<typeof findPortalClient>>>["client"]; staff: boolean };

/**
 * Guard for every /p/<slug> page.
 * - not signed in → branded login of that portal (unknown slug → 404)
 * - CLIENT on another slug → redirected to their own portal (never sees the other one)
 * - staff → any portal of their agency, read-only ("view as client")
 */
export async function requirePortal(slug: string, sub = ""): Promise<PortalAccess> {
  const user = await currentUser();
  const found = await findPortalClient(slug);
  if (!user) {
    if (!found) notFound();
    redirect(`${portalPath(found.client.slug)}/login`);
  }
  if (user.role === "CLIENT") {
    const own = user.client;
    if (!own) redirect("/login");
    if (!found || found.client.id !== own.id) redirect(`${portalPath(own.slug)}${sub}`);
    if (found.redirectFrom) redirect(`${portalPath(own.slug)}${sub}`);
    return { user, client: found.client, staff: false };
  }
  if (!found || found.client.agencyId !== user.agencyId) notFound();
  if (found.redirectFrom) redirect(`${portalPath(found.client.slug)}${sub}`);
  return { user, client: found.client, staff: canEdit(user) || user.role === "VIEWER" };
}

/** API/action variant: returns null instead of redirecting. */
export async function portalAccess(clientId: string) {
  const user = await currentUser();
  if (!user) return null;
  const client = await db.client.findUnique({ where: { id: clientId } });
  if (!client || client.agencyId !== user.agencyId) return null;
  if (user.role === "CLIENT" && user.clientId !== client.id) return null;
  return { user, client, staff: user.role !== "CLIENT" };
}
