"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { onboardClientAction, type OnboardResult } from "@/app/onboarding-actions";
import { LocationPicker, type PickerLocation } from "./location-picker";

const STEPS = ["Client details", "Google locations", "Reply settings", "Client login", "Review & create"];
const TONES = [
  ["friendly", "Friendly"],
  ["warm-elegant", "Warm & elegant"],
  ["formal", "Formal"],
  ["casual", "Casual"],
] as const;

export function OnboardWizard({ locations, connectUrl, hasConnections }: { locations: PickerLocation[]; connectUrl: string; hasConnections: boolean }) {
  const [step, setStep] = useState(0);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<OnboardResult | null>(null);
  const [d, setD] = useState({
    name: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    industry: "",
    city: "Hyderabad",
    locationNames: [] as string[],
    tone: "friendly" as (typeof TONES)[number][0],
    signOff: "",
    signOffTouched: false,
    ratings: [1, 2, 3, 4, 5],
    autoReply: false,
    createLogin: true,
    loginEmail: "",
  });
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const signOff = d.signOffTouched ? d.signOff : d.name ? `Team ${d.name}` : "";
  const picked = locations.filter((l) => d.locationNames.includes(l.name));
  const canNext = [d.name.trim().length >= 2, true, signOff.trim().length >= 2 && d.ratings.length > 0, true, true][step];

  if (result?.ok)
    return (
      <div className="card space-y-3">
        <h2 className="text-lg font-semibold">Client onboarded ✓</h2>
        <p className="text-sm">
          {result.locations} location(s) attached · first sync read {result.reviews} review(s) from Google
          {result.synced! < result.locations! && ` (${result.locations! - result.synced!} more will sync on the next run)`}.
        </p>
        {result.syncErrors?.length ? <p className="text-sm text-rose-600">Sync issues: {result.syncErrors.join(" · ")}</p> : null}
        {result.login && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-500/10">
            <p className="font-medium">Client login — the password is shown only once. Copy it now.</p>
            <p className="mt-1">Login: <span className="font-mono">{result.login}</span></p>
            <p>Password: <span className="font-mono">{result.password}</span></p>
            <p className="mt-1 text-xs text-zinc-500">Nothing is emailed automatically. To send it later, use Admin → Export (or Reset password) and share it yourself.</p>
          </div>
        )}
        <div className="flex gap-2">
          <Link className="btn btn-primary" href={`/admin/clients/${result.clientId}`}>Open client</Link>
          <Link className="btn" href="/admin">Back to admin</Link>
          <button className="btn" onClick={() => { setResult(null); setStep(0); set({ name: "", contactName: "", contactEmail: "", contactPhone: "", locationNames: [], signOff: "", signOffTouched: false, loginEmail: "" }); }}>Onboard another</button>
        </div>
      </div>
    );

  return (
    <div className="space-y-4">
      <ol className="flex flex-wrap gap-2 text-xs">
        {STEPS.map((s, i) => (
          <li key={s} className={`rounded-full px-3 py-1 ${i === step ? "bg-brand-600 text-white" : i < step ? "bg-brand-100 text-brand-800 dark:bg-brand-500/20 dark:text-brand-200" : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800"}`}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>

      <div className="card space-y-4">
        {step === 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Client / business name *"><input className="input" value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Native South" /></Field>
            <Field label="Contact name"><input className="input" value={d.contactName} onChange={(e) => set({ contactName: e.target.value })} /></Field>
            <Field label="Contact email"><input className="input" type="email" value={d.contactEmail} onChange={(e) => set({ contactEmail: e.target.value })} /></Field>
            <Field label="Contact phone"><input className="input" value={d.contactPhone} onChange={(e) => set({ contactPhone: e.target.value })} /></Field>
            <Field label="Industry"><input className="input" value={d.industry} onChange={(e) => set({ industry: e.target.value })} placeholder="Restaurant" /></Field>
            <Field label="City"><input className="input" value={d.city} onChange={(e) => set({ city: e.target.value })} /></Field>
          </div>
        )}
        {step === 1 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-zinc-500">Pick this client&apos;s Business Profile location(s) from the connected Google accounts.</p>
              <a className="btn" href={connectUrl}>{hasConnections ? "Connect another Google account" : "Connect Google account"}</a>
            </div>
            <LocationPicker locations={locations} selected={d.locationNames} onChange={(v) => set({ locationNames: v })} />
            {!d.locationNames.length && <p className="text-xs text-amber-600">You can continue without a location and attach one later.</p>}
          </div>
        )}
        {step === 2 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tone">
              <select className="input" value={d.tone} onChange={(e) => set({ tone: e.target.value as typeof d.tone })}>
                {TONES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Sign-off"><input className="input" value={signOff} onChange={(e) => set({ signOff: e.target.value, signOffTouched: true })} /></Field>
            <Field label="Reply to these star ratings">
              <div className="flex gap-3 text-sm">
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} className="flex items-center gap-1">
                    <input type="checkbox" checked={d.ratings.includes(n)} onChange={() => set({ ratings: d.ratings.includes(n) ? d.ratings.filter((x) => x !== n) : [...d.ratings, n].sort() })} />
                    {n}★
                  </label>
                ))}
              </div>
            </Field>
            <Field label="Auto-reply">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={d.autoReply} onChange={(e) => set({ autoReply: e.target.checked })} />
                <span>
                  Post replies to Google automatically <span className="text-zinc-500">(default OFF — leave off while replies are handled by the existing daily process, to avoid double-posting)</span>
                </span>
              </label>
            </Field>
          </div>
        )}
        {step === 3 && (
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={d.createLogin} onChange={(e) => set({ createLogin: e.target.checked })} /> Create a client login (they see only their own business)
            </label>
            {d.createLogin && (
              <Field label="Login email or ID (blank = auto, e.g. nativesouth@tronx-orm)">
                <input className="input" value={d.loginEmail} onChange={(e) => set({ loginEmail: e.target.value })} placeholder={d.contactEmail || "auto"} />
              </Field>
            )}
            <p className="text-xs text-zinc-500">A strong password is generated and shown once after creation. Nothing is emailed automatically — you can send it later yourself.</p>
          </div>
        )}
        {step === 4 && (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <Row k="Client" v={d.name} />
            <Row k="Contact" v={[d.contactName, d.contactEmail, d.contactPhone].filter(Boolean).join(" · ") || "—"} />
            <Row k="Locations" v={picked.length ? picked.map((l) => l.title).join(", ") : "none yet"} />
            <Row k="Replies" v={`${d.tone}, sign-off “${signOff}”, ${d.ratings.join("/")}★`} />
            <Row k="Auto-reply" v={d.autoReply ? "ON — will post to Google" : "OFF (read-only sync)"} />
            <Row k="Login" v={d.createLogin ? d.loginEmail || "auto-generated ID" : "no login"} />
          </dl>
        )}
        {result?.error && <p className="text-sm text-rose-600">{result.error}</p>}
        <div className="flex justify-between">
          <button className="btn" disabled={step === 0 || pending} onClick={() => setStep(step - 1)}>Back</button>
          {step < STEPS.length - 1 ? (
            <button className="btn btn-primary" disabled={!canNext} onClick={() => setStep(step + 1)}>Next</button>
          ) : (
            <button
              className="btn btn-primary"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await onboardClientAction({ ...d, signOff, loginEmail: d.loginEmail || d.contactEmail || undefined });
                  setResult(r);
                })
              }
            >
              {pending ? "Creating & syncing…" : "Create client"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="label">{label}</span>
      {children}
    </div>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-500">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}
