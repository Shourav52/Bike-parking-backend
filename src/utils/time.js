// Date helpers that use the server's own time zone (e.g. Asia/Dhaka).
const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

module.exports = { TIME_ZONE, startOfDay, addDays };
