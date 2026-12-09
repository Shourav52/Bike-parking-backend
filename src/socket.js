// Live dashboard updates over WebSocket (FR-24). Member 5's dashboard listens to these events:
//   parking:entry            a vehicle entered
//   parking:exit             a vehicle left
//   parking:duplicate_entry  vehicle already inside was seen at an entry gate
//   occupancy:update         new occupancy numbers
//   alert:new                unauthorised vehicle / unmatched exit
//   alert:resolved           an alert was resolved
//   detection:review         low-confidence detection added to the review queue
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const env = require('./config/env');

let io = null;

function initSocket(httpServer) {
  io = new Server(httpServer, { cors: { origin: env.CLIENT_URLS } });

  // NFR-19: only logged-in admins receive live parking data.
  io.use((socket, next) => {
    if (env.AUTH_DISABLED) return next();
    try {
      jwt.verify(socket.handshake.auth?.token, env.JWT_SECRET);
      return next();
    } catch {
      return next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`[socket] dashboard connected: ${socket.id}`);
  });
  return io;
}

function emit(event, payload) {
  if (io) io.emit(event, payload);
}

module.exports = { initSocket, emit };
