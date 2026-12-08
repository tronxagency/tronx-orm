"use client";

import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { MonthPoint } from "@/lib/portal-data";

const axis = { fontSize: 11, fill: "currentColor" };
const tt = { contentStyle: { borderRadius: 10, fontSize: 12, background: "#fff", color: "#111" } };
const fmt = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });

export function MonthlyRatingChart({ data, color }: { data: MonthPoint[]; color: string }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ left: -24, right: 8, top: 8 }}>
        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
        <XAxis dataKey="month" tickFormatter={fmt} tick={axis} className="text-zinc-500" interval="preserveStartEnd" />
        <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={axis} className="text-zinc-500" />
        <Tooltip {...tt} labelFormatter={(l) => fmt(String(l))} />
        <Line type="monotone" dataKey="avgRating" name="Avg rating" stroke={color} strokeWidth={2.5} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function MonthlyVolumeChart({ data, color }: { data: MonthPoint[]; color: string }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ left: -24, right: 8, top: 8 }}>
        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
        <XAxis dataKey="month" tickFormatter={fmt} tick={axis} className="text-zinc-500" interval="preserveStartEnd" />
        <YAxis allowDecimals={false} tick={axis} className="text-zinc-500" />
        <Tooltip {...tt} labelFormatter={(l) => fmt(String(l))} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Bar dataKey="count" name="Reviews" fill={color} fillOpacity={0.35} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="replied" name="Replied" fill={color} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MonthlySentimentChart({ data }: { data: MonthPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ left: -24, right: 8, top: 8 }}>
        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
        <XAxis dataKey="month" tickFormatter={fmt} tick={axis} className="text-zinc-500" interval="preserveStartEnd" />
        <YAxis allowDecimals={false} tick={axis} className="text-zinc-500" />
        <Tooltip {...tt} labelFormatter={(l) => fmt(String(l))} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Bar dataKey="positive" name="Positive" stackId="s" fill="#10b981" isAnimationActive={false} />
        <Bar dataKey="neutral" name="Neutral" stackId="s" fill="#a1a1aa" isAnimationActive={false} />
        <Bar dataKey="negative" name="Negative" stackId="s" fill="#ef4444" radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
