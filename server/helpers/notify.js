import { readSubs, sendPush } from "./push.js";

// Outbound alerts. Each channel is optional; whichever are configured all fire.
async function post(url, body, headers = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  } finally {
    clearTimeout(t);
  }
}

export function configuredChannels(a = {}) {
  const out = [];
  if (a.telegramToken && a.telegramChatId) out.push("Telegram");
  if (a.webhookUrl) out.push("Webhook");
  if (a.haUrl && a.haToken && a.haService) out.push("Home Assistant");
  if (readSubs().length) out.push("Phone");
  return out;
}

// Returns [{ channel, ok, error? }]. Never throws.
export async function sendAlert(title, message, a = {}) {
  const jobs = [];
  if (a.telegramToken && a.telegramChatId) {
    jobs.push(["Telegram", () => post(`https://api.telegram.org/bot${a.telegramToken}/sendMessage`, { chat_id: a.telegramChatId, text: `${title}\n${message}` })]);
  }
  if (a.webhookUrl) {
    // "text" suits Slack/Mattermost, "content" suits Discord.
    jobs.push(["Webhook", () => post(a.webhookUrl, { title, message, text: `${title}\n${message}`, content: `${title}\n${message}` })]);
  }
  if (a.haUrl && a.haToken && a.haService) {
    const [domain, service] = a.haService.split(".");
    jobs.push(["Home Assistant", () => post(`${a.haUrl.replace(/\/+$/, "")}/api/services/${domain}/${service}`, { title, message }, { Authorization: `Bearer ${a.haToken}` })]);
  }
  if (readSubs().length) {
    jobs.push(["Phone", async () => {
      const r = await sendPush(title, message);
      if (r.length && !r.some((x) => x.ok)) throw new Error(r[0].error || "no device accepted the notification");
    }]);
  }
  return Promise.all(jobs.map(async ([channel, run]) => {
    try {
      await run();
      return { channel, ok: true };
    } catch (err) {
      // Never echo the error text back as-is: Telegram's URL contains the bot token.
      return { channel, ok: false, error: err.name === "AbortError" ? "timed out" : String(err.message).replace(/bot[\w:-]+/g, "bot***") };
    }
  }));
}
