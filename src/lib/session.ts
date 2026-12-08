import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "./db";

export type Role = "OWNER" | "MANAGER" | "VIEWER" | "CLIENT";

export async function currentUser() {
  const session = await auth();
  const id = (session?.user as { id?: string } | undefined)?.id;
  if (!id) return null;
  return db.user.findUnique({ where: { id }, include: { agency: true, client: true } });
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

export function canEdit(user: { role: string }) {
  return user.role === "OWNER" || user.role === "MANAGER";
}

/** Prisma where-clause for clients this user may see. */
export function clientScope(user: CurrentUser) {
  return user.role === "CLIENT" ? { id: user.clientId ?? "__none__" } : { agencyId: user.agencyId };
}

export async function visibleClients(user: CurrentUser) {
  return db.client.findMany({
    where: clientScope(user),
    orderBy: { name: "asc" },
    include: { locations: { orderBy: { title: "asc" } } },
  });
}
