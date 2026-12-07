require('dotenv').config();

const required = ['MONGODB_URI', 'JWT_SECRET', 'VISION_SERVICE_KEY'];
for (const key of required) {
  if (!process.env[key]) {
    console.error(`[env] Missing ${key} in .env file. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
}

module.exports = {
  PORT: Number(process.env.PORT) || 5000,
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  MONGODB_URI: process.env.MONGODB_URI,
  JWT_SECRET: process.env.JWT_SECRET,
  AUTH_DISABLED: process.env.AUTH_DISABLED === 'true',
  VISION_SERVICE_KEY: process.env.VISION_SERVICE_KEY,
  CONFIDENCE_THRESHOLD: Number(process.env.CONFIDENCE_THRESHOLD) || 0.8,
  OCCUPANCY_SNAPSHOT_MINUTES: Number(process.env.OCCUPANCY_SNAPSHOT_MINUTES) || 5,
};
