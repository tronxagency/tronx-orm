export const DEMO_MODE = process.env.DEMO_MODE === "true";

export const GOOGLE_CONFIGURED = !!(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

export const AI_CONFIGURED = !!(process.env.AI_GATEWAY_API_KEY || process.env.OPENAI_API_KEY);

export function appUrl(): string {
  return (
    process.env.APP_URL ??
    process.env.AUTH_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")
  ).replace(/\/$/, "");
}

export const GBP_SCOPE = "https://www.googleapis.com/auth/business.manage";
