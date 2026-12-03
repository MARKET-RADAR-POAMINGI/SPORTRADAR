// Cifratura dello stato: AES-256-GCM, chiave derivata da utente+password con PBKDF2-SHA256.
// Stesso formato letto dal cruscotto nel browser (WebCrypto). Lo stato pubblicato su GitHub è sempre cifrato.
import fs from "node:fs";
import { webcrypto as crypto } from "node:crypto";

const ITER = 250000;
const b64 = (u8) => Buffer.from(u8).toString("base64");
const unb64 = (s) => new Uint8Array(Buffer.from(s, "base64"));

async function deriveKey(user, pass, salt, iter, usage){
  const km = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(user).trim().toLowerCase() + "::" + pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, km, { name: "AES-GCM", length: 256 }, false, usage);
}

export async function seal(text, user, pass){
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(user, pass, salt, ITER, ["encrypt"]);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
  return JSON.stringify({ v: 1, kdf: "PBKDF2-SHA256", iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(new Uint8Array(ct)) });
}

export async function open(envelopeJson, user, pass){
  const e = JSON.parse(envelopeJson);
  const key = await deriveKey(user, pass, unb64(e.salt), e.iter, ["decrypt"]);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(e.iv) }, key, unb64(e.ct));
  return new TextDecoder().decode(pt);
}

// CLI: node engine/vault.mjs seal|open <input> <output>   (DASH_USER e DASH_PASS dall'ambiente)
if(import.meta.url === "file://" + process.argv[1]){
  const [cmd, inp, out] = process.argv.slice(2);
  const u = process.env.DASH_USER, p = process.env.DASH_PASS;
  if(!u || !p){ console.error("Mancano i secret DASH_USER e DASH_PASS: lo stato non viene pubblicato (non lo pubblico mai in chiaro)."); process.exit(2); }
  try{
    const src = fs.readFileSync(inp, "utf8");
    fs.writeFileSync(out, cmd === "seal" ? await seal(src, u, p) : await open(src, u, p));
  }catch(e){ console.error("vault " + cmd + " fallito: " + e.message); process.exit(1); }
}
