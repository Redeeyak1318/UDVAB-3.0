// Node-only protocol shared by the server-only service and the Node 24 launcher.
// Use fixed endpoints outside Next's fetch cache and development fetch tracing.
import { request } from "node:https";

export const formsAccount = "udvab.ieeedu@gmail.com";
export const localCallback = "http://localhost:3000/api/google/forms/callback";
export const formsScopes = [
  "openid", "email",
  "https://www.googleapis.com/auth/forms.body.readonly",
  "https://www.googleapis.com/auth/forms.responses.readonly",
] as const;

export type Failure = "configuration" | "required" | "expired" | "unavailable" | "identity" | "scopes";
export class FormsFailure extends Error {
  readonly reason: Failure;
  constructor(reason: Failure) {
    super("Forms connection failed");
    this.reason = reason;
  }
}

export function formsClient() {
  const id = process.env.GOOGLE_FORMS_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_FORMS_CLIENT_SECRET?.trim();
  const uri = process.env.GOOGLE_FORMS_REDIRECT_URI;
  if (!id || !secret || uri !== localCallback) throw new FormsFailure("configuration");
  return { id, secret, uri };
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Never forward an exception from the transport or include the response in an error.
async function google(input: { body: string } | { bearer: string }) {
  try {
    return await new Promise<Record<string,unknown>>((resolve, reject) => {
      const fail = () => reject(new FormsFailure("unavailable"));
      const token = "body" in input;
      const req = request(token ? "https://oauth2.googleapis.com/token" : "https://openidconnect.googleapis.com/v1/userinfo", {
        method: token ? "POST" : "GET",
        signal: AbortSignal.timeout(10000),
        headers: token ? { "Content-Type":"application/x-www-form-urlencoded" } :
          { Authorization:"Bearer " + input.bearer },
      }, response => {
        let body = "";
        response.setEncoding("utf8");
        response.on("error", fail);
        response.on("data", (chunk:string) => {
          body += chunk;
          if (body.length > 65536) { response.destroy(); fail(); }
        });
        response.on("end", () => {
          try {
            const code = response.statusCode;
            if (!token && code === 401) return reject(new FormsFailure("expired"));
            const result: unknown = JSON.parse(body);
            if (!record(result)) return fail();
            if (token && code === 400 && result.error === "invalid_grant") return reject(new FormsFailure("expired"));
            if (token && result.error === "invalid_client") return reject(new FormsFailure("configuration"));
            if (code !== 200) return fail();
            resolve(result);
          } catch { fail(); }
        });
      });
      req.on("error", fail);
      req.end(token ? input.body : undefined);
    });
  } catch (error) {
    throw error instanceof FormsFailure ? error : new FormsFailure("unavailable");
  }
}

export async function checkIdentity(access: string) {
  const info = await google({bearer: access});
  if (typeof info.sub !== "string" || !info.sub || info.email_verified !== true ||
      typeof info.email !== "string" || info.email.toLowerCase() !== formsAccount) {
    throw new FormsFailure("identity");
  }
  return info.sub;
}

async function exchange(params: Record<string,string>) {
  const { id, secret } = formsClient();
  const started = Date.now();
  const result = await google({body:new URLSearchParams({client_id:id,client_secret:secret,...params}).toString()});
  if (typeof result.access_token !== "string" || !result.access_token || result.token_type !== "Bearer" ||
      typeof result.expires_in !== "number" || !Number.isFinite(result.expires_in) || result.expires_in <= 60) {
    throw new FormsFailure("unavailable");
  }
  // Google normalizes the OIDC email shorthand in token responses.
  const granted = new Set(typeof result.scope === "string" ? result.scope.trim().split(/\s+/).map(scope =>
    scope === "https://www.googleapis.com/auth/userinfo.email" ? "email" : scope) : []);
  if (granted.size !== formsScopes.length || !formsScopes.every(scope=>granted.has(scope))) throw new FormsFailure("scopes");
  const subject = await checkIdentity(result.access_token);
  return { subject, access:result.access_token, expires:started + Math.min(result.expires_in,3600)*1000 - 60000,
    refresh:typeof result.refresh_token==="string" ? result.refresh_token : null };
}

export async function refreshForms(refresh: string) {
  if (!refresh) throw new FormsFailure("required");
  const {access,expires,subject} = await exchange({grant_type:"refresh_token",refresh_token:refresh});
  return {access,expires,subject};
}

// Only the explicit localhost utility invokes the authorization-code exchange.
export async function bootstrapForms(code:string, verifier:string) {
  const grant = await exchange({grant_type:"authorization_code",code,code_verifier:verifier,redirect_uri:localCallback});
  if (!grant.refresh) throw new FormsFailure("required");
  const refreshed = await refreshForms(grant.refresh);
  if (refreshed.subject !== grant.subject) throw new FormsFailure("identity");
  return grant.refresh;
}
