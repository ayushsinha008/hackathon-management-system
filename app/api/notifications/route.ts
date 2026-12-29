import { errorResponse, supabaseForRequest } from "@/lib/supabase/server";

/**
 * Creates a notification and its recipient snapshot in one database
 * transaction. Delivery is handled later by the outbox job, so a slow push
 * provider cannot block the admin screen.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body?.title || !body?.body || typeof body?.audience !== "object") {
    return Response.json({ error: "title, body and audience are required" }, { status: 400 });
  }

  const { data, error } = await supabaseForRequest(request).rpc("create_notification", {
    p_title: String(body.title),
    p_body: String(body.body),
    p_audience: body.audience,
    p_scheduled_at: body.scheduledAt ?? null,
    p_emergency: Boolean(body.emergency),
  });
  return error ? errorResponse(error) : Response.json({ notificationId: data }, { status: 201 });
}
