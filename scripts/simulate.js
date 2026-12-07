// Pretends to be the Python vision service and sends readings to POST /api/events,
// so every path of the Entry-Exit module can be tested without a camera.
// Run the server first (npm run dev), then in a second terminal: npm run simulate
require('../src/models');
const mongoose = require('mongoose');
const env = require('../src/config/env');
const connectDB = require('../src/config/db');
const { Gate } = require('../src/models');
const { getOccupancy } = require('../src/services/occupancyService');

const BASE_URL = `http://localhost:${env.PORT}`;
const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString();

async function send(label, body, expected) {
  const res = await fetch(`${BASE_URL}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-service-key': env.VISION_SERVICE_KEY },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  const got = data.outcome || data.message;
  const mark = got === expected ? 'PASS' : 'FAIL';
  console.log(`${mark}  ${label.padEnd(48)} expected ${expected.padEnd(15)} got ${got}` +
    (data.duration_min != null ? `  (duration ${data.duration_min} min)` : ''));
  return got === expected;
}

async function main() {
  await connectDB();
  const byName = Object.fromEntries((await Gate.find().lean()).map((g) => [g.gate_name, String(g._id)]));
  const mainEntry = byName['Main Gate - Entry'];
  const mainExit = byName['Main Gate - Exit'];
  const backEntry = byName['Back Gate - Entry'];
  if (!mainEntry || !mainExit || !backEntry) throw new Error('Sample gates missing. Run: npm run seed:reset');

  console.log(`\nSending test readings to ${BASE_URL}/api/events\n`);
  const results = [];

  results.push(await send('1. Registered bike enters (Main Gate)',
    { plate_number: 'dhaka metro-ha 12-3456', confidence: 0.95, gate_id: mainEntry, detected_at: minutesAgo(95) },
    'ENTRY_RECORDED'));

  results.push(await send('2. Same bike seen again at entry',
    { plate_number: 'DHAKA METRO HA 12 3456', confidence: 0.93, gate_id: mainEntry, detected_at: minutesAgo(94) },
    'ALREADY_INSIDE'));

  results.push(await send('3. Second registered bike enters (Back Gate)',
    { plate_number: 'DHAKA METRO-LA 45-6789', confidence: 0.91, gate_id: backEntry, detected_at: minutesAgo(60) },
    'ENTRY_RECORDED'));

  results.push(await send('4. Unregistered plate at entry',
    { plate_number: 'CHATTO METRO-HA 99-9999', confidence: 0.92, gate_id: mainEntry },
    'UNAUTHORISED'));

  results.push(await send('5. Low-confidence reading',
    { plate_number: 'DH4KA MTR0 HA 1?-34', confidence: 0.42, gate_id: mainEntry },
    'NEEDS_REVIEW'));

  results.push(await send('6. First bike leaves (Main Gate)',
    { plate_number: 'DHAKA METRO-HA 12-3456', confidence: 0.94, gate_id: mainExit },
    'EXIT_RECORDED'));

  results.push(await send('7. Bike leaves without an entry record',
    { plate_number: 'NARSINGDI-HA 11-2233', confidence: 0.9, gate_id: mainExit },
    'UNMATCHED_EXIT'));

  const occ = await getOccupancy();
  console.log(`\nOccupancy now: ${occ.total_inside} inside (expected 1)`);
  occ.per_gate.forEach((g) => console.log(`   ${g.gate_name}: ${g.total_inside}`));

  const passed = results.filter(Boolean).length + (occ.total_inside === 1 ? 1 : 0);
  console.log(`\n${passed}/${results.length + 1} checks passed`);
  console.log('Tip: run "npm run seed:reset" before simulating again, so the results start from zero.\n');
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[simulate] Failed:', err.message);
  if (err.cause?.code === 'ECONNREFUSED') console.error('Is the server running? Start it with: npm run dev');
  await mongoose.disconnect();
  process.exit(1);
});
