import { generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { AI_CONFIGURED } from "./env";
import {
  buildSystemPrompt,
  buildUserPrompt,
  sanitizeReply,
  templateReply,
  validateReply,
  type ReviewInput,
  type RuleInput,
} from "./reply-rules";

export interface Draft {
  text: string;
  source: "ai" | "template";
  issues: string[];
}

function model() {
  const id = process.env.AI_MODEL ?? "openai/gpt-4o-mini";
  // Vercel AI Gateway: plain "provider/model" strings route through the gateway.
  if (process.env.AI_GATEWAY_API_KEY) return id;
  const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return openai(id.replace(/^openai\//, ""));
}

/**
 * Draft a reply. Uses the AI SDK when a key is configured, validates the
 * result against the house rules (one retry with feedback), and falls back to
 * the deterministic template so drafts always obey the rules.
 */
export async function draftReply(review: ReviewInput, rule: RuleInput): Promise<Draft> {
  if (AI_CONFIGURED) {
    try {
      let prompt = buildUserPrompt(review);
      for (let attempt = 0; attempt < 2; attempt++) {
        const { text } = await generateText({ model: model(), system: buildSystemPrompt(rule), prompt, temperature: 0.6 });
        const clean = sanitizeReply(text);
        const withSignOff = clean.trim().endsWith(rule.signOff) ? clean : `${clean}\n\n${rule.signOff}`;
        const v = validateReply(withSignOff, review, rule);
        if (v.ok) return { text: withSignOff, source: "ai", issues: [] };
        prompt = `${buildUserPrompt(review)}\n\nYour previous draft broke these rules, fix them:\n- ${v.issues.join("\n- ")}`;
      }
    } catch (err) {
      console.error("AI draft failed, using template", err);
    }
  }
  const text = templateReply(review, rule);
  return { text, source: "template", issues: validateReply(text, review, rule).issues };
}
