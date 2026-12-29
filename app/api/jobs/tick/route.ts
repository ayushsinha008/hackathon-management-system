import webPush from "web-push";
import { errorResponse, supabaseForJobs } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type ClaimedJob = {
  id: string;
  kind: string;
  payload: { notificationId?: string };
  attempts: number;
};

/**
 * Called every minute by Supabase pg_cron through pg_net. The database creates
 * due alerts and claims outbox work; this route delivers web-push messages.
 * In-app notification rows already exist, so push failure never loses the
 * announcement itself.
 */
export async function POST(request: Request) {
  const expected = process.env.JOB_TICK_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!expected || supplied !== expected) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = supabaseForJobs();
  const { data, error } = await supabase.rpc("run_minute_jobs", { batch_size: 200 });
  if (error) return errorResponse(error);

  const jobs = (data?.claimed ?? []) as ClaimedJob[];
  let delivered = 0;
  let failed = 0;

  if (jobs.length && process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    webPush.setVapidDetails(
      process.env.VAPID_SUBJECT ?? "mailto:organizer@example.com",
      process.env.VAPID_PUBLIC_KEY,
      process.env.VAPID_PRIVATE_KEY,
    );
  }

  for (const job of jobs) {
    try {
      if (job.kind === "notification" && job.payload.notificationId) {
        delivered += await deliverNotification(supabase, job.payload.notificationId);
      }
      await supabase.rpc("complete_outbox_job", { job_id: job.id });
    } catch (jobError) {
      failed += 1;
      await supabase.rpc("fail_outbox_job", {
        job_id: job.id,
        error_message: jobError instanceof Error ? jobError.message : "Unknown job failure",
      });
    }
  }

  return Response.json({
    alertsCreated: data?.alertsCreated ?? 0,
    jobsClaimed: jobs.length,
    pushDelivered: delivered,
    jobsFailed: failed,
  });
}

async function deliverNotification(
  supabase: ReturnType<typeof supabaseForJobs>,
  notificationId: string,
): Promise<number> {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return 0;

  const [{ data: notification, error: notificationError }, { data: recipients, error: recipientError }] =
    await Promise.all([
      supabase.from("notifications").select("id,title,body,emergency").eq("id", notificationId).single(),
      supabase.from("notification_recipients").select("user_id").eq("notification_id", notificationId),
    ]);
  if (notificationError) throw notificationError;
  if (recipientError) throw recipientError;

  const userIds = (recipients ?? []).map((recipient) => recipient.user_id);
  if (!userIds.length) return 0;

  const { data: subscriptions, error: subscriptionError } = await supabase
    .from("push_subscriptions")
    .select("id,user_id,endpoint,keys")
    .in("user_id", userIds);
  if (subscriptionError) throw subscriptionError;

  let delivered = 0;
  const payload = JSON.stringify({
    title: notification.title,
    body: notification.body,
    emergency: notification.emergency,
    notificationId: notification.id,
  });

  for (const subscription of subscriptions ?? []) {
    try {
      await webPush.sendNotification(
        { endpoint: subscription.endpoint, keys: subscription.keys },
        payload,
        { urgency: notification.emergency ? "high" : "normal", TTL: 3600 },
      );
      delivered += 1;
      await supabase
        .from("notification_recipients")
        .update({ delivered_at: new Date().toISOString() })
        .eq("notification_id", notificationId)
        .eq("user_id", subscription.user_id);
    } catch (pushError) {
      const status = (pushError as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await supabase.from("push_subscriptions").delete().eq("id", subscription.id);
      }
      // Other push failures are per-device; the in-app row remains available.
    }
  }
  return delivered;
}
