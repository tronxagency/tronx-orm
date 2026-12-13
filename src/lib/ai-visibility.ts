/**
 * AI-search visibility (GEO): ask an AI assistant "best <category> in <area>" and record
 * whether the business is mentioned and where. Only runs when a real AI provider is
 * configured (AI_GATEWAY_API_KEY or OPENAI_API_KEY); otherwise nothing is recorded.
 */
import { generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { AI_CONFIGURED } from "./env";

export const aiProviderName = () => (process.env.AI_GATEWAY_API_KEY ? "Vercel AI Gateway" : process.env.OPENAI_API_KEY ? "OpenAI" : null);

function model() {
  const id = process.env.AI_VISIBILITY_MODEL ?? process.env.AI_MODEL ?? "openai/gpt-4o-mini";
  if (process.env.AI_GATEWAY_API_KEY) return id;
  return createOpenAI({ apiKey: process.env.OPENAI_API_KEY })(id.replace(/^openai\//, ""));
}

const norm = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const GENERIC = new Set(["the", "restaurant", "cafe", "bar", "and", "kitchen", "salon", "hotel", "mall", "shopping", "family", "store", "hospital", "clinic", "brewery", "pub", "lounge", "spa", "resort"]);

/** Distinctive tokens of a business name ("Oktober - The Brewery" → ["oktober"]). */
export function nameTokens(name: string): string[] {
  const head = name.split(/\s[-|–(]\s?|\s\|\s|\(/)[0];
  const toks = norm(head).split(" ").filter((t) => t.length >= 3 && !GENERIC.has(t));
  return toks.length ? toks : norm(head).split(" ").filter((t) => t.length >= 3);
}

/** Find the 1-based list position where the business appears in an AI answer. */
export function findMention(answer: string, businessName: string): { mentioned: boolean; position: number | null; line: string | null } {
  const toks = nameTokens(businessName);
  if (!toks.length) return { mentioned: false, position: null, line: null };
  const lines = answer.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  let pos = 0;
  for (const l of lines) {
    const isItem = /^(\d+[.)]|[-*•])\s+/.test(l);
    if (isItem) pos++;
    const n = norm(l);
    if (toks.every((t) => n.includes(t))) return { mentioned: true, position: isItem ? pos : null, line: l.slice(0, 200) };
  }
  return { mentioned: false, position: null, line: null };
}

export function visibilityPrompt(term: string, place: string | null) {
  return `What are the best ${term}s${place ? ` in ${place}` : ""}? Give a numbered list of the top 10 by name, one per line, with a few words on each.`;
}

export async function askAi(prompt: string): Promise<string> {
  if (!AI_CONFIGURED) throw new Error("No AI provider configured");
  const { text } = await generateText({ model: model(), prompt, temperature: 0.2 });
  return text;
}
