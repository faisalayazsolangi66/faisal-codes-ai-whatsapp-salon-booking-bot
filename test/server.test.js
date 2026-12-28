'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { SalonBot } = require('../bot');
const { createServer, seedDemo } = require('../server');

let server, base;
before(async () => {
  process.env.WHATSAPP_VERIFY_TOKEN = 'test-verify-token';
  const bot = new SalonBot({ businessName: 'Glow Studio Salon' });
  seedDemo(bot);
  server = createServer(bot);
  await new Promise(r => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('dashboard shows seeded bookings and chair-minute stats', async () => {
  const res = await fetch(base + '/');
  assert.strictEqual(res.status, 200);
  const html = await res.text();
  assert.match(html, /Active bookings: 2/);
  assert.match(html, /Chair minutes booked: 200/);
  assert.match(html, /Revenue booked: Rs 13,200/);
  assert.match(html, /Keratin treatment/);
  assert.match(html, /cancelled/);
});

test('webhook verification echoes challenge only for the right token', async () => {
  const ok = await fetch(`${base}/webhook?hub.verify_token=test-verify-token&hub.challenge=abc123`);
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(await ok.text(), 'abc123');
  const bad = await fetch(`${base}/webhook?hub.verify_token=wrong&hub.challenge=abc123`);
  assert.strictEqual(bad.status, 403);
});

test('/simulate runs a full booking conversation', async () => {
  const phone = '+923001234567';
  const send = async (text) => {
    const res = await fetch(base + '/simulate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, text }),
    });
    return res.json();
  };
  await send('hi');
  await send('1,2'); // haircut + beard
  await send('any');
  await send('tomorrow');
  await send('3:00 PM');
  await send('Simulate User');
  const done = await send('yes');
  assert.ok(done.booking);
  assert.strictEqual(done.booking.price, 1200);
  assert.strictEqual(done.booking.minutes, 50);
});

test('/api/stats returns JSON stats and bookings', async () => {
  const res = await fetch(base + '/api/stats');
  const data = await res.json();
  assert.strictEqual(typeof data.chairMinutes, 'number');
  // Regression: the list must not overwrite the numeric bookings count.
  assert.strictEqual(typeof data.bookings, 'number');
  assert.ok(Array.isArray(data.bookingList));
  assert.ok(data.bookingList.some(b => b.status === 'cancelled'));
});
