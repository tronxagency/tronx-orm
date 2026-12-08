import { DEMO_MODE } from "@/lib/env";
import { GoogleGbpClient } from "./google";
import { MockGbpClient } from "./mock";
import type { GbpClient } from "./types";

export * from "./types";

/** Pick the right client for a location: demo data → mock, otherwise real Google. */
export function gbpClientFor(location: {
  isDemo: boolean;
  connection?: { encryptedRefreshToken: string; status: string } | null;
}): GbpClient {
  if (location.isDemo || !location.connection || location.connection.status === "DEMO") {
    if (!location.isDemo && !DEMO_MODE) throw new Error("Location has no Google connection");
    return new MockGbpClient();
  }
  return new GoogleGbpClient(location.connection.encryptedRefreshToken);
}

export function gbpClientForConnection(connection: { encryptedRefreshToken: string; status: string }): GbpClient {
  if (connection.status === "DEMO") return new MockGbpClient();
  return new GoogleGbpClient(connection.encryptedRefreshToken);
}
