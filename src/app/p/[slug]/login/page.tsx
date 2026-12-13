import { notFound, redirect } from "next/navigation";
import { ClientAvatar } from "@/components/portal/avatar";
import { ThemeToggle } from "@/components/theme";
import { findPortalClient } from "@/lib/portal";
import { currentUser } from "@/lib/session";
import { portalSignInAction } from "@/app/portal-actions";

export async function generateMetadata({ params }: PageProps<"/p/[slug]/login">) {
  const found = await findPortalClient((await params).slug);
  return { title: found ? `${found.client.name} · Sign in` : "Not found" };
}

export default async function PortalLogin({ params, searchParams }: PageProps<"/p/[slug]/login">) {
  const { slug } = await params;
  const { error } = await searchParams;
  const found = await findPortalClient(slug);
  if (!found || found.client.status === "DISABLED") notFound();
  const { client } = found;
  if (found.redirectFrom) redirect(`/p/${client.slug}/login`);
  const user = await currentUser();
  if (user) redirect(user.role === "CLIENT" && user.client ? `/p/${user.client.slug}` : `/p/${client.slug}`);
  return (
    <main className="relative grid min-h-screen place-items-center bg-zinc-50 p-4 dark:bg-zinc-950">
      <div className="absolute inset-x-0 top-0 h-56 sm:h-72" style={{ background: `linear-gradient(135deg, ${client.color}, ${client.color}99)` }} />
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <div className="relative w-full max-w-sm">
        <div className="card space-y-5 p-6 shadow-xl">
          <div className="flex flex-col items-center gap-3 text-center">
            <ClientAvatar name={client.name} color={client.color} logoUrl={client.logoUrl} size={64} />
            <div>
              <h1 className="text-xl font-semibold">{client.name}</h1>
              <p className="text-sm text-zinc-500">{client.category} · Review progress portal</p>
            </div>
          </div>
          {error && (
            <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              Incorrect login or password for this portal, or the account is locked for 15 minutes after 5 wrong attempts.
            </p>
          )}
          <form action={portalSignInAction} className="space-y-3">
            <input type="hidden" name="portal" value={client.slug} />
            <div>
              <label className="label" htmlFor="email">Email or login ID</label>
              <input id="email" name="email" type="text" autoComplete="username" autoCapitalize="none" required className="input" placeholder={`you@business.com or ${client.slug}@tronx-orm`} />
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <input id="password" name="password" type="password" autoComplete="current-password" required className="input" />
            </div>
            <button className="btn w-full py-2.5 font-medium text-white hover:opacity-90" style={{ background: client.color, borderColor: client.color }}>
              Sign in
            </button>
          </form>
          <p className="text-center text-xs text-zinc-400">Managed by TRONX · TronX Ai Smart Consultancy</p>
        </div>
      </div>
    </main>
  );
}
