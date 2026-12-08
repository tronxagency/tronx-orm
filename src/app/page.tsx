import { redirect } from "next/navigation";
import { ensureClientDashboard } from "@/lib/client-dashboard";
import { currentUser } from "@/lib/session";

export default async function Home() {
  const user = await currentUser();
  if (!user) redirect("/login");
  // Client users (and "view as client") land on their own default dashboard.
  if (user.role === "CLIENT") {
    const d = await ensureClientDashboard(user);
    redirect(`/dashboards/${d.id}`);
  }
  redirect("/overview");
}
