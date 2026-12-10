// Load every model once so indexes are synced at startup.
module.exports = {
  Admin: require('./Admin'),
  RevokedToken: require('./RevokedToken'),
  Vehicle: require('./Vehicle'),
  Gate: require('./Gate'),
  Detection: require('./Detection'),
  ParkingEvent: require('./ParkingEvent'),
  ParkingSession: require('./ParkingSession'),
  Alert: require('./Alert'),
  OccupancySnapshot: require('./OccupancySnapshot'),
  Report: require('./Report'),
  PlateImage: require('./PlateImage'),
};
