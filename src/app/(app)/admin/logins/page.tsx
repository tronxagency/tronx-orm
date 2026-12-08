import { redirect } from "next/navigation";
import { AdminLogins } from "@/components/admin-logins";
import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { isLocked } from "@/lib/passwords";
import { canEdit, requireUser } from "@/lib/session";

export const metadata = { title: "Client logins" };

export default async function LoginsPage({ searchParams }: PageProps<"/admin/logins">) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!canEdit(user) || user.viewingAs) redirect("/overview");
  const [clients, users] = await Promise.all([
    db.client.findMany({ where: { agencyId: user.agencyId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.user.findMany({ where: { agencyId: user.agencyId, role: "CLIENT" }, orderBy: [{ client: { name: "asc" } }, { email: "asc" }], include: { client: true } }),
  ]);
  return (
    <>
      <PageHeader title="Client logins" subtitle="Create, reset or disable each client's email/password login. Clients only ever see their own business." />
      {sp.error === "nologin" && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">That client has no login yet — create one first, then use View as client.</p>}
      <AdminLogins
        clients={clients}
        users={users.map((u) => ({
          id: u.id,
          login: u.email,
          clientId: u.clientId ?? "",
          client: u.client?.name ?? "—",
          disabled: u.disabled,
          locked: isLocked(u),
          lastLogin: u.lastLogin ? u.lastLogin.toISOString() : null,
          hasPassword: !!u.passwordHash,
        }))}
      />
    </>
  );
}
