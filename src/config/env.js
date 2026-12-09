require('dotenv').config();

const required = ['MONGODB_URI', 'JWT_SECRET', 'VISION_SERVICE_KEY'];
for (const key of required) {
  if (!process.env[key]) {
    console.error(`[env] Missing ${key} in .env file. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
}

module.exports = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT) || 5000,
  CLIENT_URL: (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim(),
  // Several allowed frontends, comma separated (e.g. the Vercel link and localhost).
  CLIENT_URLS: (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((u) => u.trim().replace(/\/$/, '')),
  MONGODB_URI: process.env.MONGODB_URI,
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '8h',
  AUTH_DISABLED: process.env.AUTH_DISABLED === 'true',
  VISION_SERVICE_KEY: process.env.VISION_SERVICE_KEY,
  VISION_URL: (process.env.VISION_URL || 'http://localhost:8000').replace(/\/$/, ''),
  CONFIDENCE_THRESHOLD: Number(process.env.CONFIDENCE_THRESHOLD) || 0.8,
  OCCUPANCY_SNAPSHOT_MINUTES: Number(process.env.OCCUPANCY_SNAPSHOT_MINUTES) || 5,
  // FR-14: ignore the same plate at the same gate within this many seconds.
  DEBOUNCE_SECONDS: Number(process.env.DEBOUNCE_SECONDS) || 30,
  // NFR-19: plate images older than this are deleted.
  IMAGE_RETENTION_DAYS: Number(process.env.IMAGE_RETENTION_DAYS) || 30,
};
