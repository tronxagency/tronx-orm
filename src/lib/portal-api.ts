import { NextResponse, type NextRequest } from "next/server";
import { PortalError, type PortalUser } from "./portal-ops";
import { currentUser } from "./session";

/** Shared wrapper for /api/portal/* — same-origin JSON, signed-in user, PortalError → HTTP status. */
export async function portalRoute(req: NextRequest, fn: (user: PortalUser | null, body: Record<string, unknown>) => Promise<unknown>) {
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return NextResponse.json({ ok: false, error: "Bad origin" }, { status: 403 });
  let body: Record<string, unknown> = {};
  if (req.method !== "GET") {
    try {
      const parsed = await req.json();
      body = parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return NextResponse.json({ ok: false, error: "Send a JSON body." }, { status: 400 });
    }
  }
  try {
    const user = (await currentUser()) as PortalUser | null;
    if (!user) return NextResponse.json({ ok: false, error: "Please sign in again." }, { status: 401 });
    const out = await fn(user, body);
    return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof PortalError) return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    console.error("portal api error", err);
    return NextResponse.json({ ok: false, error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
