# WhatsApp Salon Booking Bot

A WhatsApp booking bot for salons, built with Claude Code + Node.js.
Zero dependencies — plain Node, nothing to install.

A salon visit is not one service in one slot. This bot books a **basket of
services** (haircut + beard + facial) done by **one stylist who is skilled
for every service**, for the **full summed duration**, ending **before
closing** — with a **25% deposit asked on long visits (90+ minutes)** so a
no-show doesn't waste the chair.

## What it does

- Customer chats on WhatsApp: greeting → service menu → pick a basket
  (`1,2,3` or "haircut and beard") → pick an eligible stylist or "any" →
  date ("today", "tomorrow", a weekday, or `2026-12-29`) → start time →
  name → reply YES to confirm.
- Only stylists skilled for **every** service in the basket are offered.
  Facial + keratin has no single stylist, so it is refused as one visit and
  the customer is asked to split it.
- Start times are computed for the **full basket duration**: a 2.5-hour
  keratin blocks the chair until it ends, not just its start slot. The
  whole visit must **end by 9:00 PM closing** (last hair-color start:
  7:30 PM).
- Long visits (90+ min) get a deposit line in the confirmation: 25% of the
  total to hold the chair. Short visits don't.
- Confirmation includes itemised prices, stylist, time range, total, and a
  booking reference (`SLN-1001`). `CANCEL SLN-1001` cancels — only from
  the phone number that booked.
- Type `human` anytime for a handoff instead of being trapped in a flow.
- Owner dashboard at `/` shows bookings, chair minutes booked, revenue
  booked, and deposits due. `/api/stats` returns the same as JSON.

## Run it

```bash
npm run demo   # simulated chat demo — no WhatsApp number needed
npm test       # 28 tests (core rules, chat flow, server)
npm start      # dashboard + webhook on http://localhost:3000
```

Try the simulated webhook:

```bash
curl -X POST localhost:3000/simulate -H 'Content-Type: application/json' \
  -d '{"phone":"+923001234567","text":"hi"}'
```

Demo result: Ahmed books haircut + beard + facial with Ali tomorrow
11:00 AM–12:35 PM, total Rs 3,700, deposit Rs 925, ref `SLN-1001`. Fatima's
keratin is Rs 12,000 with a Rs 3,000 deposit. The dashboard seeds with a
keratin blocking Usman's morning, a haircut+beard, and one cancelled
booking (2 active bookings, 200 chair minutes, Rs 13,200 booked).

## Connect a real WhatsApp number (Meta Cloud API)

1. Create an app at [Meta for Developers](https://developers.facebook.com/),
   add the **WhatsApp** product, and start with the free test number.
2. Copy `.env.example` values into your environment: `WHATSAPP_VERIFY_TOKEN`
   (a secret string you choose), `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`,
   plus `BUSINESS_NAME` and `HANDOFF_PHONE`. Never commit real tokens.
3. Host this server somewhere with public HTTPS, then in Meta's WhatsApp
   configuration set the webhook callback URL to `https://your-host/webhook`
   and the verify token to your `WHATSAPP_VERIFY_TOKEN`. Meta sends a GET
   challenge; the server echoes it only when the token matches (wrong token
   gets 403 — this is tested).
4. Incoming customer messages arrive as POSTs to `/webhook` in Meta's shape;
   the bot's reply is computed there. To send it back, add a WhatsApp Cloud
   API `sendMessage` call with your access token and phone number ID (marked
   in `server.js`).
5. Know Meta's rules before quoting a client: customer-started chats sit in
   the 24-hour window; business-initiated messages outside it need approved
   templates, and Meta charges per conversation. Check current pricing for
   your country.

## Honest limits

- **Simulated webhook in the demo.** `/simulate` and `npm run demo` need no
  live WhatsApp number; no real number was connected for the video. The
  `/webhook` endpoint already speaks Meta's shape, but sending replies via
  the Cloud API is the one step left for your deployment.
- **In-memory storage.** Bookings live in memory and reset on restart. Add a
  database before real customers.
- **Deposit is a message, not a payment.** The bot states the deposit due;
  collecting it (bank transfer, payment link) is your process.
- Services, stylists, prices, and hours are constants in `salon.js` — edit
  them for your salon.

## The bug this design kills

A naive slot check ("is 1:00 PM taken?") double-books inside a long keratin:
Usman is busy 11:00 AM–1:30 PM, but 1:00 PM looks like a free slot. Overlap
here is checked by **duration** (`start < existingEnd && existingStart < end`),
and a regression test pins it: a 1:00 PM haircut with Usman is refused, a
1:30 PM one is accepted. Two more guards are tested: starts offered for a
chosen stylist exclude that stylist's bookings even when others are free,
and if the chair is taken while a customer is confirming, the bot re-offers
starts instead of double-booking.

## Files

- `salon.js` — booking core: services/stylists, basket, eligibility,
  available starts, book/cancel, confirmation, stats.
- `bot.js` — chat brain: menu, basket picking, stylist/date/time/name flow,
  confirm, cancel, human handoff.
- `server.js` — dashboard, `/simulate`, Meta webhook verify/receiver,
  `/api/stats`, seeded demo bookings.
- `demo.js` — simulated end-to-end chat demo.
- `test/` — 28 tests (`node --test`).

Built by Faisal Ayaz (Faisal Codes AI) — full-stack developer building real
apps with AI. Video: "Build a WhatsApp Salon Booking Bot with Claude Code +
Node.js" on the Faisal Codes AI YouTube channel.

LinkedIn: https://www.linkedin.com/in/faisalayazsolangi ·
GitHub: https://github.com/faisalayazsolangi66 ·
Website: https://www.codingsolution24.com
