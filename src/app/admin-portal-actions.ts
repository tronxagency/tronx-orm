"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { applyFlag, type FlagAction } from "@/lib/portal-ops";
import { requireStaff } from "@/lib/session";

async function ownClient(agencyId: string, clientId: string) {
  return db.client.findFirstOrThrow({ where: { id: clientId, agencyId } });
}

/** Agency override: pause automation for a client (also switches every location's auto-reply OFF). */
export async function pauseAutomationAction(formData: FormData) {
  const staff = await requireStaff();
  const client = await ownClient(staff.agencyId, String(formData.get("clientId") ?? ""));
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 200) || null;
  await db.client.update({ where: { id: client.id }, data: { automationPaused: true, automationPausedReason: reason } });
  const off = await db.automationRule.updateMany({ where: { location: { clientId: client.id }, autoReply: true }, data: { autoReply: false, enabledAt: null, updatedBy: staff.email } });
  await db.activity.create({ data: { agencyId: staff.agencyId, clientId: client.id, type: "AUTOMATION_PAUSED", message: `TronX (${staff.email}) paused automation${reason ? `: ${reason}` : ""}; ${off.count} location(s) switched OFF` } });
  revalidatePath("/admin/automation");
}

export async function resumeAutomationAction(clientId: string) {
  const staff = await requireStaff();
  const client = await ownClient(staff.agencyId, clientId);
  await db.client.update({ where: { id: client.id }, data: { automationPaused: false, automationPausedReason: null } });
  await db.activity.create({ data: { agencyId: staff.agencyId, clientId: client.id, type: "AUTOMATION_RESUMED", message: `TronX (${staff.email}) lifted the automation pause (auto-reply stays OFF until switched on)` } });
  revalidatePath("/admin/automation");
}

export async function turnOffAutomationAction(clientId: string) {
  const staff = await requireStaff();
  const client = await ownClient(staff.agencyId, clientId);
  const off = await db.automationRule.updateMany({ where: { location: { clientId: client.id }, autoReply: true }, data: { autoReply: false, enabledAt: null, updatedBy: staff.email } });
  await db.activity.create({ data: { agencyId: staff.agencyId, clientId: client.id, type: "AUTOMATION_UPDATED", message: `TronX (${staff.email}) switched auto-reply OFF for ${off.count} location(s)` } });
  revalidatePath("/admin/automation");
}

/** Agency updates a client-flagged review's status from the Flagged Reviews queue. */
export async function adminFlagAction(formData: FormData) {
  const staff = await requireStaff();
  const reviewId = String(formData.get("reviewId") ?? "");
  const action = String(formData.get("action") ?? "") as FlagAction;
  const review = await db.review.findFirstOrThrow({ where: { id: reviewId, location: { client: { agencyId: staff.agencyId } } }, include: { location: { select: { clientId: true, title: true } } } });
  await applyFlag({ email: `TronX (${staff.email})`, agencyId: staff.agencyId }, review, action, { reason: formData.get("reason") ?? review.flagReason ?? review.policyCategory ?? "OTHER", notes: formData.get("notes") ?? undefined });
  revalidatePath("/admin/flagged");
}
