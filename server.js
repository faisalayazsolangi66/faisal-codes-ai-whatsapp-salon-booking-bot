// Zero-dependency Node server: owner dashboard + Meta webhook shape + /simulate demo.
// Honest limit: /simulate is a simulated webhook for demos — no live WhatsApp
// number is connected here. The /webhook endpoint already speaks the Meta
// Cloud API shape; add your tokens and a sendMessage call to go live.
const http = require('node:http');
const { SalonBot } = require('./bot');
const { SERVICES, fmt } = require('./salon');

function tomorrowIso() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Seed demo bookings so the dashboard is not empty on first run:
// one keratin blocking Usman's morning (10:00 AM–12:30 PM), one
// haircut+beard with Ali, and one cancelled booking (excluded from stats).
function seedDemo(bot) {
  const date = tomorrowIso();
  bot.salon.book({ date, start: 10 * 60, serviceIds: ['keratin'], name: 'Fatima Noor', phone: '+923001111111', stylistId: 'usman' });
  bot.salon.book({ date, start: 11 * 60, serviceIds: ['haircut', 'beard'], name: 'Ahmed Raza', phone: '+923002222222', stylistId: 'ali' });
  const c = bot.salon.book({ date, start: 14 * 60, serviceIds: ['beard'], name: 'Bilal Tariq', phone: '+923003333333', stylistId: 'bilal' });
  if (c.ok) bot.salon.cancel(c.booking.ref, '+923003333333');
  return date;
}

const json = (res, obj, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const body = (req) => new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } }); });
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rs = (n) => 'Rs ' + Number(n).toLocaleString('en-PK');

function createServer(bot) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/webhook' && req.method === 'GET') {
      // Meta verification handshake: echo the challenge only for our token.
      if (process.env.WHATSAPP_VERIFY_TOKEN &&
          url.searchParams.get('hub.verify_token') === process.env.WHATSAPP_VERIFY_TOKEN)
        return res.end(url.searchParams.get('hub.challenge') || '');
      res.writeHead(403); return res.end('bad verify token');
    }
    if (url.pathname === '/webhook' && req.method === 'POST') {
      const b = await body(req);
      const msg = b?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
      // In production, send this reply back via the WhatsApp Cloud API sendMessage call.
      if (msg?.text?.body) console.log('reply:', bot.handle('+' + msg.from, msg.text.body).reply);
      return json(res, { ok: true });
    }
    if (url.pathname === '/simulate' && req.method === 'POST') {
      const b = await body(req);
      const out = bot.handle(b.phone || '+923001111111', b.text || 'hi');
      return json(res, { reply: out.reply, booking: out.booking || null, cancelled: !!out.cancelled, handoff: !!out.handoff });
    }
    if (url.pathname === '/api/stats')
      // bookingList, not bookings: stats().bookings is the active count and
      // a same-named array key would silently overwrite it (smoke-test bug).
      return json(res, { ...bot.salon.stats(), bookingList: bot.salon.bookings });
    const s = bot.salon.stats();
    const rows = [...bot.salon.bookings]
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)
      .map(b => `<tr><td>${esc(b.ref)}</td><td>${esc(b.name)}</td><td>${b.serviceIds.map(id => esc(SERVICES[id].name)).join(' + ')}</td><td>${esc(b.stylistName)}</td><td>${esc(b.date)} ${fmt(b.start)}–${fmt(b.end)}</td><td>${rs(b.price)}</td><td>${b.depositDue ? rs(b.depositDue) : '—'}</td><td>${esc(b.status)}</td></tr>`).join('');
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<!doctype html><title>${esc(bot.businessName)} — Bookings</title>
<h1>✂️ ${esc(bot.businessName)} — WhatsApp Bookings</h1>
<p>Active bookings: ${s.bookings} · Chair minutes booked: ${s.chairMinutes} · Revenue booked: ${rs(s.revenue)}</p>
<table border="1" cellpadding="6" cellspacing="0"><tr><th>Ref</th><th>Customer</th><th>Services</th><th>Stylist</th><th>When</th><th>Total</th><th>Deposit due</th><th>Status</th></tr>${rows}</table>
<p>A visit is a basket of services done by one stylist — the whole visit must fit before 9:00 PM closing, and long visits (90+ min) ask a 25% deposit to hold the chair.</p>
<p>Try the simulated webhook: <code>curl -X POST localhost:3000/simulate -H 'Content-Type: application/json' -d '{"phone":"+923001111111","text":"hi"}'</code> · Stats JSON: <a href="/api/stats">/api/stats</a></p>
<p><em>Demo note: /simulate is a simulated webhook — no live WhatsApp number is connected in this starter. Bookings are in memory and reset on restart.</em></p>`);
  });
}

if (require.main === module) {
  const bot = new SalonBot({
    businessName: process.env.BUSINESS_NAME || 'Glow Studio Salon',
    handoffPhone: process.env.HANDOFF_PHONE || '+92 3xx xxxxxxx',
  });
  seedDemo(bot);
  createServer(bot).listen(process.env.PORT || 3000, () => console.log('listening on', process.env.PORT || 3000));
}

module.exports = { createServer, seedDemo, tomorrowIso };
