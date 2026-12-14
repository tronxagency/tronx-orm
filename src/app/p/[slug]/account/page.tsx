import { ChangePasswordForm } from "@/components/change-password-form";
import { PortalShell } from "@/components/portal/portal-shell";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { requirePortal } from "@/lib/portal";
import { negativeCounts } from "@/lib/portal-reviews";
import { fmtDate } from "@/lib/utils";

export const metadata = { title: "Account & Terms" };

export default async function PortalAccount({ params }: PageProps<"/p/[slug]/account">) {
  const { slug } = await params;
  const access = await requirePortal(slug, "/account");
  const { client } = access;
  const [full, locations, neg] = await Promise.all([
    db.user.findUnique({ where: { id: access.user.id } }),
    db.location.findMany({ where: { clientId: client.id }, orderBy: { title: "asc" }, select: { id: true, title: true, address: true, mapsUri: true } }),
    negativeCounts(client.id),
  ]);
  const portal = `${appUrl()}/p/${client.slug}`;
  return (
    <PortalShell access={access} tab="account" alerts={neg.unreplied}>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card space-y-3 p-5">
          <h2 className="font-semibold">Account</h2>
          <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-zinc-500">Signed in as</dt><dd className="break-all font-medium">{access.user.email}</dd>
            {full?.loginEmail && <><dt className="text-zinc-500">Login email</dt><dd className="break-all">{full.loginEmail} <span className="text-xs text-zinc-500">(same password)</span></dd></>}
            <dt className="text-zinc-500">Business</dt><dd>{client.name}</dd>
            <dt className="text-zinc-500">Category</dt><dd>{client.category}</dd>
            <dt className="text-zinc-500">Portal</dt><dd className="break-all"><a className="hover:underline" href={portal}>{portal}</a></dd>
            <dt className="text-zinc-500">Last sign-in</dt><dd>{fmtDate(full?.lastLogin, true)} IST</dd>
          </dl>
          {access.staff ? (
            <p className="text-sm text-zinc-500">You are viewing this portal as agency staff. The client changes their own password here.</p>
          ) : full?.passwordHash ? (
            <div className="space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
              <h3 className="text-sm font-semibold">Change password</h3>
              <p className="text-xs text-zinc-500">Last changed: {fmtDate(full.passwordChangedAt, true)} IST</p>
              <ChangePasswordForm />
            </div>
          ) : null}
        </div>
        <div className="card space-y-2 p-5">
          <h2 className="font-semibold">Your Google locations ({locations.length})</h2>
          <ul className="max-h-72 space-y-1.5 overflow-auto text-sm">
            {locations.map((l) => (
              <li key={l.id}>
                <span className="font-medium">{l.title}</span>
                {l.mapsUri && <a className="ml-2 text-xs hover:underline" style={{ color: client.color }} href={l.mapsUri} target="_blank" rel="noreferrer">Google Maps ↗</a>}
                {l.address && <div className="text-xs text-zinc-500">{l.address}</div>}
              </li>
            ))}
          </ul>
          <p className="pt-2 text-xs text-zinc-400">Need help? Contact your TRONX account manager.</p>
        </div>
      </div>

      <section className="card space-y-5 p-5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
        <h2 id="terms" className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Portal Terms &amp; Review Policy</h2>
        <div>
          <h3 className="font-semibold">1. Portal terms</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>This portal is provided by TronX Ai Smart Consultancy (TRONX), Hyderabad, as part of your Online Reputation Management (ORM) service. It shows only your own business&apos;s Google Business Profile data.</li>
            <li>Your login is personal to your business. Keep your password private; 5 wrong attempts lock the account for 15 minutes. Tell TRONX immediately if you think your login was shared or misused.</li>
            <li>Review data is synced from Google once a day in the morning (IST) and may lag Google by up to a day. Ratings and counts on Google are the source of truth.</li>
            <li>TRONX may pause automation or a login to protect your Business Profile (for example on unusual activity or a Google policy concern) and will tell you why.</li>
          </ul>
        </div>
        <div>
          <h3 id="review-policy" className="font-semibold">2. Review reply guidelines</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>Replies you publish or edit here go live publicly on Google under your business name, immediately. Editing a sent reply replaces the old text on Google; the portal keeps a history.</li>
            <li>Be courteous and specific; thank the customer by name. Never share phone numbers, personal data, bill details of other customers, discounts or offers in a public reply.</li>
            <li>For 1–2★ reviews apologise for the experience without arguing or confirming specific allegations, and invite the customer to share visit details privately.</li>
            <li>Follow Google&apos;s <a className="underline" href="https://support.google.com/contributionpolicy/answer/7400114" target="_blank" rel="noreferrer">contribution policy</a>: no harassment, hate, offensive language or incentives for reviews.</li>
            <li>Flagging asks Google to review a policy violation (spam/fake, conflict of interest, off-topic, profanity/harassment, never visited). Google alone decides whether to remove a review; TRONX cannot remove genuine negative reviews.</li>
          </ul>
        </div>
        <div>
          <h3 id="automation-consent" className="font-semibold">3. Automation consent</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>Auto-reply is OFF unless you switch it on in the Automation tab. Turning it on authorises TRONX ORM to reply to new Google reviews on your behalf using your chosen tone, sign-off and instructions.</li>
            <li>In “Generate drafts for approval” mode nothing is published until you approve it. In “Auto-publish” mode replies to the star ratings you choose are posted automatically.</li>
            <li>1★ and 2★ reviews are never auto-published; they are drafted and flagged for your approval (or left for you).</li>
            <li>Automated replies may be AI-assisted and are checked against house rules (no emojis, offers or phone numbers). You can edit or replace any automated reply at any time. You can switch automation off at any time, and TRONX can pause it.</li>
          </ul>
        </div>
        <div>
          <h3 id="privacy" className="font-semibold">4. Data privacy</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>We store a copy of your public Google reviews and replies, your automation settings, flags and portal activity to run the service and produce your reports. Google access uses an owner/manager connection held by TRONX; your Google password is never stored.</li>
            <li>Portal passwords are stored only as secure hashes. Data is hosted on Vercel and Neon (Singapore region) and is visible only to your business logins and the TRONX team.</li>
            <li>We do not sell your data or use it for other clients. On request at the end of your service, TRONX will export or delete your portal data (public reviews remain on Google).</li>
          </ul>
        </div>
        <p className="text-xs text-zinc-500">Questions about these terms: contact TRONX (TronX Ai Smart Consultancy, Hyderabad, Telangana).</p>
      </section>
    </PortalShell>
  );
}
