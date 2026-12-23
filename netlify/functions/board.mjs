import { getStore } from "@netlify/blobs";
export const config = { path: "/api/board" };
const clean = (v, n) => String(v ?? "").trim().slice(0, n);
const LIMIT = 5;

async function sendModerationEmail(to, title) {
  if (!to || !process.env.RESEND_API_KEY || !process.env.FROM_EMAIL) {
    console.warn("Moderation email not sent: set RESEND_API_KEY and FROM_EMAIL in Netlify.");
    return;
  }
  const text = `Your noticeboard post "${title}" has been taken down because it received five thumbs-down votes. If you would like to appeal, email andrewcrampton@icloud.com.`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.FROM_EMAIL, to: [to], subject: "Your Stockton Signpost post was taken down", text })
  });
  if (!response.ok) console.error("Moderation email failed", await response.text());
}
async function alertOwner(message) {
  try {
    await fetch(new URL("/alert.html", process.env.URL), { method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ "form-name": "post-alert", message }) });
  } catch (e) { console.error("Alert not sent", e); }
}

export default async (req) => {
  const store = getStore({ name: "board", consistency: "strong" });
  const admin = !!process.env.ADMIN_KEY && req.headers.get("x-admin-key") === process.env.ADMIN_KEY;
  const keys = async prefix => (await store.list({ prefix })).blobs.map(b => b.key);
  const tally = (votes, id) => {
    const mine = votes.filter(k => k.split("/")[1] === id);
    return { up: new Set(mine.filter(k => k.endsWith("/up"))).size, down: new Set(mine.filter(k => k.endsWith("/down"))).size };
  };
  if (req.method === "GET") {
    const items = (await Promise.all((await keys("item/")).map(k => store.get(k, { type: "json" })))).filter(Boolean);
    const votes = await keys("vote/");
    const all = items.sort((a, b) => a.at - b.at).map(i => ({ ...i, ...tally(votes, i.id) }));
    if (new URL(req.url).searchParams.has("admin"))
      return admin ? Response.json(all.reverse()) : new Response("No", { status: 401 });
    const shown = all.map(i => { const { email, ...publicItem } = i; return i.hidden ? { id:i.id, at:i.at, parent:i.parent, type:i.type, title:i.title, name:i.name, hidden:true, replies:[] } : publicItem; });
    return Response.json(shown.filter(i => !i.parent).reverse()
      .map(p => ({ ...p, replies: shown.filter(r => r.parent === p.id) })));
  }
  const d = await req.json().catch(() => null);
  if (!d) return new Response("Bad request", { status: 400 });
  if (req.method === "PATCH" || req.method === "DELETE") {
    if (!admin) return new Response("No", { status: 401 });
    const item = await store.get("item/" + d.id, { type: "json" });
    if (!item) return new Response("Not found", { status: 404 });
    if (req.method === "DELETE") await store.delete("item/" + item.id);
    else await store.setJSON("item/" + item.id, { ...item, hidden: false, kept: true });
    return Response.json({});
  }
  if (req.method !== "POST" || d.website) return new Response("No", { status: 400 });
  if (d.vote) {
    const id = clean(d.id, 40), voter = clean(d.voter, 40);
    const item = await store.get("item/" + id, { type: "json" });
    if (!item || item.hidden || !/^[a-z0-9-]{8,40}$/i.test(voter) || !["up", "down"].includes(d.vote)) return new Response("No", { status: 400 });
    if ((await keys(`vote/${id}/${voter}/`)).length) return new Response("Already voted", { status: 409 });
    await store.set(`vote/${id}/${voter}/${d.vote}`, "1");
    if (d.vote === "down" && clean(d.reason, 500)) {
      const reply = { id:crypto.randomUUID(), parent:id, at:Date.now(), name:"A village reader", text:clean(d.reason,500) };
      await store.setJSON("item/" + reply.id, reply);
    }
    const count = tally(await keys(`vote/${id}/`), id);
    if (count.down >= LIMIT && !item.hidden && !item.kept) {
      item.hidden = true;
      await store.setJSON("item/" + id, item);
      await sendModerationEmail(item.email, item.title || "your post");
      await alertOwner(`Taken down after ${count.down} down votes. ${item.name}: ${item.title || ""} ${item.text}`);
    }
    return Response.json({ ...count, hidden: !!item.hidden });
  }
  const item = { id: crypto.randomUUID(), at: Date.now(), name: clean(d.name, 40), text: clean(d.text, d.parent ? 500 : 800) };
  if (d.parent) item.parent = clean(d.parent, 40);
  else Object.assign(item, { title: clean(d.title, 80), type: ["Note", "News", "Event"].includes(d.type) ? d.type : "Note", email: clean(d.email, 254).toLowerCase() });
  if (item.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email)) return new Response("Invalid email", { status: 400 });
  if (!item.name || !item.text || (!item.parent && !item.title)) return new Response("Missing", { status: 400 });
  await store.setJSON("item/" + item.id, item);
  const { email, ...publicItem } = item;
  return Response.json({ ...publicItem, up: 0, down: 0, replies: [] }, { status: 201 });
};
