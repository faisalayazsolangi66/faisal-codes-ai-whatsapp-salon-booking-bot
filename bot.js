'use strict';
// Chat brain for the WhatsApp salon booking bot.
// Flow: greeting/menu -> pick a BASKET of services -> one eligible stylist
// (or "any") -> date -> start time (full basket must fit, visit ends by
// closing) -> name -> YES to confirm. CANCEL <ref> and "human" work anytime.
const { SERVICES, STYLISTS, Salon, basket, eligibleStylists, fmt } = require('./salon');

const SERVICE_IDS = Object.keys(SERVICES);
const KEYWORDS = [
  ['keratin', ['keratin']],
  ['hair_color', ['hair color', 'hair colour', 'color', 'colour']],
  ['facial', ['facial']],
  ['beard', ['beard']],
  ['haircut', ['haircut', 'hair cut', 'cut']],
];
const rs = (n) => 'Rs ' + n.toLocaleString('en-PK');

function parseServices(text) {
  const t = text.toLowerCase();
  const found = [];
  for (const [id, words] of KEYWORDS)
    if (words.some(w => t.includes(w))) found.push(id);
  if (!found.length) {
    for (const m of t.matchAll(/\b([1-5])\b/g)) found.push(SERVICE_IDS[Number(m[1]) - 1]);
  }
  // Keep menu order, dedupe.
  return SERVICE_IDS.filter(id => found.includes(id));
}

function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function parseDate(text, todayIso) {
  const t = text.trim().toLowerCase();
  if (t === 'today') return todayIso;
  if (t === 'tomorrow') return addDays(todayIso, 1);
  const iso = t.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const wd = WEEKDAYS.findIndex(w => t.includes(w));
  if (wd >= 0) {
    const todayWd = new Date(todayIso + 'T00:00:00Z').getUTCDay();
    return addDays(todayIso, (wd - todayWd + 7) % 7);
  }
  return null;
}

// "2:30 PM", "2pm", "14:30" -> minutes from midnight. Bare numbers are NOT
// times here; in the time step they mean "option number from the list".
function parseTime(text) {
  const t = text.trim().toLowerCase();
  const m = t.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m || (!m[2] && !m[3])) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (min > 59) return null;
  if (m[3] === 'pm' && h < 12) h += 12;
  if (m[3] === 'am' && h === 12) h = 0;
  if (!m[3] && h < 10) h += 12; // salon opens 10 AM; "2:30" means 2:30 PM
  return h * 60 + min;
}

class SalonBot {
  constructor({ businessName = 'Glow Studio Salon', handoffPhone = '+92 3xx xxxxxxx', salon = new Salon() } = {}) {
    this.businessName = businessName;
    this.handoffPhone = handoffPhone;
    this.salon = salon;
    this.sessions = new Map();
  }

  menu() {
    const lines = SERVICE_IDS.map((id, i) => {
      const s = SERVICES[id];
      return `${i + 1}. ${s.name} — ${s.minutes} min · ${rs(s.price)}`;
    });
    return `Welcome to ${this.businessName}! ✂️\nPick your services (reply with numbers or names, e.g. "1,2" or "haircut and beard"):\n${lines.join('\n')}\nOpen 10:00 AM–9:00 PM. Type "human" anytime to talk to us.`;
  }

  // Starts where the FULL basket fits. When the customer picked a stylist,
  // only that stylist's free starts count — another stylist being free must
  // not make a start look available for the chosen one.
  startsFor(session) {
    const all = this.salon.availableStarts(session.date, session.serviceIds);
    if (!session.stylistId) return all;
    return all.filter(s => s.stylists.includes(session.stylistId));
  }

  askDate(session) {
    const b = basket(session.serviceIds);
    const who = session.stylistId
      ? STYLISTS.find(s => s.id === session.stylistId).name
      : 'the first free stylist';
    return `${session.serviceIds.map(id => SERVICES[id].name).join(' + ')} = ${b.minutes} min · ${rs(b.price)} with ${who}.\nWhich day? Reply "today", "tomorrow", a weekday, or a date like 2026-12-29.`;
  }

  askTime(session) {
    const starts = this.startsFor(session);
    session.starts = starts;
    if (!starts.length)
      return { reply: `No start on ${session.date} fits that full visit before our 9:00 PM closing. Try another day — reply "today", "tomorrow", a weekday, or a date.`, step: 'date' };
    const list = starts.map((s, i) => `${i + 1}) ${s.label}`).join('  ');
    return { reply: `Available starts on ${session.date} (whole visit must end by 9:00 PM):\n${list}\nReply with the option number, or a time like 2:30 PM.`, step: 'time' };
  }

  handle(chatId, rawText) {
    const text = String(rawText || '').trim();
    const t = text.toLowerCase();
    let session = this.sessions.get(chatId);
    if (!session) { session = { step: 'idle' }; this.sessions.set(chatId, session); }

    const cancelMatch = t.match(/cancel\s+(sln-\d+)/);
    if (cancelMatch) {
      const r = this.salon.cancel(cancelMatch[1].toUpperCase(), chatId);
      return { reply: r.ok ? r.message : `Sorry — ${r.reason}`, cancelled: !!r.ok };
    }
    if (t === 'cancel')
      return { reply: 'To cancel, reply with your reference, e.g. CANCEL SLN-1001. Only the number that booked can cancel.' };
    if (/\b(human|agent|call me|talk to)\b/.test(t)) {
      this.sessions.delete(chatId);
      return { reply: `Of course — a human will take it from here. You can also call us at ${this.handoffPhone}.`, handoff: true };
    }
    if (['restart', 'reset', 'menu', 'start over'].includes(t)) {
      session = { step: 'services' }; this.sessions.set(chatId, session);
      return { reply: this.menu() };
    }

    switch (session.step) {
      case 'idle': {
        const picked = parseServices(text);
        session.step = 'services';
        if (picked.length && !/^(hi|hello|hey|salam|assalam)/.test(t))
          return this.pickServices(session, picked);
        return { reply: this.menu() };
      }
      case 'services': {
        const picked = parseServices(text);
        if (!picked.length)
          return { reply: `I didn't catch that. Reply with service numbers or names, e.g. "1,2,3":\n${this.menu()}` };
        return this.pickServices(session, picked);
      }
      case 'stylist': {
        const eligible = eligibleStylists(session.serviceIds);
        let stylistId = null;
        if (/^(any|no preference|anyone|0)$/.test(t)) stylistId = null;
        else {
          const byName = eligible.find(s => t.includes(s.name.toLowerCase()));
          const byNum = /^\d+$/.test(t) ? eligible[Number(t) - 1] : null;
          const chosen = byName || byNum;
          if (!chosen)
            return { reply: `Please pick ${eligible.map((s, i) => `${i + 1}) ${s.name}`).join(', ')}, or reply "any".` };
          stylistId = chosen.id;
        }
        session.stylistId = stylistId;
        session.step = 'date';
        return { reply: this.askDate(session) };
      }
      case 'date': {
        const todayIso = isoDate(new Date());
        const date = parseDate(text, todayIso);
        if (!date)
          return { reply: 'Which day? Reply "today", "tomorrow", a weekday, or a date like 2026-12-29.' };
        if (date < todayIso)
          return { reply: 'That day has already passed. Reply "today", "tomorrow", or a future date.' };
        session.date = date;
        const ask = this.askTime(session);
        session.step = ask.step;
        return { reply: ask.reply };
      }
      case 'time': {
        const starts = session.starts || this.startsFor(session);
        let chosen = null;
        if (/^\d+$/.test(t)) chosen = starts[Number(t) - 1] || null;
        else {
          const mins = parseTime(text);
          if (mins !== null) chosen = starts.find(s => s.start === mins) || null;
        }
        if (!chosen) {
          const ask = this.askTime(session);
          return { reply: `That start doesn't fit the full visit. ${ask.reply}` };
        }
        session.start = chosen.start;
        session.step = 'name';
        return { reply: `${fmt(chosen.start)} on ${session.date} it is. What name should I book under?` };
      }
      case 'name': {
        const name = text.replace(/^(my name is|i am|i'm|name:?)\s+/i, '').trim();
        if (name.length < 2) return { reply: 'Please tell me the name for the booking.' };
        session.name = name;
        session.step = 'confirm';
        const b = basket(session.serviceIds);
        const who = session.stylistId
          ? STYLISTS.find(s => s.id === session.stylistId).name : 'first free stylist';
        let msg = `Please confirm:\n${session.serviceIds.map(id => `• ${SERVICES[id].name} — ${rs(SERVICES[id].price)}`).join('\n')}\n${session.date} at ${fmt(session.start)}–${fmt(session.start + b.minutes)} with ${who}\nName: ${name} · Total: ${rs(b.price)}`;
        if (b.minutes >= 90)
          msg += `\nThis is a long visit (${b.minutes} min), so a ${rs(Math.round(b.price * 0.25))} deposit (25%) holds the chair.`;
        msg += `\nReply YES to book, or NO to start over.`;
        return { reply: msg };
      }
      case 'confirm': {
        if (/^(no|n|cancel booking)$/.test(t)) {
          session = { step: 'services' }; this.sessions.set(chatId, session);
          return { reply: `No problem, nothing booked.\n${this.menu()}` };
        }
        if (!/^(yes|y|confirm|book|ok|okay)$/.test(t))
          return { reply: 'Reply YES to book, or NO to start over.' };
        const r = this.salon.book({
          date: session.date, start: session.start, serviceIds: session.serviceIds,
          name: session.name, phone: chatId, stylistId: session.stylistId || undefined,
        });
        if (!r.ok) {
          // Someone took the chair while this customer was confirming.
          const ask = this.askTime(session);
          session.step = ask.step;
          return { reply: `Sorry — ${r.reason}\n${ask.reply}` };
        }
        this.sessions.delete(chatId);
        return { reply: r.message, booking: r.booking };
      }
      default:
        session.step = 'services';
        return { reply: this.menu() };
    }
  }

  pickServices(session, serviceIds) {
    const eligible = eligibleStylists(serviceIds);
    if (!eligible.length) {
      const names = serviceIds.map(id => SERVICES[id].name).join(' + ');
      return { reply: `No single stylist does ${names} together, so I can't book that as one visit. Please split it into two visits, or pick a different combination:\n${this.menu()}` };
    }
    session.serviceIds = serviceIds;
    if (eligible.length === 1) {
      session.stylistId = eligible[0].id;
      session.step = 'date';
      return { reply: `Only ${eligible[0].name} does all of those, so ${eligible[0].name} is your stylist.\n${this.askDate(session)}` };
    }
    session.step = 'stylist';
    return { reply: `Who would you like? ${eligible.map((s, i) => `${i + 1}) ${s.name}`).join('  ')} — or reply "any" for the first free stylist.` };
  }
}

module.exports = { SalonBot, parseServices, parseDate, parseTime };
