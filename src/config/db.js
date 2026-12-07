const mongoose = require('mongoose');
const env = require('./env');

async function connectDB() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGODB_URI);
  const { host, name } = mongoose.connection;
  console.log(`[db] MongoDB connected: ${host}/${name}`);

  // Build the indexes defined in the schemas (unique plate, one open session per vehicle, ...).
  // createIndexes only adds missing indexes; it never drops indexes other members created.
  await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()));
  console.log('[db] Indexes ready');
}

module.exports = connectDB;
