// Copies plate images saved on this computer's disk (storage/plates/*.jpg, from local runs)
// into MongoDB, so the live website can show them too.  Run once:  npm run upload-images
require('../src/models');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const { Detection, PlateImage } = require('../src/models');
const { PLATE_DIR } = require('../src/services/parkingService');

async function main() {
  await connectDB();
  if (!fs.existsSync(PLATE_DIR)) {
    console.log('[images] No storage/plates folder here. Nothing to upload.');
    return mongoose.disconnect();
  }
  let uploaded = 0;
  let skipped = 0;
  for (const name of fs.readdirSync(PLATE_DIR).filter((f) => f.endsWith('.jpg'))) {
    const id = name.replace('.jpg', '');
    if (!mongoose.isValidObjectId(id) || !(await Detection.exists({ _id: id })) || (await PlateImage.exists({ detection_id: id }))) {
      skipped += 1;
      continue;
    }
    await PlateImage.create({ detection_id: id, data: fs.readFileSync(path.join(PLATE_DIR, name)) });
    uploaded += 1;
  }
  console.log(`[images] Uploaded ${uploaded} image(s) to MongoDB, skipped ${skipped}.`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[images] Failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
