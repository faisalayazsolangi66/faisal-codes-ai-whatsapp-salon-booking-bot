// Honest simulated demo — no live WhatsApp number needed.
// Ahmed books a basket (haircut + beard + facial, one stylist), a
// facial+keratin basket is refused (no single stylist), then a keratin
// booking shows the 25% deposit line. Stats at the end.
const { SalonBot } = require('./bot');
const bot = new SalonBot({ businessName: 'Glow Studio Salon' });

const chat = (id, text) => {
  const out = bot.handle(id, text);
  console.log(`\n👤 ${text}\n🤖 ${out.reply}`);
  if (out.booking) console.log('✂️ Booking saved:', JSON.stringify(out.booking));
  return out;
};

console.log('--- Ahmed: haircut + beard + facial in one visit ---');
chat('+923001234567', 'hi');
chat('+923001234567', '1,2,3');
chat('+923001234567', 'tomorrow');
chat('+923001234567', '11:00 AM');
chat('+923001234567', 'Ahmed Raza');
const ahmed = chat('+923001234567', 'yes');

console.log('\n--- Sara: facial + keratin cannot be one visit ---');
chat('+923217654321', 'hi');
chat('+923217654321', 'facial and keratin');

console.log('\n--- Fatima: keratin, the long visit with a deposit ---');
chat('+923339876543', 'hi');
chat('+923339876543', 'keratin');
chat('+923339876543', 'tomorrow');
chat('+923339876543', '2:00 PM');
chat('+923339876543', 'Fatima Noor');
const fatima = chat('+923339876543', 'yes');

console.log('\n--- Someone else tries to cancel Ahmed\'s booking ---');
chat('+923009999999', `CANCEL ${ahmed.booking.ref}`);

console.log('\n📊 Stats:', JSON.stringify(bot.salon.stats(), null, 2));
console.log('Ahmed ref:', ahmed.booking.ref, '· total Rs', ahmed.booking.price, '· deposit Rs', ahmed.booking.depositDue);
console.log('Fatima ref:', fatima.booking.ref, '· total Rs', fatima.booking.price, '· deposit Rs', fatima.booking.depositDue);
