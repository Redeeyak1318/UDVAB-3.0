import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import ssr from "@supabase/ssr";
import { cookieOptions, supabaseConfig } from "../src/lib/supabase/config.ts";
import { bootstrapForms, formsClient, FormsFailure, formsScopes, localCallback } from "../src/lib/google/forms-oauth.ts";
import { prepareTokenFile } from "./forms-token-file.mjs";

const mode = process.argv[2]?.slice(2);
const origin = new URL(localCallback).origin;
const dashboard = "/manage/dashboard/registrations/forms";
const prefix = "/api/google/forms/";
const random = () => randomBytes(32).toString("base64url");
const cookie = (value, age) => "udvab-forms=" + value + "; Path=" + prefix + "; HttpOnly; SameSite=Lax; Secure; Max-Age=" + age;
let transaction, timer;
let busy = false;
let finished = false;

// Only fixed check names are logged. Never include request or provider data.
function diagnostic(check) {
  if (process.env.NODE_ENV === "development") console.warn("[Forms setup] Rejected:", check);
}

function deny(res, check) {
  diagnostic(check);
  res.writeHead(403,{"Cache-Control":"no-store"}).end();
}

async function owner(req) {
  const {url,key} = supabaseConfig();
  const db = ssr.createServerClient(url,key,{
    cookieOptions,
    cookies:{
      getAll:()=>ssr.parseCookieHeader(req.headers.cookie ?? ""),
      setAll:()=>{ throw new Error("Sign in again"); },
    },
    global:{fetch:(input,init)=>fetch(input,{...init,cache:"no-store",signal:AbortSignal.timeout(10000)})},
  });
  const {data:{user},error} = await db.auth.getUser();
  if (error || !user) return null;
  const claims = (await db.auth.getClaims()).data?.claims;
  if (claims?.sub !== user.id || !claims.session_id) return null;
  const {data,error:lookup} = await db.from("admin_members").select("user_id,role,active")
    .eq("user_id",user.id).eq("active",true).maybeSingle();
  return !lookup && data?.role === "owner" && data.active === true && data.user_id === user.id
    ? user.id + ":" + claims.session_id : null;
}

async function authorize(req,res,path,save) {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'");
  const redirect = location => res.writeHead(303,{Location:location}).end();
  const result = reason => redirect(dashboard + "?result=" + reason);
  if (busy || finished) return result("restart");
  if (path === prefix+"start") {
    if (req.method !== "POST") return deny(res,"start method");
    if (!req.headers.origin) return deny(res,"missing Origin");
    if (req.headers.origin === "null") return deny(res,"opaque Origin");
    if (req.headers.origin !== origin) return deny(res,"Origin mismatch");
    const site = req.headers["sec-fetch-site"];
    if (site !== undefined && site !== "same-origin") return deny(res,"Sec-Fetch-Site");
    const session = await owner(req);
    if (!session) {
      diagnostic("Owner session");
      return result("session");
    }
    if (busy || finished) return result("restart");
    clearTimeout(timer);
    const tx = {session,state:random(),binding:random(),verifier:random(),expires:Date.now()+300000};
    transaction = tx;
    timer = setTimeout(()=>{transaction=undefined;},300000);
    const params = new URLSearchParams({
      client_id:formsClient().id,redirect_uri:localCallback,response_type:"code",
      scope:formsScopes.join(" "),access_type:"offline",prompt:"consent select_account",
      state:tx.state,code_challenge_method:"S256",
      code_challenge:createHash("sha256").update(tx.verifier).digest("base64url"),
    });
    res.setHeader("Set-Cookie",cookie(tx.binding,300));
    return redirect("https://accounts.google.com/o/oauth2/v2/auth?"+params);
  }
  if (path !== prefix+"callback" || req.method !== "GET") return res.writeHead(404).end();
  const tx = transaction;
  const query = new URL(req.url,origin).searchParams;
  const bindings = ssr.parseCookieHeader(req.headers.cookie ?? "").filter(c=>c.name==="udvab-forms");
  if (!tx || Date.now()>=tx.expires || query.getAll("state").length!==1 || query.get("state")!==tx.state ||
      bindings.length!==1 || bindings[0].value!==tx.binding) return result("session");
  transaction = undefined;
  clearTimeout(timer);
  busy = true;
  res.setHeader("Set-Cookie",cookie("",0));
  try {
    if (await owner(req)!==tx.session) return result("session");
    if (query.has("error") || query.getAll("code").length!==1 || !query.get("code")) return result("denied");
    const token = await bootstrapForms(query.get("code"),tx.verifier);
    if (await owner(req)!==tx.session || Date.now()>=tx.expires) return result("session");
    try { await save(token); } catch { return result("file"); }
    finished = true;
    console.info("Forms grant saved. Stop setup and restart the ordinary server.");
    return result("saved");
  } catch (error) {
    return result(error instanceof FormsFailure ? error.reason : "unavailable");
  } finally { busy = false; }
}

async function launch() {
  const root = fileURLToPath(new URL("../",import.meta.url));
  if (process.argv.length!==3 || !["--initialize","--rotate"].includes(process.argv[2]) ||
      process.env.CI || process.env.NODE_DEBUG || process.env.NODE_DEBUG_NATIVE || (process.env.NODE_ENV && process.env.NODE_ENV!=="development") ||
      await realpath(process.cwd())!==await realpath(root)) throw new Error();
  process.env.NODE_ENV="development";
  formsClient();
  const save = await prepareTokenFile(mode);
  process.env.UDVAB_LOCAL_FORMS_SETUP=mode;
  const {default:next} = await import("next");
  const app = next({dev:true,hostname:"localhost",port:3000});
  const handle = app.getRequestHandler();
  await app.prepare();
  const server = createServer(async (req,res)=>{
    try {
      if (req.socket.remoteAddress !== "127.0.0.1") return deny(res,"loopback address");
      if (req.headers.host !== "localhost:3000") return deny(res,"Host");
      if (Object.keys(req.headers).some(k=>k==="forwarded" || k.startsWith("x-forwarded-"))) {
        return deny(res,"forwarding headers");
      }
      if (!req.url.startsWith("/") || req.url.startsWith("//")) return deny(res,"request target");
      const path = req.url.split("?",1)[0];
      if (path.startsWith(prefix)) return await authorize(req,res,path,save);
      await handle(req,res);
    } catch {
      if (!res.headersSent) res.writeHead(503,{"Cache-Control":"no-store"});
      res.end();
    }
  });
  server.on("error",stop);
  server.listen(3000,"127.0.0.1",()=>console.info("Owner setup ready at "+origin+dashboard));
}

function stop() {
  console.error("Forms setup unavailable. Check local file permissions, configuration, mode and port.");
  process.exit(1);
}
launch().catch(stop);
