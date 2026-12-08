import { OnboardWizard } from "@/components/admin/onboard-wizard";
import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { availableLocations } from "@/lib/gbp/connections";
import { requireAdminPage } from "../guard";

export const metadata = { title: "Onboard new client" };
export const maxDuration = 300;

export default async function OnboardPage({ searchParams }: PageProps<"/admin/onboard">) {
  const sp = await searchParams;
  const user = await requireAdminPage();
  const [locations, connCount] = await Promise.all([availableLocations(user.agencyId), db.googleConnection.count({ where: { agencyId: user.agencyId } })]);
  return (
    <>
      <PageHeader title="Onboard new client" subtitle="Details → Google locations → reply settings → login. Auto-reply is OFF unless you switch it on." />
      {sp.connected && <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Google account connected — {String(sp.connected)} location(s) visible.</p>}
      {sp.error && <p className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">Google: {String(sp.error)}</p>}
      <OnboardWizard
        locations={locations.map((l) => ({ name: l.name, title: l.title, address: l.address, accountName: l.accountName, accountDisplayName: l.accountDisplayName, googleEmail: l.googleEmail, placeId: l.placeId, assignedTo: l.assignedTo }))}
        connectUrl="/api/google/connect?back=onboard"
        hasConnections={connCount > 0}
      />
    </>
  );
}
