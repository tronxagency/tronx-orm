"use client";

import { useTransition } from "react";
import { setFlagAction } from "@/app/actions";

export function FlagButtons({ reviewId, status, mapsUri }: { reviewId: string; status: string; mapsUri: string | null }) {
  const [pending, start] = useTransition();
  const act = (s: "REPORTED" | "DISMISSED" | "SUSPECTED") => start(() => setFlagAction(reviewId, s));
  return (
    <div className="flex flex-col gap-1">
      {mapsUri && (
        <a className="btn px-2 py-1 text-xs" href={mapsUri} target="_blank" rel="noreferrer">
          Open in Google
        </a>
      )}
      {status === "SUSPECTED" ? (
        <>
          <button className="btn px-2 py-1 text-xs" disabled={pending} onClick={() => act("REPORTED")}>
            Mark reported
          </button>
          <button className="btn px-2 py-1 text-xs" disabled={pending} onClick={() => act("DISMISSED")}>
            Not fake
          </button>
        </>
      ) : (
        <button className="btn px-2 py-1 text-xs" disabled={pending} onClick={() => act("SUSPECTED")}>
          Move back
        </button>
      )}
    </div>
  );
}
