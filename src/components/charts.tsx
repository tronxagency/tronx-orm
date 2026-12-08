"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from "recharts";

type TrendPoint = { date: string; count: number; avgRating: number; sentiment: number };
const axis = { fontSize: 11, fill: "currentColor" };
const tooltipStyle = { contentStyle: { borderRadius: 10, fontSize: 12, background: "var(--tt-bg, #fff)", color: "#111" } };
const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });

export function RatingTrendChart({ data }: { data: TrendPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ left: -20, right: 8, top: 8 }}>
        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
        <XAxis dataKey="date" tickFormatter={fmt} tick={axis} className="text-zinc-500" />
        <YAxis domain={[1, 5]} tick={axis} className="text-zinc-500" />
        <Tooltip {...tooltipStyle} labelFormatter={(l) => fmt(String(l))} />
        <Line type="monotone" dataKey="avgRating" name="Avg rating" stroke="#7c3aed" strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function VolumeChart({ data }: { data: TrendPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ left: -20, right: 8, top: 8 }}>
        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
        <XAxis dataKey="date" tickFormatter={fmt} tick={axis} className="text-zinc-500" />
        <YAxis allowDecimals={false} tick={axis} className="text-zinc-500" />
        <Tooltip {...tooltipStyle} labelFormatter={(l) => fmt(String(l))} />
        <Bar dataKey="count" name="Reviews" fill="#8b5cf6" radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function SentimentChart({ data }: { data: TrendPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ left: -20, right: 8, top: 8 }}>
        <defs>
          <linearGradient id="sent" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity={0.5} />
            <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
        <XAxis dataKey="date" tickFormatter={fmt} tick={axis} className="text-zinc-500" />
        <YAxis domain={[-1, 1]} tick={axis} className="text-zinc-500" />
        <Tooltip {...tooltipStyle} labelFormatter={(l) => fmt(String(l))} />
        <Area type="monotone" dataKey="sentiment" name="Sentiment" stroke="#10b981" fill="url(#sent)" strokeWidth={2} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

const STAR_COLORS: Record<number, string> = { 5: "#10b981", 4: "#84cc16", 3: "#f59e0b", 2: "#f97316", 1: "#ef4444" };

export function DistributionChart({ data }: { data: { rating: number; count: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} layout="vertical" margin={{ left: -10, right: 16 }}>
        <XAxis type="number" allowDecimals={false} tick={axis} className="text-zinc-500" />
        <YAxis type="category" dataKey="rating" tickFormatter={(v) => `${v}★`} tick={axis} className="text-zinc-500" width={40} />
        <Tooltip {...tooltipStyle} />
        <Bar dataKey="count" name="Reviews" radius={[0, 4, 4, 0]} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.rating} fill={STAR_COLORS[d.rating]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
