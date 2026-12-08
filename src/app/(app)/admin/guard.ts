import { redirect } from "next/navigation";
import { canEdit, requireUser } from "@/lib/session";

/** Admin pages: owner/manager acting as themselves (not while viewing as a client). */
export async function requireAdminPage() {
  const user = await requireUser();
  if (!canEdit(user) || user.viewingAs) redirect("/overview");
  return user;
}
