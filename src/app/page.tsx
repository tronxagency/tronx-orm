import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";

export default async function Home() {
  const user = await currentUser();
  if (!user) redirect("/login");
  // Client users land on their own branded portal.
  if (user.role === "CLIENT") redirect(user.client ? `/p/${user.client.slug}` : "/login");
  redirect("/overview");
}
