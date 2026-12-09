// Fills the database with 7 days of sample parking activity so the dashboard,
// history and reports have something to show in a demo.
//   npm run demo-data
// WARNING: clears existing parking data (events, sessions, alerts, detections, snapshots, reports).
// Registered vehicles, gates and admins are kept; 25 sample vehicles are added if missing.
require('../src/models');
const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const {
  Gate, Vehicle, Detection, ParkingEvent, ParkingSession, Alert, OccupancySnapshot, Report,
} = require('../src/models');
const { startOfDay, addDays } = require('../src/utils/time');

const FIRST = ['Arif', 'Sadia', 'Nayeem', 'Mitu', 'Rafi', 'Tania', 'Sakib', 'Ritu', 'Imran', 'Lamia', 'Hasib', 'Sumaiya', 'Fahim', 'Nabila', 'Rakib', 'Jannat', 'Shuvo', 'Anika', 'Mahin', 'Priya', 'Tamim', 'Rima', 'Asif', 'Moumita', 'Zahid'];
const LAST = ['Hossain', 'Rahman', 'Islam', 'Ahmed', 'Saha', 'Khan', 'Chowdhury', 'Akter', 'Das', 'Karim'];
const DEPTS = ['SWE', 'CSE', 'EEE', 'BBA', 'English', 'Civil', 'Pharmacy'];
const BIKES = [['Yamaha', 'FZS V3'], ['Honda', 'CB Hornet'], ['Suzuki', 'Gixxer'], ['Bajaj', 'Pulsar 150'], ['TVS', 'Apache RTR'], ['Hero', 'Splendor']];
const COLOURS = ['Black', 'Red', 'Blue', 'White', 'Grey'];
const SERIES = ['HA', 'LA', 'GA', 'KA'];
const CITIES = ['DHAKA METRO', 'DHAKA METRO', 'DHAKA METRO', 'NARSINGDI', 'GAZIPUR', 'KISHOREGANJ'];

let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const between = (a, b) => a + rand() * (b - a);

async function ensureSampleVehicles() {
  for (let i = 0; i < 25; i += 1) {
    const plate = `${pick(CITIES)}-${pick(SERIES)} ${10 + Math.floor(rand() * 89)}-${1000 + Math.floor(rand() * 8999)}`;
    const [brand, model] = pick(BIKES);
    const doc = new Vehicle({
      plate_number: plate,
      owner_name: `${FIRST[i]} ${pick(LAST)}`,
      student_id: `221-${String(15 + Math.floor(rand() * 30))}-${String(100 + i).padStart(3, '0')}`,
      department: pick(DEPTS),
      brand,
      model,
      colour: pick(COLOURS),
    });
    const { _id, ...data } = doc.toObject();
    await Vehicle.updateOne({ plate_number: data.plate_number }, { $setOnInsert: data }, { upsert: true });
  }
}

async function main() {
  await connectDB();
  const gates = await Gate.find({ is_active: true }).lean();
  const entries = gates.filter((g) => g.gate_type === 'ENTRY');
  const exits = gates.filter((g) => g.gate_type === 'EXIT');
  if (!entries.length || !exits.length) throw new Error('Gates missing. Run: npm run seed');

  await Promise.all([
    Detection.deleteMany({}), ParkingEvent.deleteMany({}), ParkingSession.deleteMany({}),
    Alert.deleteMany({}), OccupancySnapshot.deleteMany({}), Report.deleteMany({}),
  ]);
  await ensureSampleVehicles();
  const vehicles = await Vehicle.find({ is_registered: true }).lean();

  const now = new Date();
  const today = startOfDay(now);
  let eventCount = 0;
  let sessionCount = 0;

  for (let d = 6; d >= 0; d -= 1) {
    const day = addDays(today, -d);
    const isFriday = day.getDay() === 5;
    const share = isFriday ? 0.25 : between(0.6, 0.85);

    for (const v of vehicles) {
      if (rand() > share) continue;
      const entryTime = new Date(day.getTime() + between(7.5, 12) * 3600000);
      if (entryTime > now) continue;
      const stayMin = Math.round(between(60, 420));
      let exitTime = new Date(entryTime.getTime() + stayMin * 60000);
      const stillInside = exitTime > now;
      if (stillInside) exitTime = null;

      const entryGate = pick(entries);
      const [entryEvent] = await ParkingEvent.create([{
        vehicle_id: v._id, gate_id: entryGate._id, plate_number: v.plate_number, event_type: 'ENTRY', event_time: entryTime,
      }]);
      eventCount += 1;

      let exitEvent = null;
      if (exitTime) {
        [exitEvent] = await ParkingEvent.create([{
          vehicle_id: v._id, gate_id: pick(exits)._id, plate_number: v.plate_number, event_type: 'EXIT', event_time: exitTime,
        }]);
        eventCount += 1;
      }

      await ParkingSession.create({
        vehicle_id: v._id,
        entry_event_id: entryEvent._id,
        exit_event_id: exitEvent?._id || null,
        entry_time: entryTime,
        exit_time: exitTime,
        duration_min: exitTime ? stayMin : null,
        is_open: !exitTime,
      });
      sessionCount += 1;
    }

    // A few unregistered plates each day.
    for (let k = 0; k < Math.floor(between(1, 4)); k += 1) {
      const t = new Date(day.getTime() + between(8, 16) * 3600000);
      if (t > now) continue;
      const plate = `${pick(['CHATTO METRO', 'SYLHET', 'COMILLA'])} ${pick(SERIES)} ${10 + Math.floor(rand() * 89)} ${1000 + Math.floor(rand() * 8999)}`;
      const gate = pick(entries);
      const det = await Detection.create({
        raw_text: plate, plate_number: plate, confidence: between(0.82, 0.97), gate_id: gate._id,
        is_unauthorised: true, detected_at: t,
      });
      await Alert.create({
        detection_id: det._id, alert_type: 'UNAUTHORISED',
        message: `Unregistered plate ${plate} detected at ${gate.gate_name}`,
        is_resolved: d > 0, resolved_at: d > 0 ? new Date(t.getTime() + 3600000) : null, created_at: t,
      });
    }
  }

  // Two readings waiting in the review queue.
  for (const raw of ['DH4KA METR0 HA 1?-34', 'GAZ1PUR LA 2-77']) {
    await Detection.create({
      raw_text: raw, plate_number: raw.replace(/[^A-Z0-9]+/g, ' ').trim(), confidence: between(0.35, 0.7),
      gate_id: pick(entries)._id, needs_review: true, review_status: 'PENDING', detected_at: new Date(now.getTime() - between(5, 90) * 60000),
    });
  }

  const inside = await ParkingSession.countDocuments({ is_open: true });
  console.log(`[demo] ${vehicles.length} registered vehicles, ${eventCount} events, ${sessionCount} sessions, ${inside} inside now`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[demo] Failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
