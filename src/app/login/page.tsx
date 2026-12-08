import { redirect } from "next/navigation";
import { Bot, LineChart, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/ui";
import { ThemeToggle } from "@/components/theme";
import { currentUser } from "@/lib/session";
import { DEMO_MODE, GOOGLE_CONFIGURED } from "@/lib/env";
import { demoSignInAction, googleSignInAction } from "../actions";

export const metadata = { title: "Sign in" };

export default async function Login({ searchParams }: PageProps<"/login">) {
  if (await currentUser()) redirect("/overview");
  const { error } = await searchParams;
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="hidden flex-col justify-between bg-gradient-to-br from-brand-700 via-violet-700 to-fuchsia-700 p-10 text-white lg:flex">
        <Logo className="text-white [&_span]:text-white" />
        <div className="space-y-6">
          <h1 className="text-4xl font-semibold leading-tight">Every Google review, every client, one calm inbox.</h1>
          <ul className="space-y-3 text-white/85">
            <li className="flex gap-3"><Bot className="shrink-0" /> AI-drafted replies that follow TRONX house rules</li>
            <li className="flex gap-3"><LineChart className="shrink-0" /> Custom dashboards and monthly client reports</li>
            <li className="flex gap-3"><ShieldCheck className="shrink-0" /> Suspected fake reviews flagged for manual reporting</li>
          </ul>
        </div>
        <p className="text-sm text-white/60">TronX Ai Smart Consultancy · Hyderabad</p>
      </section>
      <section className="flex flex-col p-6">
        <div className="flex justify-end">
          <ThemeToggle />
        </div>
        <div className="m-auto w-full max-w-sm space-y-6">
          <div className="lg:hidden">
            <Logo />
          </div>
          <div>
            <h2 className="text-2xl font-semibold">Sign in</h2>
            <p className="text-sm text-zinc-500">Agency team and client logins.</p>
          </div>
          {error && (
            <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              {error === "NotInvited" ? "This Google account hasn't been invited yet. Ask an owner to add you in Settings." : "Sign-in failed. Please try again."}
            </p>
          )}
          {GOOGLE_CONFIGURED ? (
            <form action={googleSignInAction}>
              <button className="btn w-full py-2.5">Continue with Google</button>
            </form>
          ) : (
            <p className="rounded-lg border border-dashed border-zinc-300 p-3 text-xs text-zinc-500 dark:border-zinc-700">
              Google sign-in isn&apos;t configured yet (set AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET).
            </p>
          )}
          {DEMO_MODE && (
            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
              <p className="text-sm font-medium text-amber-900 dark:text-amber-200">Demo mode — sample data only</p>
              <form action={demoSignInAction} className="flex gap-2">
                <input type="hidden" name="as" value="owner" />
                <button className="btn btn-primary flex-1">Enter as agency owner</button>
              </form>
              <form action={demoSignInAction} className="flex gap-2">
                <input type="hidden" name="as" value="client" />
                <button className="btn flex-1">Enter as client (read-only)</button>
              </form>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
