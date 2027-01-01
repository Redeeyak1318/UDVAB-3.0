import "server-only";
import { createHash } from "node:crypto";
import { formsClient, FormsFailure, refreshForms, checkIdentity } from "@/lib/google/forms-oauth";
import { requireOwner } from "./team";

type Grant = Awaited<ReturnType<typeof refreshForms>>;
let cached: {key:string; grant:Grant} | undefined;
let pending: {key:string; promise:Promise<Grant>} | undefined;

async function verifiedGrant(force:boolean) {
  const client = formsClient();
  const refresh = process.env.GOOGLE_FORMS_REFRESH_TOKEN?.trim();
  if (!refresh) throw new FormsFailure("required");
  const key = createHash("sha256").update(JSON.stringify([client.id,client.secret,refresh])).digest("hex");
  if (pending?.key === key) return pending.promise;
  if (!force && cached?.key === key && cached.grant.expires > Date.now()) {
    const grant = cached.grant;
    try {
      if (await checkIdentity(grant.access) !== grant.subject) throw new FormsFailure("identity");
      return grant;
    } catch (error) {
      cached = undefined;
      if (!(error instanceof FormsFailure && error.reason==="expired")) throw error;
    }
  }
  cached = undefined;
  const promise = refreshForms(refresh);
  pending = {key,promise};
  try {
    const grant = await promise;
    if (pending?.promise===promise) cached = {key,grant};
    return grant;
  } finally {
    if (pending?.promise===promise) pending=undefined;
  }
}

export type Connection = "configuration" | "required" | "connected" | "expired" | "unavailable";
export async function formsConnection(force=false):Promise<Connection> {
  await requireOwner();
  try {
    await verifiedGrant(force);
    return "connected";
  } catch (error) {
    if (!(error instanceof FormsFailure)) return "unavailable";
    if (error.reason==="identity" || error.reason==="scopes") return "required";
    return error.reason;
  }
}
