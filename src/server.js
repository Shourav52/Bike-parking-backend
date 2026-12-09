const http = require('http');
const env = require('./config/env');
require('./models'); // register every model before syncing indexes
const connectDB = require('./config/db');
const app = require('./app');
const { initSocket } = require('./socket');
const { startOccupancyJob } = require('./jobs/occupancyJob');
const { startRetentionJob } = require('./jobs/retentionJob');

async function start() {
  try {
    await connectDB();
  } catch (err) {
    console.error('[db] Could not connect to MongoDB:', err.message);
    process.exit(1);
  }

  const server = http.createServer(app);
  initSocket(server);
  startOccupancyJob();
  startRetentionJob();

  server.listen(env.PORT, () => {
    console.log(`[server] Running on http://localhost:${env.PORT}`);
    if (env.AUTH_DISABLED) console.warn('[server] AUTH_DISABLED=true - admin routes are open (dev only)');
  });
}

start();
