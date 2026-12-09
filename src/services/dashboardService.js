// Dashboard numbers (FR-24). Follows the dashboard sequence diagram:
// count vehicles inside per gate, today's sessions, open alerts, recent activity.
const { Vehicle, ParkingEvent, ParkingSession, Alert, Detection } = require('../models');
const { getOccupancy } = require('./occupancyService');
const { TIME_ZONE, startOfDay } = require('../utils/time');

async function getRecentActivity(limit = 10) {
  return ParkingEvent.find()
    .sort({ event_time: -1 })
    .limit(limit)
    .populate('gate_id', 'gate_name gate_type')
    .populate('vehicle_id', 'plate_number owner_name student_id')
    .lean();
}

async function getSummary() {
  const todayStart = startOfDay();
  const today = { $gte: todayStart };

  const [
    occupancy,
    entriesToday,
    exitsToday,
    openAlerts,
    pendingReviews,
    registeredVehicles,
    durationToday,
    hourly,
    recent,
  ] = await Promise.all([
    getOccupancy(),
    ParkingEvent.countDocuments({ event_type: 'ENTRY', event_time: today }),
    ParkingEvent.countDocuments({ event_type: 'EXIT', event_time: today }),
    Alert.countDocuments({ is_resolved: false }),
    Detection.countDocuments({ review_status: 'PENDING' }),
    Vehicle.countDocuments({ is_registered: true }),
    ParkingSession.aggregate([
      { $match: { is_open: false, exit_time: today } },
      { $group: { _id: null, avg: { $avg: '$duration_min' }, count: { $sum: 1 } } },
    ]),
    ParkingEvent.aggregate([
      { $match: { event_type: { $in: ['ENTRY', 'EXIT'] }, event_time: today } },
      {
        $group: {
          _id: { hour: { $hour: { date: '$event_time', timezone: TIME_ZONE } }, type: '$event_type' },
          count: { $sum: 1 },
        },
      },
    ]),
    getRecentActivity(10),
  ]);

  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, entries: 0, exits: 0 }));
  for (const row of hourly) {
    const slot = hours[row._id.hour];
    if (row._id.type === 'ENTRY') slot.entries = row.count;
    else slot.exits = row.count;
  }

  return {
    occupancy,
    today: {
      entries: entriesToday,
      exits: exitsToday,
      completed_sessions: durationToday[0]?.count || 0,
      avg_duration_min: durationToday[0] ? Math.round(durationToday[0].avg) : null,
      hourly: hours,
    },
    open_alerts: openAlerts,
    pending_reviews: pendingReviews,
    registered_vehicles: registeredVehicles,
    recent_activity: recent,
    generated_at: new Date(),
  };
}

module.exports = { getSummary, getRecentActivity };
