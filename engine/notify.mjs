// Avviso opzionale su Telegram (secret TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID). Senza chiavi non fa nulla.
export async function telegram(env, text){
  if(!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return false;
  try{
    const r = await fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/sendMessage", {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true })
    });
    return r.ok;
  }catch(e){ return false; }
}
