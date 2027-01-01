import { lstat, open, readFile, rename, unlink } from "node:fs/promises";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";

const target = fileURLToPath(new URL("../.env.local", import.meta.url));
const key = "GOOGLE_FORMS_REFRESH_TOKEN";
const check = ok => { if (!ok) throw new Error("Local configuration unavailable"); };

async function snapshot() {
  const info = await lstat(target);
  check(info.isFile() && info.nlink === 1);
  if (process.getuid) check(info.uid === process.getuid() && !(info.mode & 0o077));
  const raw = await readFile(target);
  const text = raw.toString("utf8");
  check(Buffer.from(text).equals(raw) && !text.includes("\0"));
  return text;
}

export async function prepareTokenFile(mode) {
  const original = await snapshot();
  const before = parseEnv(original);
  for (const name of [key,"GOOGLE_FORMS_CLIENT_ID","GOOGLE_FORMS_CLIENT_SECRET","GOOGLE_FORMS_REDIRECT_URI"]) {
    check(Object.hasOwn(before,name) && before[name] === process.env[name]);
  }
  check(mode === "initialize" ? before[key] === "" : mode === "rotate" && !!before[key]);
  check(original.match(/^[ \t]*(?:export[ \t]+)?GOOGLE_FORMS_REFRESH_TOKEN[ \t]*=/gm)?.length === 1);
  const line = /^([ \t]*GOOGLE_FORMS_REFRESH_TOKEN[ \t]*=)(?:"[^"\r\n]*"|'[^'\r\n]*'|[A-Za-z0-9._~+\/=-]*)[ \t]*(?=\r?$)/m;
  check(line.test(original));

  return async token => {
    check(/^[A-Za-z0-9._~+\/-]+=*$/.test(token) && token !== before[key]);
    const updated = original.replace(line, (_,prefix) => prefix + token);
    const after = parseEnv(updated);
    check(after[key] === token && Object.keys(before).length === Object.keys(after).length &&
      Object.keys(before).every(k => k === key || before[k] === after[k]));
    const lock = target + ".forms.lock";
    const file = await open(lock,"wx",0o600);
    let saved = false;
    try {
      try {
        await file.writeFile(updated);
        await file.sync();
      } finally { await file.close(); }
      check(await snapshot() === original);
      await rename(lock,target);
      saved = true;
    } finally {
      if (!saved) await unlink(lock).catch(()=>{});
    }
  };
}
