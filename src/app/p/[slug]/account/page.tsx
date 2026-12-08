import { ChangePasswordForm } from "@/components/change-password-form";
import { PortalShell } from "@/components/portal/portal-shell";
import { db } from "@/lib/db";
import { requirePortal } from "@/lib/portal";
import { fmtDate } from "@/lib/utils";

export const metadata = { title: "Account" };

export default async function PortalAccount({ params }: PageProps<"/p/[slug]/account">) {
  const { slug } = await params;
  const access = await requirePortal(slug, "/account");
  const full = await db.user.findUnique({ where: { id: access.user.id } });
  return (
    <PortalShell access={access} tab="account">
      <div className="card max-w-md space-y-3 p-5">
        <h2 className="font-semibold">Account</h2>
        <p className="text-sm text-zinc-500">Signed in as <span className="font-medium text-zinc-700 dark:text-zinc-200">{access.user.email}</span></p>
        {access.staff ? (
          <p className="text-sm text-zinc-500">You are viewing this portal as agency staff. The client changes their own password here.</p>
        ) : full?.passwordHash ? (
          <>
            <h3 className="pt-2 text-sm font-semibold">Change password</h3>
            <p className="text-xs text-zinc-500">Last changed: {fmtDate(full.passwordChangedAt, true)} IST</p>
            <ChangePasswordForm />
          </>
        ) : null}
        <p className="pt-2 text-xs text-zinc-400">Need help? Contact your TRONX account manager.</p>
      </div>
    </PortalShell>
  );
}
