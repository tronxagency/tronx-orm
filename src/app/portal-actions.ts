"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";

const cleanSlug = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 120);

/** Branded portal login. Client logins only succeed on their own portal slug (enforced in authorize). */
export async function portalSignInAction(formData: FormData) {
  const slug = cleanSlug(formData.get("portal"));
  if (!slug) redirect("/login");
  try {
    await signIn("password", {
      email: String(formData.get("email") ?? ""),
      password: String(formData.get("password") ?? ""),
      portal: slug,
      redirectTo: `/p/${slug}`,
    });
  } catch (err) {
    if (err instanceof AuthError) redirect(`/p/${slug}/login?error=1`);
    throw err;
  }
}

export async function portalSignOutAction(formData: FormData) {
  const slug = cleanSlug(formData.get("portal"));
  await signOut({ redirectTo: slug ? `/p/${slug}/login` : "/login" });
}

/** Only the client themself can suggest/approve (staff viewing a portal are read-only). Nothing is posted to Google. */
async function clientReview(reviewId: string) {
  const user = await currentUser();
  if (!user || user.role !== "CLIENT" || user.viewingAs || !user.clientId) throw new Error("Only the client can do this.");
  const review = await db.review.findFirst({ where: { id: reviewId, location: { clientId: user.clientId } }, include: { location: { select: { clientId: true } } } });
  if (!review) throw new Error("Review not found.");
  if (review.replyStatus === "POSTED") throw new Error("This review already has a reply on Google.");
  return { user, review };
}

export async function suggestReplyAction(reviewId: string, text: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const { user, review } = await clientReview(reviewId);
    const t = text.trim();
    if (t.length < 5) return { ok: false, error: "Please write a little more." };
    if (t.length > 4000) return { ok: false, error: "Replies must be under 4,000 characters." };
    await db.review.update({
      where: { id: review.id },
      data: { draftReply: t, draftSource: "client", clientSuggestedBy: user.email, clientApprovedAt: new Date(), replyStatus: "PENDING_APPROVAL" },
    });
    await db.activity.create({ data: { agencyId: user.agencyId, clientId: review.location.clientId, type: "CLIENT_SUGGESTED", message: `${user.email} suggested a reply (awaiting agency to post)` } });
    revalidatePath("/p/[slug]/reviews", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function approveDraftAction(reviewId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const { user, review } = await clientReview(reviewId);
    if (!review.draftReply) return { ok: false, error: "There is no draft to approve yet." };
    await db.review.update({ where: { id: review.id }, data: { clientApprovedAt: new Date(), clientSuggestedBy: user.email, replyStatus: "PENDING_APPROVAL" } });
    await db.activity.create({ data: { agencyId: user.agencyId, clientId: review.location.clientId, type: "CLIENT_APPROVED", message: `${user.email} approved a reply draft (agency posts manually)` } });
    revalidatePath("/p/[slug]/reviews", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
