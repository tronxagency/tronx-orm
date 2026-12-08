import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "./db";

export type Role = "OWNER" | "MANAGER" | "VIEWER" | "CLIENT";
export const VIEW_AS_COOKIE = "tronx_view_as";

/** The signed-in person, ignoring "view as client". */
export async function realUser() {
  const session = await auth();
  const id = (session?.user as { id?: string } | undefined)?.id;
  if (!id) return null;
  const user = await db.user.findUnique({ where: { id }, include: { agency: true, client: true } });
  if (!user || user.disabled || user.client?.status === "DISABLED") return null;
  // Logins of clients that were grouped into a brand resolve to the group (reversible).
  if (user.client?.mergedIntoId) {
    const group = await db.client.findUnique({ where: { id: user.client.mergedIntoId } });
    if (!group || group.status === "DISABLED") return null;
    return { ...user, clientId: group.id, client: group };
  }
  return user;
}

/**
 * The effective user. Owners/managers who started "view as client" get that
 * client's login user instead, so every page, query and action is scoped (and
 * read-only) exactly as the client would see it.
 */
export async function currentUser() {
  const user = await realUser();
  if (!user) return null;
  if (canEdit(user)) {
    const clientId = (await cookies()).get(VIEW_AS_COOKIE)?.value;
    if (clientId) {
      const cu = await db.user.findFirst({
        where: { clientId, role: "CLIENT", agencyId: user.agencyId },
        orderBy: { createdAt: "asc" },
        include: { agency: true, client: true },
      });
      if (cu) return { ...cu, viewingAs: true, realUserId: user.id };
    }
  }
  return { ...user, viewingAs: false, realUserId: user.id };
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof currentUser>>>;

export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireEditor() {
  const user = await requireUser();
  if (!canEdit(user)) throw new Error("You have read-only access.");
  return user;
}

/** Owner/manager acting as themselves (not while viewing as a client). */
export async function requireStaff() {
  const user = await realUser();
  if (!user) redirect("/login");
  if (!canEdit(user)) throw new Error("Only owners and managers can do this.");
  return user;
}

export function canEdit(user: { role: string }) {
  return user.role === "OWNER" || user.role === "MANAGER";
}

/** Prisma where-clause for clients this user may see. */
export function clientScope(user: { role: string; clientId: string | null; agencyId: string }) {
  return user.role === "CLIENT" ? { id: user.clientId ?? "__none__" } : { agencyId: user.agencyId };
}

export async function visibleClients(user: CurrentUser) {
  return db.client.findMany({
    where: clientScope(user),
    orderBy: { name: "asc" },
    include: { locations: { orderBy: { title: "asc" } } },
  });
}
