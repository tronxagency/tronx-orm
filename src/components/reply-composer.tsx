"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Save, Send, Sparkles } from "lucide-react";
import { checkReplyAction, generateDraftAction, postReplyAction, saveDraftAction } from "@/app/actions";

export function ReplyComposer({
  reviewId,
  initialDraft,
  draftSource,
  error,
  signOff,
}: {
  reviewId: string;
  initialDraft: string;
  draftSource: string | null;
  error: string | null;
  signOff: string;
}) {
  const [text, setText] = useState(initialDraft);
  const [source, setSource] = useState(draftSource);
  const [issues, setIssues] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(error ? `Last post failed: ${error}` : null);
  const [pending, start] = useTransition();
  const router = useRouter();

  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => {
      checkReplyAction(reviewId, text).then((r) => setIssues(r.issues)).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [text, reviewId]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Reply</h3>
        {source && <span className="text-xs text-zinc-500">Draft: {source === "ai" ? "AI" : "house template"}</span>}
      </div>
      <textarea
        className="input min-h-40 font-[inherit] leading-relaxed"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={`Write a reply… end with "${signOff}"`}
      />
      {text && (
        <div className="text-xs">
          {issues.length ? (
            <ul className="space-y-0.5 text-amber-700 dark:text-amber-300">
              {issues.map((i) => (
                <li key={i}>• {i}</li>
              ))}
            </ul>
          ) : (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 size={14} /> Follows TRONX reply rules
            </span>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          className="btn"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const d = await generateDraftAction(reviewId);
              setText(d.text);
              setSource(d.source);
              setMsg(null);
            })
          }
        >
          <Sparkles size={15} /> {text ? "Regenerate" : "Draft with AI"}
        </button>
        <button className="btn" disabled={pending || !text} onClick={() => start(async () => { await saveDraftAction(reviewId, text); setMsg("Draft saved for approval."); })}>
          <Save size={15} /> Save draft
        </button>
        <button
          className="btn btn-primary ml-auto"
          disabled={pending || !text}
          onClick={() =>
            start(async () => {
              const r = await postReplyAction(reviewId, text);
              setMsg(r.ok ? "Reply posted." : `Could not post: ${r.error}`);
              if (r.ok) {
                // Keep the just-answered review on screen so the posted reply is visible.
                const q = new URLSearchParams(window.location.search);
                q.set("review", reviewId);
                router.replace(`/inbox?${q}`, { scroll: false });
              }
            })
          }
        >
          <Send size={15} /> Approve &amp; post
        </button>
      </div>
      {msg && <p className="text-sm text-zinc-600 dark:text-zinc-300">{msg}</p>}
    </div>
  );
}
