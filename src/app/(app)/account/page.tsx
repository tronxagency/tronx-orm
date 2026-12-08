import { ChangePasswordForm } from "@/components/change-password-form";
import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { fmtDate } from "@/lib/utils";

export const metadata = { title: "Account" };

export default async function Account() {
  const user = await requireUser();
  const full = await db.user.findUnique({ where: { id: user.id } });
  return (
    <>
      <PageHeader title="Account" subtitle={user.email} />
      <div className="card max-w-md space-y-3">
        <h2 className="font-semibold">Change password</h2>
        {user.viewingAs ? (
          <p className="text-sm text-zinc-500">Not available while viewing as a client.</p>
        ) : full?.passwordHash ? (
          <>
            <p className="text-xs text-zinc-500">Last changed: {fmtDate(full.passwordChangedAt, true)}</p>
            <ChangePasswordForm />
          </>
        ) : (
          <p className="text-sm text-zinc-500">This account signs in with Google, so there is no password to change.</p>
        )}
      </div>
    </>
  );
}
