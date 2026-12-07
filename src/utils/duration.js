// Parking duration in whole minutes (FR-17).
// Rounds to the nearest minute and never returns a negative number
// (e.g. when a buffered exit frame arrives with a slightly earlier clock).
function durationMinutes(entryTime, exitTime) {
  const start = new Date(entryTime).getTime();
  const end = new Date(exitTime).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) throw new Error('Invalid entry or exit time');
  return Math.max(0, Math.round((end - start) / 60000));
}

module.exports = { durationMinutes };
