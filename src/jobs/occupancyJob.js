// Scheduled occupancy snapshot + consistency check (NFR-10).
const env = require('../config/env');
const { saveSnapshots } = require('../services/occupancyService');

function startOccupancyJob() {
  const everyMs = env.OCCUPANCY_SNAPSHOT_MINUTES * 60 * 1000;

  const run = async () => {
    try {
      const result = await saveSnapshots();
      console.log(
        `[job] Occupancy snapshot: ${result.total_inside} inside, ${result.open_sessions} open sessions, ` +
          (result.consistent ? 'consistent' : 'MISMATCH')
      );
    } catch (err) {
      console.error('[job] Occupancy snapshot failed:', err.message);
    }
  };

  run();
  return setInterval(run, everyMs);
}

module.exports = { startOccupancyJob };
