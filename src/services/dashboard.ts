import "server-only";
import { formUrl } from "@/lib/events/registration";
import { origins } from "./managed-updates";
import { allRows } from "./managed-events";
import { createClient as publicClient } from "@supabase/supabase-js";
import { requireOrganizer } from "@/lib/auth/authorization";
import { canAdminister } from "@/lib/auth/organizer";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfig } from "@/lib/supabase/config";
import { effectivePublication, nextRegistrationChange, type EventSummary } from "@/lib/events/management";

type Failure = "Permission denied" | "Unavailable";
export type Result<T> = { value: T; error: null } | { value: null; error: Failure };
type ResponseInfo = { error: { code: string } | null; status: number };

function failure(response?: ResponseInfo): Result<never> {
  return { value: null, error: response?.error?.code === "42501" || response?.status === 403 ||
    response?.status === 401 ? "Permission denied" : "Unavailable" };
}

async function count(query: PromiseLike<ResponseInfo & { count: number | null }>): Promise<Result<number>> {
  try {
    const result = await query;
    if (result.error || result.count === null) return failure(result);
    return { value: result.count, error: null };
  } catch { return failure(); }
}

async function rows<T>(query: PromiseLike<ResponseInfo & { data: T[] | null }>): Promise<Result<T[]>> {
  try {
    const result = await query;
    if (result.error || !result.data) return failure(result);
    return { value: result.data, error: null };
  } catch { return failure(); }
}

// Staff RLS deliberately includes hidden rows. Use anonymous RLS for public
// totals so linked notices, scheduled releases and expirations follow migration 002.
function publishedReader() {
  const { url, key } = supabaseConfig();
  return publicClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
}

async function accepting(db: ReturnType<typeof publishedReader>, now: string): Promise<Result<number> & { nextChange?: number | null }> {
  // A timed window alone does not prove that a form exists. Limit parallel
  // calls to the single-event RPC and never return form URLs to the client.
  try {
    let total = 0;
    let offset = 0;
    const snapshot = Date.parse(now);
    let nextChange: number | null = null;
    for (;;) {
      const candidates = await db.from("events").select("id,registration_opens_at,registration_deadline,ends_at", { count: "exact" })
        .or("registration_status_override.eq.open,and(registration_status_override.is.null,registration_opens_at.not.is.null,registration_deadline.not.is.null)")
        .or("registration_required.is.null,registration_required.eq.true")
        .is("schedule_override", null)
        .or("ends_at.is.null,ends_at.gt." + now)
        .or("registration_deadline.is.null,registration_deadline.gt." + now)
        .order("id").range(offset, offset + 99);
      if (candidates.error || candidates.count === null || !candidates.data) return failure(candidates);
      // Include future openings for the timer, but only check eligible forms.
      const eligible = candidates.data.filter(event => {
        nextChange = nextRegistrationChange(event, snapshot, nextChange);
        return !event.registration_opens_at || Date.parse(event.registration_opens_at) <= snapshot;
      });
      for (let i = 0; i < eligible.length; i += 6) {
        const batch = await Promise.all(eligible.slice(i, i + 6).map(({ id }) =>
          db.rpc("registration_form", { event_id: id })));
        for (const check of batch) {
          if (check.error) return failure(check);
          if (typeof check.data === "string" && formUrl(check.data)) total++;
        }
      }
      offset += candidates.data.length;
      if (offset >= candidates.count) return { value: total, error: null, nextChange };
      if (!candidates.data.length) return failure();
    }
  } catch { return failure(); }
}

const exact = { count: "exact", head: true } as const;
type Audit = { action: string; actor_id: string; created_at: string };

async function administration(db: Awaited<ReturnType<typeof createClient>>, now: string) {
  const { role, user } = await requireOrganizer();
  if (!canAdminister(role)) return null;
  const [admins, invites, log] = await Promise.all([
    count(db.from("admin_members").select("user_id", exact).eq("active", true).eq("role", "admin")),
    count(db.from("admin_invitations").select("id", exact).is("accepted_at", null)
      .is("revoked_at", null).gt("expires_at", now)),
    rows<Audit>(db.from("audit_logs").select("action,actor_id,created_at").order("created_at", { ascending: false }).limit(5)),
  ]);
  const activity = log.value?.map(row => ({
    action: row.action, time: row.created_at, actor: row.actor_id === user.id ? "You" : "Organizer",
  }));
  return { admins, invites, activity, error: log.error };
}

type Upcoming = { title: string; starts_at: string; venue: string | null };
type Update = Pick<EventSummary,"id"|"title"|"category"|"publication_status"|"updated_at"|"published_at"|"expires_at">;
async function recentUpdates(db: Awaited<ReturnType<typeof createClient>>, now:string) {
  try {
    const [rows,history]=await Promise.all([
      allRows<Update>(offset=>db.from("announcements").select("id,title,category,publication_status,updated_at,published_at,expires_at",{count:"exact"})
        .order("updated_at",{ascending:false}).order("id").range(offset,offset+499)),origins(db)
    ]);
    const states=rows.map(row=>({...row,...effectivePublication(row,Date.parse(now))}));
    return {
      automatic:{value:states.filter(row=>row.effective==="draft" && history.get(row.id)?.automatic).length,error:null},
      updates:{value:states.slice(0,5).map(row=>({...row,publication_status:row.effective})),error:null},
      next:states.reduce((n,row)=>Math.min(n,row.nextChange ?? Infinity),Infinity)
    };
  } catch {return {automatic:failure(),updates:failure(),next:Infinity};}
}

async function nextEvents(db: ReturnType<typeof publishedReader>, now: string): Promise<{
  upcoming: Result<number>; events: Result<Upcoming[]>;
}> {
  try {
    const result = await db.from("events").select("title,starts_at,venue", { count: "exact" })
      .gt("starts_at", now).not("ends_at", "is", null).is("schedule_override", null)
      .order("starts_at").order("id").limit(5);
    if (result.error || !result.data) return { upcoming: failure(result), events: failure(result) };
    return {
      upcoming: result.count === null ? failure() : { value: result.count, error: null },
      events: { value: result.data, error: null },
    };
  } catch { return { upcoming: failure(), events: failure() }; }
}

// Anonymous RLS supplies the live count but cannot see pending releases.
async function nextPublicationChange(db: Awaited<ReturnType<typeof createClient>>, now: string) {
  type Window = Pick<EventSummary, "publication_status" | "published_at" | "expires_at">;
  const candidates = db.from("events").select("publication_status,published_at,expires_at")
    .in("publication_status", ["scheduled", "published"]);
  const [release, expiry] = await Promise.all([
    rows<Window>(candidates.gt("published_at", now).or("expires_at.is.null,expires_at.gt." + now)
      .order("published_at").limit(1)),
    rows<Window>(db.from("events").select("publication_status,published_at,expires_at")
      .in("publication_status", ["scheduled", "published"]).lte("published_at", now)
      .gt("expires_at", now).order("expires_at").limit(1)),
  ]);
  let next: number | null = null;
  for (const row of [...(release.value ?? []), ...(expiry.value ?? [])]) {
    const { nextChange } = effectivePublication(row, Date.parse(now));
    if (nextChange !== null && (next === null || nextChange < next)) next = nextChange;
  }
  return next;
}

export async function dashboardOverview() {
  await requireOrganizer();
  const db = await createClient();
  const published = publishedReader();
  const now = new Date().toISOString();
  const [total, live, drafts, open, announcements, schedule, news, admin, publicationChange] = await Promise.all([
    count(db.from("events").select("id", exact)),
    count(published.from("events").select("id", exact)),
    count(db.from("events").select("id", exact).eq("publication_status", "draft")),
    accepting(published, now),
    count(published.from("announcements").select("id", exact)),
    nextEvents(published, now),
    recentUpdates(db,now),
    administration(db, now),
    nextPublicationChange(db, now),
  ]);
  const nextChange = Math.min(news.next, publicationChange ?? Infinity, open.nextChange ?? Infinity);
  return { now, total, live, drafts, open, announcements, ...schedule, updates:news.updates, automatic:news.automatic, admin,
    nextChange: Number.isFinite(nextChange) ? nextChange : null };
}
