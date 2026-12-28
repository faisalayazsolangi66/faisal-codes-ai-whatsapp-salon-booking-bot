'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { Salon, basket, eligibleStylists } = require('../salon');

const D = '2026-12-29';
const at = (h, m = 0) => h * 60 + m;

test('basket sums durations and prices, dedupes repeats', () => {
  const b = basket(['haircut', 'beard', 'haircut']);
  assert.strictEqual(b.minutes, 50);
  assert.strictEqual(b.price, 1200);
});

test('unknown service is rejected, not silently dropped', () => {
  assert.throws(() => basket(['massage']), /Unknown service/);
});

test('only stylists skilled for EVERY service are eligible', () => {
  assert.deepStrictEqual(eligibleStylists(['haircut', 'facial']).map(s => s.id), ['ali']);
  assert.deepStrictEqual(eligibleStylists(['hair_color', 'keratin']).map(s => s.id), ['usman']);
  assert.strictEqual(eligibleStylists(['facial', 'keratin']).length, 0);
});

test('multi-service visit books one stylist for the full duration', () => {
  const s = new Salon();
  const r = s.book({ date: D, start: at(11), serviceIds: ['haircut', 'beard'], name: 'Ahmed', phone: '03001' });
  assert.ok(r.ok);
  assert.strictEqual(r.booking.end, at(11, 50));
  assert.match(r.message, /Total: Rs 1,200/);
});

test('overlap is by duration, not just start time (the #9 slot bug)', () => {
  const s = new Salon();
  s.book({ date: D, start: at(11), serviceIds: ['keratin'], name: 'A', phone: '1', stylistId: 'usman' }); // 11:00–13:30
  const clash = s.book({ date: D, start: at(13), serviceIds: ['haircut'], name: 'B', phone: '2', stylistId: 'usman' });
  assert.strictEqual(clash.ok, false);
  const after = s.book({ date: D, start: at(13, 30), serviceIds: ['haircut'], name: 'B', phone: '2', stylistId: 'usman' });
  assert.ok(after.ok);
});

test('another stylist can take the same time', () => {
  const s = new Salon();
  s.book({ date: D, start: at(11), serviceIds: ['haircut'], name: 'A', phone: '1', stylistId: 'ali' });
  const r = s.book({ date: D, start: at(11), serviceIds: ['haircut'], name: 'B', phone: '2', stylistId: 'bilal' });
  assert.ok(r.ok);
});

test('visit must END by closing, not just start before it', () => {
  const s = new Salon();
  const late = s.book({ date: D, start: at(20), serviceIds: ['hair_color'], name: 'A', phone: '1' }); // ends 21:30
  assert.strictEqual(late.ok, false);
  assert.match(late.reason, /closing/);
  const starts = s.availableStarts(D, ['hair_color']);
  assert.strictEqual(starts[starts.length - 1].label, '7:30 PM');
});

test('long visits ask a 25% deposit, short ones do not', () => {
  const s = new Salon();
  const long = s.book({ date: D, start: at(10), serviceIds: ['keratin'], name: 'A', phone: '1' });
  assert.strictEqual(long.booking.depositDue, 3000);
  assert.match(long.message, /deposit/);
  const short = s.book({ date: D, start: at(10), serviceIds: ['beard'], name: 'B', phone: '2' });
  assert.strictEqual(short.booking.depositDue, 0);
});

test('unskilled stylist request is refused with a reason', () => {
  const s = new Salon();
  const r = s.book({ date: D, start: at(11), serviceIds: ['facial'], name: 'A', phone: '1', stylistId: 'bilal' });
  assert.strictEqual(r.ok, false);
  assert.match(r.reason, /does not do/);
});

test('cancel frees the chair and needs the booking phone', () => {
  const s = new Salon();
  const r = s.book({ date: D, start: at(11), serviceIds: ['facial'], name: 'A', phone: '03001' });
  assert.strictEqual(s.cancel(r.booking.ref, '99999').ok, false);
  assert.ok(s.cancel(r.booking.ref, '03001').ok);
  const rebook = s.book({ date: D, start: at(11), serviceIds: ['facial'], name: 'B', phone: '2' });
  assert.ok(rebook.ok);
});

test('available starts shrink around existing bookings', () => {
  const s = new Salon();
  const before = s.availableStarts(D, ['facial']).length;
  s.book({ date: D, start: at(11), serviceIds: ['facial'], name: 'A', phone: '1' }); // only Ali does facials
  const after = s.availableStarts(D, ['facial']);
  assert.ok(after.length < before);
  assert.ok(!after.some(x => x.label === '11:00 AM'));
});

test('stats count chair minutes and revenue of active bookings only', () => {
  const s = new Salon();
  const r = s.book({ date: D, start: at(10), serviceIds: ['haircut', 'facial'], name: 'A', phone: '1' });
  s.book({ date: D, start: at(10), serviceIds: ['beard'], name: 'B', phone: '2' });
  s.cancel(r.booking.ref, '1');
  assert.deepStrictEqual(s.stats(), { bookings: 1, chairMinutes: 20, revenue: 400 });
});
