// Load every model once so indexes are synced at startup.
module.exports = {
  Vehicle: require('./Vehicle'),
  Gate: require('./Gate'),
  Detection: require('./Detection'),
  ParkingEvent: require('./ParkingEvent'),
  ParkingSession: require('./ParkingSession'),
  Alert: require('./Alert'),
  OccupancySnapshot: require('./OccupancySnapshot'),
};
