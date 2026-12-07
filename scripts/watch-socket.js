// Prints the live WebSocket events the dashboard will receive.
// Run: npm run watch   (keep it open while you run npm run simulate)
require('dotenv').config();
const { io } = require('socket.io-client');

const url = `http://localhost:${process.env.PORT || 5000}`;
const socket = io(url, { auth: { token: process.env.WATCH_TOKEN || '' } });

socket.on('connect', () => console.log(`[watch] Connected to ${url}. Waiting for events...\n`));
socket.on('connect_error', (err) => console.error('[watch] Connection failed:', err.message));
socket.onAny((event, payload) => {
  console.log(`[${new Date().toLocaleTimeString()}] ${event}`);
  console.log(JSON.stringify(payload, null, 2), '\n');
});
