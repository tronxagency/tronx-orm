import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { HOUSE_RULES } from "@/lib/reply-rules";
import { canEdit, clientScope, requireUser } from "@/lib/session";
import { updateRuleAction } from "../../actions";

export const metadata = { title: "Automation" };

export default async function Automation() {
  const user = await requireUser();
  if (!canEdit(user) && user.role === "CLIENT") redirect("/overview");
  const locations = await db.location.findMany({
    where: { client: clientScope(user) },
    orderBy: [{ client: { name: "asc" } }, { title: "asc" }],
    include: { rule: true, client: true },
  });
  const readOnly = !canEdit(user);
  return (
    <>
      <PageHeader
        title="Automation rules"
        subtitle="Per-location auto-reply. Ratings ticked below are posted automatically; everything else waits in the inbox for approval. The cron runs every day."
      />
      <div className="card mb-6">
        <h2 className="mb-2 text-sm font-semibold">House rules applied to every reply</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-600 dark:text-zinc-300">
          {HOUSE_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
          <li>Suspected fake reviews are never auto-replied when &quot;Hold suspected fakes&quot; is on, and are never reported automatically.</li>
        </ul>
      </div>
      <div className="space-y-4">
        {locations.map((l) => {
          const r = l.rule;
          const auto = new Set((r?.autoPostRatings ?? "4,5").split(","));
          const replyOn = new Set((r?.replyRatings ?? "1,2,3,4,5").split(","));
          return (
            <form key={l.id} action={updateRuleAction} className="card space-y-4">
              <input type="hidden" name="locationId" value={l.id} />
              <input type="hidden" name="autoFieldsPresent" value="1" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ background: l.client.color }} />
                  <h3 className="font-semibold">{l.title}</h3>
                </div>
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" name="autoReply" defaultChecked={r?.autoReply ?? false} disabled={readOnly} /> Auto-reply on
                </label>
              </div>
              <div className="grid gap-3 md:grid-cols-5">
                <div>
                  <span className="label">Reply to these ratings only</span>
                  <div className="flex gap-2 text-sm">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <label key={n} className="flex items-center gap-1">
                        <input type="checkbox" name={`reply_${n}`} defaultChecked={replyOn.has(String(n))} disabled={readOnly} />
                        {n}★
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="label">Auto-post these ratings</span>
                  <div className="flex gap-2 text-sm">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <label key={n} className="flex items-center gap-1">
                        <input type="checkbox" name={`auto_${n}`} defaultChecked={auto.has(String(n))} disabled={readOnly} />
                        {n}★
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="label">Tone</label>
                  <select name="tone" defaultValue={r?.tone ?? "friendly"} className="input" disabled={readOnly}>
                    <option value="friendly">Friendly</option>
                    <option value="formal">Formal</option>
                    <option value="warm-elegant">Warm &amp; elegant</option>
                    <option value="casual">Casual</option>
                  </select>
                </div>
                <div>
                  <label className="label">Sign-off</label>
                  <input name="signOff" defaultValue={r?.signOff ?? `Team ${l.client.name}`} className="input" disabled={readOnly} />
                </div>
                <div>
                  <label className="label">Only reviews newer than (days, 0 = all)</label>
                  <input name="maxAgeDays" type="number" min={0} defaultValue={r?.maxAgeDays ?? 30} className="input" disabled={readOnly} />
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
                <div>
                  <label className="label">Extra instructions for AI (optional)</label>
                  <input name="customInstructions" defaultValue={r?.customInstructions ?? ""} className="input" placeholder="e.g. Mention our weekend live music" disabled={readOnly} />
                </div>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="skipSuspectedFake" defaultChecked={r?.skipSuspectedFake ?? true} disabled={readOnly} /> Hold suspected fakes
                  </label>
                  {!readOnly && <button className="btn btn-primary">Save</button>}
                </div>
              </div>
            </form>
          );
        })}
      </div>
    </>
  );
}
