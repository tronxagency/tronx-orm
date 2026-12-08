import { GoogleGbpClient } from "./google";
import type { GbpClient } from "./types";

export * from "./types";

/** Every location talks to the real Google Business Profile API through its agency's connection. */
export function gbpClientFor(location: { connection?: { encryptedRefreshToken: string; status: string } | null }): GbpClient {
  if (!location.connection) throw new Error("This location has no Google connection. Reconnect the Google account in Admin.");
  return new GoogleGbpClient(location.connection.encryptedRefreshToken);
}

export function gbpClientForConnection(connection: { encryptedRefreshToken: string }): GbpClient {
  return new GoogleGbpClient(connection.encryptedRefreshToken);
}
