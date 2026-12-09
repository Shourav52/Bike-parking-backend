// Adds sample gates and vehicles so the Entry-Exit module can be tested before
// Member 1 and Member 2 finish their parts.
//   npm run seed          -> add/update sample gates + vehicles (keeps existing data)
//   npm run seed:reset    -> same, and also clears parking data (events, sessions, alerts, detections, snapshots)
require('../src/models');
const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const bcrypt = require('bcryptjs');
const { Admin, Gate, Vehicle, Detection, ParkingEvent, ParkingSession, Alert, OccupancySnapshot } = require('../src/models');

// Default login, created only when no admin exists. Change the password after the first login.
const DEFAULT_ADMIN = { username: 'admin', password: 'Admin1234', full_name: 'System Admin', email: 'admin@campus.local' };

const gates = [
  { gate_name: 'Main Gate - Entry', gate_type: 'ENTRY', location: 'Main Gate', camera_url: 'rtsp://camera-main-entry' },
  { gate_name: 'Main Gate - Exit', gate_type: 'EXIT', location: 'Main Gate', camera_url: 'rtsp://camera-main-exit' },
  { gate_name: 'Back Gate - Entry', gate_type: 'ENTRY', location: 'Back Gate', camera_url: 'rtsp://camera-back-entry' },
  { gate_name: 'Back Gate - Exit', gate_type: 'EXIT', location: 'Back Gate', camera_url: 'rtsp://camera-back-exit' },
];

const vehicles = [
  { plate_number: 'DHAKA METRO-HA 12-3456', owner_name: 'Rahim Uddin', student_id: '221-35-001', department: 'SWE', brand: 'Yamaha', model: 'FZS V3', colour: 'Blue' },
  { plate_number: 'DHAKA METRO-LA 45-6789', owner_name: 'Karim Hasan', student_id: '221-35-002', department: 'CSE', brand: 'Honda', model: 'CB Hornet', colour: 'Red' },
  { plate_number: 'DHAKA METRO-HA 22-1100', owner_name: 'Nusrat Jahan', student_id: '221-35-003', department: 'EEE', brand: 'Suzuki', model: 'Gixxer', colour: 'Black' },
  { plate_number: 'NARSINGDI-HA 11-2233', owner_name: 'Tanvir Ahmed', student_id: '221-35-004', department: 'SWE', brand: 'Bajaj', model: 'Pulsar 150', colour: 'Black' },
  { plate_number: 'DHAKA METRO-GA 33-4455', owner_name: 'Faria Islam', student_id: '221-35-005', department: 'BBA', brand: 'TVS', model: 'Apache RTR', colour: 'White' },
];

async function main() {
  await connectDB();

  if (process.argv.includes('--reset-parking')) {
    await Promise.all([
      Detection.deleteMany({}),
      ParkingEvent.deleteMany({}),
      ParkingSession.deleteMany({}),
      Alert.deleteMany({}),
      OccupancySnapshot.deleteMany({}),
    ]);
    console.log('[seed] Parking data cleared');
  }

  if ((await Admin.estimatedDocumentCount()) === 0) {
    await Admin.create({
      username: DEFAULT_ADMIN.username,
      full_name: DEFAULT_ADMIN.full_name,
      email: DEFAULT_ADMIN.email,
      role: 'SUPER_ADMIN',
      password_hash: await bcrypt.hash(DEFAULT_ADMIN.password, 10),
    });
    console.log(`[seed] Default admin created -> username: ${DEFAULT_ADMIN.username}  password: ${DEFAULT_ADMIN.password}`);
  }

  for (const g of gates) {
    await Gate.updateOne({ gate_name: g.gate_name }, { $set: g }, { upsert: true });
  }
  for (const v of vehicles) {
    // new Vehicle() runs the plate normaliser, so the stored plate matches what the OCR side sends.
    const { _id, ...data } = new Vehicle(v).toObject();
    await Vehicle.updateOne({ plate_number: data.plate_number }, { $set: data }, { upsert: true });
  }

  const savedGates = await Gate.find().sort({ gate_name: 1 }).lean();
  console.log('\n[seed] Gates (give these ids to the vision service):');
  console.table(savedGates.map((g) => ({ id: String(g._id), name: g.gate_name, type: g.gate_type })));

  const savedVehicles = await Vehicle.find().sort({ plate_number: 1 }).lean();
  console.log('[seed] Registered vehicles:');
  console.table(savedVehicles.map((v) => ({ plate: v.plate_number, owner: v.owner_name, student_id: v.student_id })));

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[seed] Failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
