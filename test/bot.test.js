'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { SalonBot, parseServices, parseTime } = require('../bot');

const chat = (bot, id, ...texts) => texts.map(t => bot.handle(id, t)).at(-1);

test('greeting shows the service menu with prices and durations', () => {
  const bot = new SalonBot();
  const r = bot.handle('+923001', 'hi');
  assert.match(r.reply, /Haircut — 30 min · Rs 800/);
  assert.match(r.reply, /Keratin treatment — 150 min · Rs 12,000/);
});

test('service parsing accepts numbers and names', () => {
  assert.deepStrictEqual(parseServices('1,2,3'), ['haircut', 'beard', 'facial']);
  assert.deepStrictEqual(parseServices('haircut and beard'), ['haircut', 'beard']);
  assert.deepStrictEqual(parseServices('keratin please'), ['keratin']);
});

test('full basket booking: haircut+beard+facial, one stylist, deposit line', () => {
  const bot = new SalonBot();
  const r = chat(bot, '+923001234567', 'hi', '1,2,3', 'tomorrow', '11:00 AM', 'Ahmed Raza', 'yes');
  assert.ok(r.booking);
  assert.strictEqual(r.booking.ref, 'SLN-1001');
  assert.strictEqual(r.booking.stylistName, 'Ali'); // only Ali does all three
  assert.strictEqual(r.booking.minutes, 95);
  assert.strictEqual(r.booking.price, 3700);
  assert.strictEqual(r.booking.depositDue, 925); // 95 min >= 90, 25%
  assert.match(r.reply, /Total: Rs 3,700 · Ref: SLN-1001/);
  assert.match(r.reply, /Rs 925 deposit/);
});

test('facial + keratin has no single stylist and is refused as one visit', () => {
  const bot = new SalonBot();
  const r = chat(bot, '+923002', 'hi', 'facial and keratin');
  assert.match(r.reply, /No single stylist/);
  assert.strictEqual(bot.salon.bookings.length, 0);
});

test('customer can pick a stylist by name or choose any', () => {
  const bot = new SalonBot();
  const ask = chat(bot, '+923003', 'hi', 'haircut');
  assert.match(ask.reply, /1\) Ali\s+2\) Usman\s+3\) Bilal/);
  const r = chat(bot, '+923003', 'Bilal', 'tomorrow', '1', 'Test User', 'yes');
  assert.strictEqual(r.booking.stylistName, 'Bilal');
  assert.strictEqual(r.booking.depositDue, 0); // short visit, no deposit
});

test('chosen stylist starts exclude their long booking (duration overlap)', () => {
  const bot = new SalonBot();
  // Usman is busy 10:00 AM–12:30 PM tomorrow with a keratin.
  const tomorrow = (() => { const d = new Date(); d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  bot.salon.book({ date: tomorrow, start: 600, serviceIds: ['keratin'], name: 'Seed', phone: 'seed', stylistId: 'usman' });
  const r = chat(bot, '+923004', 'hi', 'haircut', 'Usman', 'tomorrow');
  assert.ok(!r.reply.includes('11:00 AM'), 'start inside keratin must not be offered for Usman');
  assert.ok(r.reply.includes('12:30 PM'), 'first start after keratin ends is offered');
  const clash = bot.handle('+923004', '11:00 AM');
  assert.match(clash.reply, /doesn't fit/);
});

test('last hair-color start ends by 9 PM closing', () => {
  const bot = new SalonBot();
  const r = chat(bot, '+923005', 'hi', 'hair color', 'tomorrow');
  assert.ok(r.reply.includes('7:30 PM'));
  assert.ok(!r.reply.includes('8:00 PM'));
});

test('cancel by reference is phone-checked', () => {
  const bot = new SalonBot();
  const r = chat(bot, '+923006', 'hi', 'beard', 'any', 'tomorrow', '1', 'Cancel Test', 'yes');
  const wrong = bot.handle('+923009999999', `CANCEL ${r.booking.ref}`);
  assert.match(wrong.reply, /different number/);
  const right = bot.handle('+923006', `CANCEL ${r.booking.ref}`);
  assert.strictEqual(right.cancelled, true);
  assert.strictEqual(bot.salon.stats().bookings, 0);
});

test('human handoff escapes the flow', () => {
  const bot = new SalonBot({ handoffPhone: '+92 300 0000000' });
  chat(bot, '+923007', 'hi', 'haircut');
  const r = bot.handle('+923007', 'human');
  assert.strictEqual(r.handoff, true);
  assert.match(r.reply, /\+92 300 0000000/);
});

test('saying NO at confirm books nothing', () => {
  const bot = new SalonBot();
  const r = chat(bot, '+923008', 'hi', 'haircut', 'any', 'tomorrow', '1', 'No Test', 'no');
  assert.match(r.reply, /nothing booked/);
  assert.strictEqual(bot.salon.bookings.length, 0);
});

test('chair taken during confirm re-offers starts instead of double-booking', () => {
  const bot = new SalonBot();
  chat(bot, '+923009', 'hi', 'facial', 'tomorrow', '11:00 AM', 'Race Test');
  // Ali is the only facial stylist; someone else grabs 11:00 before YES.
  const tomorrow = bot.sessions.get('+923009').date;
  bot.salon.book({ date: tomorrow, start: 660, serviceIds: ['facial'], name: 'Other', phone: 'x', stylistId: 'ali' });
  const r = bot.handle('+923009', 'yes');
  assert.ok(!r.booking);
  assert.match(r.reply, /already booked|Available starts/);
  assert.strictEqual(bot.salon.stats().bookings, 1);
});

test('time parsing understands salon hours', () => {
  assert.strictEqual(parseTime('2:30 PM'), 14 * 60 + 30);
  assert.strictEqual(parseTime('2pm'), 14 * 60);
  assert.strictEqual(parseTime('11:00 AM'), 660);
  assert.strictEqual(parseTime('2:30'), 14 * 60 + 30);
  assert.strictEqual(parseTime('3'), null); // bare number = list option, not a time
});
