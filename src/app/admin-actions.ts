"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { ensureClientDashboard } from "@/lib/client-dashboard";
import { matchClient, parseCsv, rowsFromTable } from "@/lib/login-import";
import { generatePassword, hashPassword, normalizeLogin, validateNewPassword, verifyPassword } from "@/lib/passwords";
import { portalInvite, primaryClientLogin } from "@/lib/login-email";
import { VIEW_AS_COOKIE, realUser, requireStaff, requireUser } from "@/lib/session";

export interface CreatedLogin {
  client: string;
  login: string;
  password?: string;
  status: string;
}

async function ownClient(agencyId: string, clientId: string) {
  return db.client.findFirstOrThrow({ where: { id: clientId, agencyId } });
}

export async function createClientLoginAction(formData: FormData): Promise<CreatedLogin> {
  const staff = await requireStaff();
  const client = await ownClient(staff.agencyId, String(formData.get("clientId") ?? ""));
  const login = normalizeLogin(z.string().min(3).max(120).parse(String(formData.get("login") ?? "")));
  if (await db.user.findFirst({ where: { OR: [{ email: login }, { loginEmail: login }] } })) return { client: client.name, login, status: "error: that login already exists" };
  const typed = String(formData.get("password") ?? "").trim();
  if (typed) {
    const bad = validateNewPassword(typed);
    if (bad) return { client: client.name, login, status: `error: ${bad}` };
  }
  const password = typed || generatePassword();
  const user = await db.user.create({
    data: { email: login, name: `${client.name} (client login)`, role: "CLIENT", agencyId: staff.agencyId, clientId: client.id, passwordHash: await hashPassword(password), passwordChangedAt: new Date() },
  });
  await ensureClientDashboard(user);
  await db.activity.create({ data: { agencyId: staff.agencyId, clientId: client.id, type: "LOGIN_CREATED", message: `Client login ${login} created for ${client.name}` } });
  revalidatePath("/admin/logins");
  return { client: client.name, login, password, status: "created" };
}

export async function resetClientPasswordAction(userId: string): Promise<{ login: string; password: string }> {
  const staff = await requireStaff();
  const user = await db.user.findFirstOrThrow({ where: { id: userId, role: "CLIENT", agencyId: staff.agencyId } });
  const password = generatePassword();
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password), failedAttempts: 0, lockedUntil: null, passwordChangedAt: new Date() } });
  revalidatePath("/admin/logins");
  return { login: user.email, password };
}

export async function setClientLoginDisabledAction(userId: string, disabled: boolean) {
  const staff = await requireStaff();
  await db.user.updateMany({ where: { id: userId, role: "CLIENT", agencyId: staff.agencyId }, data: { disabled, failedAttempts: 0, lockedUntil: null } });
  revalidatePath("/admin/logins");
}

export async function unlockClientLoginAction(userId: string) {
  const staff = await requireStaff();
  await db.user.updateMany({ where: { id: userId, role: "CLIENT", agencyId: staff.agencyId }, data: { failedAttempts: 0, lockedUntil: null } });
  revalidatePath("/admin/logins");
}

/** Bulk import from CSV or XLSX: columns Client, Login email, (optional) Password. */
export async function importClientLoginsAction(formData: FormData): Promise<{ results: CreatedLogin[]; errors: string[] }> {
  const staff = await requireStaff();
  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) return { results: [], errors: ["Choose a CSV or XLSX file."] };
  if (file.size > 2_000_000) return { results: [], errors: ["File is too large (max 2 MB)."] };
  let table: unknown[][];
  try {
    if (/\.xlsx$/i.test(file.name)) {
      const { default: readXlsx } = await import("read-excel-file/node");
      const res = (await readXlsx(Buffer.from(await file.arrayBuffer()))) as unknown;
      table = (Array.isArray(res) && res[0] && !Array.isArray(res[0]) ? (res[0] as { data: unknown[][] }).data : res) as unknown[][];
    } else {
      table = parseCsv(await file.text());
    }
  } catch {
    return { results: [], errors: ["Couldn't read that file. Use .csv or .xlsx."] };
  }
  const { rows, errors } = rowsFromTable(table);
  const clients = await db.client.findMany({ where: { agencyId: staff.agencyId } });
  const results: CreatedLogin[] = [];
  for (const r of rows.slice(0, 500)) {
    const client = matchClient(r.client, clients);
    if (!client) {
      results.push({ client: r.client, login: r.login, status: "error: client not found" });
      continue;
    }
    if (await db.user.findUnique({ where: { email: r.login } })) {
      results.push({ client: client.name, login: r.login, status: "skipped: login already exists (use Reset)" });
      continue;
    }
    if (r.password && validateNewPassword(r.password)) {
      results.push({ client: client.name, login: r.login, status: `error: ${validateNewPassword(r.password)}` });
      continue;
    }
    const password = r.password || generatePassword();
    const user = await db.user.create({
      data: { email: r.login, name: `${client.name} (client login)`, role: "CLIENT", agencyId: staff.agencyId, clientId: client.id, passwordHash: await hashPassword(password), passwordChangedAt: new Date() },
    });
    await ensureClientDashboard(user);
    results.push({ client: client.name, login: r.login, password: r.password ? undefined : password, status: "created" });
  }
  revalidatePath("/admin/logins");
  return { results, errors };
}

// ---- view as client -------------------------------------------------------
export async function viewAsClientAction(clientId: string) {
  const staff = await requireStaff();
  const client = await ownClient(staff.agencyId, clientId);
  // "View as client" = open the client's own portal as agency staff (read-only, no impersonation cookie).
  (await cookies()).delete(VIEW_AS_COOKIE);
  const target = client.mergedIntoId ? await db.client.findUnique({ where: { id: client.mergedIntoId } }) : client;
  redirect(`/p/${(target ?? client).slug}`);
}

export async function exitViewAsAction() {
  const user = await realUser();
  (await cookies()).delete(VIEW_AS_COOKIE);
  redirect(user ? "/admin/logins" : "/login");
}

// ---- change own password --------------------------------------------------
export async function changePasswordAction(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const effective = await requireUser();
  if (effective.viewingAs) return { ok: false, error: "Not available while viewing as a client." };
  const user = await db.user.findUniqueOrThrow({ where: { id: effective.id } });
  if (!user.passwordHash) return { ok: false, error: "This account signs in with Google, so there is no password to change." };
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!(await verifyPassword(current, user.passwordHash))) return { ok: false, error: "Current password is incorrect." };
  if (next !== confirm) return { ok: false, error: "New passwords don't match." };
  const bad = validateNewPassword(next);
  if (bad) return { ok: false, error: bad };
  if (next === current) return { ok: false, error: "Choose a different password." };
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next), passwordChangedAt: new Date(), failedAttempts: 0, lockedUntil: null } });
  return { ok: true };
}

/** Admin: generate a new strong password for the client's portal login. Returned once, never stored in plain text or logged. */
export async function adminResetClientPasswordAction(clientId: string): Promise<{ ok: boolean; login?: string; loginEmail?: string | null; password?: string; error?: string }> {
  const staff = await requireStaff();
  const client = await ownClient(staff.agencyId, clientId);
  const user = await primaryClientLogin(client.id);
  if (!user) return { ok: false, error: "This client has no portal login yet." };
  const password = generatePassword();
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password), failedAttempts: 0, lockedUntil: null, passwordChangedAt: new Date() } });
  await db.activity.create({ data: { agencyId: staff.agencyId, clientId: client.id, type: "PASSWORD_RESET", message: `Portal password reset for ${user.email} by ${staff.email}` } });
  return { ok: true, login: user.email, loginEmail: user.loginEmail, password };
}

/** Admin: build (but never send) the portal invite email text. */
export async function buildPortalInviteAction(clientId: string): Promise<{ to: string | null; subject: string; body: string } | { error: string }> {
  const staff = await requireStaff();
  const client = await ownClient(staff.agencyId, clientId);
  const user = await primaryClientLogin(client.id);
  if (!user) return { error: "This client has no portal login yet." };
  const portalClient = client.mergedIntoId ? await db.client.findUnique({ where: { id: client.mergedIntoId } }) : client;
  return portalInvite({ clientName: portalClient?.name ?? client.name, slug: portalClient?.slug ?? client.slug, loginEmail: user.loginEmail, loginId: user.email, contactName: client.contactName });
}
