'use strict';
// Salon booking bot core — long #14 (Jack's pick, 27 Dec 2026).
// Distinct from long #9 (single-service appointment slots): a salon visit
// is a BASKET of services with different durations, done by ONE stylist
// who must be skilled for every service, and the whole visit must fit
// before closing without overlapping that stylist's other bookings.

const SERVICES = {
  haircut: { name: 'Haircut', minutes: 30, price: 800 },
  beard: { name: 'Beard trim', minutes: 20, price: 400 },
  facial: { name: 'Facial', minutes: 45, price: 2500 },
  hair_color: { name: 'Hair color', minutes: 90, price: 6000 },
  keratin: { name: 'Keratin treatment', minutes: 150, price: 12000 },
};

const STYLISTS = [
  { id: 'ali', name: 'Ali', skills: ['haircut', 'beard', 'facial'] },
  { id: 'usman', name: 'Usman', skills: ['haircut', 'beard', 'hair_color', 'keratin'] },
  { id: 'bilal', name: 'Bilal', skills: ['haircut', 'beard'] },
];

const OPEN_MIN = 10 * 60;   // 10:00 AM
const CLOSE_MIN = 21 * 60;  // 9:00 PM — visit must END by close
const SLOT_STEP = 30;
const DEPOSIT_OVER_MINUTES = 90; // long visits need a deposit to hold the chair

function fmt(min) {
  const h24 = Math.floor(min / 60), m = min % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h}:${String(m).padStart(2, '0')} ${suffix}`;
}

function basket(serviceIds) {
  const ids = [...new Set(serviceIds)];
  if (!ids.length) throw new Error('Pick at least one service');
  for (const id of ids) if (!SERVICES[id]) throw new Error(`Unknown service: ${id}`);
  return {
    ids,
    minutes: ids.reduce((s, id) => s + SERVICES[id].minutes, 0),
    price: ids.reduce((s, id) => s + SERVICES[id].price, 0),
  };
}

function eligibleStylists(serviceIds) {
  return STYLISTS.filter(st => serviceIds.every(id => st.skills.includes(id)));
}

class Salon {
  constructor() { this.bookings = []; this.seq = 1000; }

  overlaps(stylistId, date, start, end) {
    return this.bookings.some(b =>
      b.status === 'confirmed' && b.stylistId === stylistId && b.date === date &&
      start < b.end && b.start < end);
  }

  // Start times where the FULL basket fits for at least one eligible stylist.
  availableStarts(date, serviceIds) {
    const { minutes } = basket(serviceIds);
    const stylists = eligibleStylists(serviceIds);
    const out = [];
    for (let start = OPEN_MIN; start + minutes <= CLOSE_MIN; start += SLOT_STEP) {
      const free = stylists.filter(st => !this.overlaps(st.id, date, start, start + minutes));
      if (free.length) out.push({ start, label: fmt(start), stylists: free.map(s => s.id) });
    }
    return out;
  }

  book({ date, start, serviceIds, name, phone, stylistId }) {
    const b = basket(serviceIds);
    const end = start + b.minutes;
    if (start < OPEN_MIN || end > CLOSE_MIN)
      return { ok: false, reason: `That visit would end at ${fmt(end)}, after our ${fmt(CLOSE_MIN)} closing. Pick an earlier start.` };
    let stylist;
    if (stylistId) {
      stylist = STYLISTS.find(s => s.id === stylistId);
      if (!stylist || !serviceIds.every(id => stylist.skills.includes(id)))
        return { ok: false, reason: `${stylist ? stylist.name : stylistId} does not do all of those services.` };
      if (this.overlaps(stylistId, date, start, end))
        return { ok: false, reason: `${stylist.name} is already booked then. Try another time or stylist.` };
    } else {
      stylist = eligibleStylists(serviceIds).find(st => !this.overlaps(st.id, date, start, end));
      if (!stylist) return { ok: false, reason: 'No stylist is free for that full visit. Try another time.' };
    }
    const booking = {
      ref: `SLN-${++this.seq}`, date, start, end, serviceIds: b.ids,
      minutes: b.minutes, price: b.price, name, phone,
      stylistId: stylist.id, stylistName: stylist.name, status: 'confirmed',
      depositDue: b.minutes >= DEPOSIT_OVER_MINUTES ? Math.round(b.price * 0.25) : 0,
    };
    this.bookings.push(booking);
    return { ok: true, booking, message: this.confirmation(booking) };
  }

  confirmation(b) {
    const lines = b.serviceIds.map(id => `• ${SERVICES[id].name} — Rs ${SERVICES[id].price.toLocaleString('en-PK')}`);
    let msg = `Booked, ${b.name}! ✂️\n${lines.join('\n')}\n${b.date} at ${fmt(b.start)}–${fmt(b.end)} with ${b.stylistName}\nTotal: Rs ${b.price.toLocaleString('en-PK')} · Ref: ${b.ref}`;
    if (b.depositDue) msg += `\nPlease send Rs ${b.depositDue.toLocaleString('en-PK')} deposit to hold this long slot.`;
    msg += `\nReply CANCEL ${b.ref} to cancel.`;
    return msg;
  }

  cancel(ref, phone) {
    const b = this.bookings.find(x => x.ref === ref && x.status === 'confirmed');
    if (!b) return { ok: false, reason: 'No active booking with that reference.' };
    if (b.phone !== phone) return { ok: false, reason: 'That booking belongs to a different number.' };
    b.status = 'cancelled';
    return { ok: true, message: `Cancelled ${ref} — ${fmt(b.start)} with ${b.stylistName} is free again.` };
  }

  stats() {
    const active = this.bookings.filter(b => b.status === 'confirmed');
    return {
      bookings: active.length,
      chairMinutes: active.reduce((s, b) => s + b.minutes, 0),
      revenue: active.reduce((s, b) => s + b.price, 0),
    };
  }
}

module.exports = { SERVICES, STYLISTS, Salon, basket, eligibleStylists, fmt, OPEN_MIN, CLOSE_MIN };
