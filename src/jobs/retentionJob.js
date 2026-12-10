// NFR-19: plate images are kept only for the retention period set by the campus authority
// (IMAGE_RETENTION_DAYS, default 30). Older image files are deleted once a day and the
// detection records no longer point to them. The text records (plate, time, gate) are kept.
const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const { Detection, PlateImage } = require('../models');
const { PLATE_DIR } = require('../services/parkingService');

async function deleteOldImages() {
  const cutoff = new Date(Date.now() - env.IMAGE_RETENTION_DAYS * 24 * 3600 * 1000);
  const old = await Detection.find({ detected_at: { $lt: cutoff }, image_url: { $ne: null } }).select('_id').lean();
  let removed = 0;
  for (const d of old) {
    const file = path.join(PLATE_DIR, `${d._id}.jpg`);
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
      removed += 1;
    }
  }
  const { deletedCount } = await PlateImage.deleteMany({ created_at: { $lt: cutoff } });
  removed += deletedCount || 0;
  if (old.length) {
    await Detection.updateMany({ _id: { $in: old.map((d) => d._id) } }, { $set: { image_url: null } });
  }
  return removed;
}

function startRetentionJob() {
  const run = async () => {
    try {
      const removed = await deleteOldImages();
      if (removed) console.log(`[job] Deleted ${removed} plate image(s) older than ${env.IMAGE_RETENTION_DAYS} days`);
    } catch (err) {
      console.error('[job] Image retention failed:', err.message);
    }
  };
  run();
  return setInterval(run, 24 * 3600 * 1000);
}

module.exports = { startRetentionJob, deleteOldImages };
