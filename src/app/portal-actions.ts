"use server";

import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";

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

