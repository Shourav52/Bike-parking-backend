// Occupancy (FR-19, NFR-10).
// The number of motorcycles inside is always counted from the open sessions,
// so the occupancy figure can never drift away from the sessions.
// "Per gate" = vehicles currently inside that came in through that entry gate.
const { Gate, ParkingSession, OccupancySnapshot } = require('../models');

async function getOccupancy() {
  const [counts, entryGates] = await Promise.all([
    ParkingSession.aggregate([
      { $match: { is_open: true } },
      {
        $lookup: {
          from: 'parking_events',
          localField: 'entry_event_id',
          foreignField: '_id',
          as: 'entry',
        },
      },
      { $unwind: { path: '$entry', preserveNullAndEmptyArrays: true } },
      { $group: { _id: '$entry.gate_id', total_inside: { $sum: 1 } } },
    ]),
    Gate.find({ gate_type: 'ENTRY' }).select('gate_name is_active').lean(),
  ]);

  const countByGate = new Map(counts.map((c) => [String(c._id), c.total_inside]));
  const perGate = entryGates.map((g) => ({
    gate_id: g._id,
    gate_name: g.gate_name,
    is_active: g.is_active,
    total_inside: countByGate.get(String(g._id)) || 0,
  }));

  const total = counts.reduce((sum, c) => sum + c.total_inside, 0);
  return { total_inside: total, per_gate: perGate, updated_at: new Date() };
}

// Saves one snapshot per entry gate and checks that the per-gate numbers add up to
// the number of open sessions (NFR-10 reconciliation). Returns the occupancy it saved.
async function saveSnapshots() {
  const occupancy = await getOccupancy();
  const openSessions = await ParkingSession.countDocuments({ is_open: true });
  const perGateSum = occupancy.per_gate.reduce((sum, g) => sum + g.total_inside, 0);

  if (perGateSum !== openSessions) {
    console.warn(
      `[occupancy] Mismatch: ${openSessions} open sessions but gates add up to ${perGateSum}. ` +
        'Some open sessions point to a missing or non-entry gate.'
    );
  }

  const capturedAt = new Date();
  if (occupancy.per_gate.length) {
    await OccupancySnapshot.insertMany(
      occupancy.per_gate.map((g) => ({
        gate_id: g.gate_id,
        total_inside: g.total_inside,
        captured_at: capturedAt,
      }))
    );
  }
  return { ...occupancy, open_sessions: openSessions, consistent: perGateSum === openSessions };
}

module.exports = { getOccupancy, saveSnapshots };
