import type { NextRequest } from "next/server";
import { saveAutomation } from "@/lib/portal-ops";
import { portalRoute } from "@/lib/portal-api";

/** POST { locationId: "<id>" | "all", settings: {...} } — client's own locations only. */
export async function POST(req: NextRequest) {
  return portalRoute(req, (user, body) => saveAutomation(user, String(body.locationId ?? ""), body.settings));
}
