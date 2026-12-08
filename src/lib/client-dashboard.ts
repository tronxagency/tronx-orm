import { db } from "./db";
import { newWidgetId, type Widget } from "./widgets";

export function clientDefaultWidgets(): Widget[] {
  return [
    { id: newWidgetId(), type: "kpi", metric: "avgRating" },
    { id: newWidgetId(), type: "kpi", metric: "total" },
    { id: newWidgetId(), type: "kpi", metric: "responseRate" },
    { id: newWidgetId(), type: "kpi", metric: "unreplied" },
    { id: newWidgetId(), type: "rating_trend" },
    { id: newWidgetId(), type: "sentiment_trend" },
    { id: newWidgetId(), type: "recent_reviews" },
    { id: newWidgetId(), type: "unreplied_list" },
    { id: newWidgetId(), type: "distribution" },
    { id: newWidgetId(), type: "keyword_cloud" },
  ];
}

/** Every client login gets a default, client-scoped dashboard (created once). */
export async function ensureClientDashboard(user: { id: string; clientId: string | null }) {
  const existing = await db.dashboard.findFirst({ where: { userId: user.id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  if (existing) return existing;
  return db.dashboard.create({
    data: {
      userId: user.id,
      name: "My reputation dashboard",
      description: "Ratings, reviews and replies for your business",
      clientIds: JSON.stringify(user.clientId ? [user.clientId] : []),
      rangeDays: 30,
      widgets: JSON.stringify(clientDefaultWidgets()),
    },
  });
}
