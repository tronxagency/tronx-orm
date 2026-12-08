export type WidgetType =
  | "kpi"
  | "rating_trend"
  | "volume_chart"
  | "sentiment_trend"
  | "distribution"
  | "unreplied_list"
  | "recent_reviews"
  | "keyword_cloud"
  | "client_leaderboard"
  | "location_table";

export type KpiMetric = "avgRating" | "total" | "responseRate" | "avgResponseHours" | "unreplied" | "pendingApproval" | "suspected" | "positivePct";

export interface Widget {
  id: string;
  type: WidgetType;
  title?: string;
  metric?: KpiMetric;
}

export const WIDGET_CATALOG: { type: WidgetType; label: string; wide?: boolean }[] = [
  { type: "kpi", label: "KPI card" },
  { type: "rating_trend", label: "Rating trend", wide: true },
  { type: "volume_chart", label: "Review volume", wide: true },
  { type: "sentiment_trend", label: "Sentiment trend", wide: true },
  { type: "distribution", label: "Rating distribution" },
  { type: "unreplied_list", label: "Unreplied reviews", wide: true },
  { type: "recent_reviews", label: "Recent reviews", wide: true },
  { type: "keyword_cloud", label: "Keyword cloud" },
  { type: "client_leaderboard", label: "Client leaderboard", wide: true },
  { type: "location_table", label: "Location breakdown", wide: true },
];

export const KPI_METRICS: { metric: KpiMetric; label: string }[] = [
  { metric: "avgRating", label: "Average rating" },
  { metric: "total", label: "Review volume" },
  { metric: "responseRate", label: "Response rate" },
  { metric: "avgResponseHours", label: "Avg response time" },
  { metric: "unreplied", label: "Unreplied" },
  { metric: "pendingApproval", label: "Awaiting approval" },
  { metric: "suspected", label: "Suspected fake" },
  { metric: "positivePct", label: "Positive sentiment" },
];

let counter = 0;
export function newWidgetId() {
  counter++;
  return `w_${Date.now().toString(36)}_${counter}_${Math.random().toString(36).slice(2, 6)}`;
}

export function defaultWidgets(): Widget[] {
  return [
    { id: newWidgetId(), type: "kpi", metric: "avgRating" },
    { id: newWidgetId(), type: "kpi", metric: "total" },
    { id: newWidgetId(), type: "kpi", metric: "responseRate" },
    { id: newWidgetId(), type: "kpi", metric: "unreplied" },
    { id: newWidgetId(), type: "rating_trend" },
    { id: newWidgetId(), type: "distribution" },
    { id: newWidgetId(), type: "volume_chart" },
    { id: newWidgetId(), type: "keyword_cloud" },
    { id: newWidgetId(), type: "client_leaderboard" },
    { id: newWidgetId(), type: "unreplied_list" },
  ];
}

export function isWidgetType(t: string): t is WidgetType {
  return WIDGET_CATALOG.some((w) => w.type === t);
}
