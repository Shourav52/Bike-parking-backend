// Daily and weekly parking reports (FR-25). Follows the report sequence diagram:
// aggregate events and sessions for the period -> render PDF -> save file -> store metadata.
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { Gate, ParkingEvent, ParkingSession, Alert, Detection, Report } = require('../models');
const { TIME_ZONE, startOfDay, addDays } = require('../utils/time');

const REPORT_DIR = path.join(__dirname, '..', '..', 'storage', 'reports');

function periodFor(type, refDate) {
  const end = addDays(startOfDay(refDate), 1); // end of the chosen day
  const start = type === 'WEEKLY' ? addDays(end, -7) : addDays(end, -1);
  return { start, end };
}

// ---------- data ----------

async function buildReportData(type, refDate) {
  const { start, end } = periodFor(type, refDate);
  const inPeriod = { $gte: start, $lt: end };

  const [byType, uniqueVehicles, sessions, perGate, hourly, daily, alerts, lowConfidence, stillInside, gates] =
    await Promise.all([
      ParkingEvent.aggregate([{ $match: { event_time: inPeriod } }, { $group: { _id: '$event_type', count: { $sum: 1 } } }]),
      ParkingEvent.distinct('vehicle_id', { event_type: 'ENTRY', event_time: inPeriod }),
      ParkingSession.aggregate([
        { $match: { is_open: false, exit_time: inPeriod } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            avg: { $avg: '$duration_min' },
            max: { $max: '$duration_min' },
          },
        },
      ]),
      ParkingEvent.aggregate([
        { $match: { event_time: inPeriod, event_type: { $in: ['ENTRY', 'EXIT'] } } },
        { $group: { _id: { gate: '$gate_id', type: '$event_type' }, count: { $sum: 1 } } },
      ]),
      ParkingEvent.aggregate([
        { $match: { event_time: inPeriod, event_type: 'ENTRY' } },
        { $group: { _id: { $hour: { date: '$event_time', timezone: TIME_ZONE } }, count: { $sum: 1 } } },
      ]),
      ParkingEvent.aggregate([
        { $match: { event_time: inPeriod, event_type: { $in: ['ENTRY', 'EXIT'] } } },
        {
          $group: {
            _id: {
              day: { $dateToString: { format: '%Y-%m-%d', date: '$event_time', timezone: TIME_ZONE } },
              type: '$event_type',
            },
            count: { $sum: 1 },
          },
        },
      ]),
      Alert.aggregate([{ $match: { created_at: inPeriod } }, { $group: { _id: '$alert_type', count: { $sum: 1 } } }]),
      Detection.countDocuments({ detected_at: inPeriod, needs_review: true }).then(async (pending) => ({
        pending,
        total: await Detection.countDocuments({ detected_at: inPeriod, review_status: { $ne: 'NONE' } }),
      })),
      ParkingSession.countDocuments({ entry_time: { $lt: end }, $or: [{ is_open: true }, { exit_time: { $gte: end } }] }),
      Gate.find().lean(),
    ]);

  const count = (rows, key) => rows.find((r) => r._id === key)?.count || 0;
  const gateName = new Map(gates.map((g) => [String(g._id), g.gate_name]));

  const gateRows = new Map();
  for (const row of perGate) {
    const key = String(row._id.gate);
    if (!gateRows.has(key)) gateRows.set(key, { gate: gateName.get(key) || 'Unknown gate', entries: 0, exits: 0 });
    gateRows.get(key)[row._id.type === 'ENTRY' ? 'entries' : 'exits'] = row.count;
  }

  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, entries: 0 }));
  for (const row of hourly) hours[row._id].entries = row.count;
  const peak = hours.reduce((best, h) => (h.entries > best.entries ? h : best), hours[0]);

  const days = [];
  if (type === 'WEEKLY') {
    for (let d = new Date(start); d < end; d = addDays(d, 1)) {
      const key = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(d); // YYYY-MM-DD
      days.push({ day: key, entries: 0, exits: 0 });
    }
    for (const row of daily) {
      const slot = days.find((x) => x.day === row._id.day);
      if (slot) slot[row._id.type === 'ENTRY' ? 'entries' : 'exits'] = row.count;
    }
  }

  return {
    type,
    period_start: start,
    period_end: end,
    totals: {
      entries: count(byType, 'ENTRY'),
      exits: count(byType, 'EXIT'),
      duplicate_entries: count(byType, 'DUPLICATE_ENTRY'),
      unmatched_exits: count(byType, 'UNMATCHED_EXIT'),
      unique_vehicles: uniqueVehicles.length,
      completed_sessions: sessions[0]?.count || 0,
      avg_duration_min: sessions[0] ? Math.round(sessions[0].avg) : 0,
      longest_duration_min: sessions[0]?.max || 0,
      still_inside_at_end: stillInside,
    },
    alerts: {
      unauthorised: count(alerts, 'UNAUTHORISED'),
      unmatched_exit: count(alerts, 'UNMATCHED_EXIT'),
    },
    low_confidence: lowConfidence,
    peak_hour: peak.entries > 0 ? { hour: peak.hour, entries: peak.entries } : null,
    per_gate: [...gateRows.values()].sort((a, b) => a.gate.localeCompare(b.gate)),
    hourly: hours,
    daily: days,
  };
}

// ---------- PDF ----------

const GREEN = '#1f6f50';
const GREY = '#667085';

const fmtDate = (d) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, day: '2-digit', month: 'short', year: 'numeric' }).format(d);
const fmtDateTime = (d) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
const fmtMinutes = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
const hourLabel = (h) => `${String(h).padStart(2, '0')}:00`;

function sectionTitle(doc, text) {
  doc.moveDown(1.2);
  doc.fillColor(GREEN).font('Helvetica-Bold').fontSize(13).text(text);
  doc.moveDown(0.4);
  doc.fillColor('black').font('Helvetica').fontSize(10);
}

function table(doc, headers, rows, widths) {
  const x0 = doc.page.margins.left;
  const rowH = 20;
  const ensureSpace = () => {
    if (doc.y + rowH > doc.page.height - doc.page.margins.bottom) doc.addPage();
  };
  const drawRow = (cells, bold, shade) => {
    ensureSpace();
    const y = doc.y;
    if (shade) doc.rect(x0, y, widths.reduce((a, b) => a + b, 0), rowH).fill('#f2f4f6');
    let x = x0;
    doc.fillColor('black').font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10);
    cells.forEach((cell, i) => {
      doc.text(String(cell), x + 6, y + 6, { width: widths[i] - 12, lineBreak: false, ellipsis: true });
      x += widths[i];
    });
    doc.y = y + rowH;
  };
  drawRow(headers, true, true);
  rows.forEach((r) => drawRow(r, false, false));
  doc.x = x0;
}

function barChart(doc, hours) {
  const x0 = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const height = 120;
  if (doc.y + height + 30 > doc.page.height - doc.page.margins.bottom) doc.addPage();
  const top = doc.y;
  const max = Math.max(1, ...hours.map((h) => h.entries));
  const slot = width / 24;

  doc.moveTo(x0, top + height).lineTo(x0 + width, top + height).strokeColor('#cccccc').stroke();
  hours.forEach((h, i) => {
    const barH = (h.entries / max) * (height - 14);
    if (barH > 0) doc.rect(x0 + i * slot + 2, top + height - barH, slot - 4, barH).fill(GREEN);
    if (h.entries > 0) {
      doc.fillColor('black').fontSize(7).text(String(h.entries), x0 + i * slot, top + height - barH - 10, {
        width: slot,
        align: 'center',
      });
    }
    if (i % 3 === 0) {
      doc.fillColor(GREY).fontSize(7).text(hourLabel(i), x0 + i * slot - 4, top + height + 4, { width: slot + 8 });
    }
  });
  doc.fillColor('black').fontSize(10);
  doc.x = x0;
  doc.y = top + height + 20;
}

function renderPdf(data, filePath, generatedByName) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: 'Parking Report' } });
    const stream = fs.createWriteStream(filePath);
    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.pipe(stream);

    const t = data.totals;
    const periodText =
      data.type === 'DAILY'
        ? fmtDate(data.period_start)
        : `${fmtDate(data.period_start)} - ${fmtDate(addDays(data.period_end, -1))}`;

    // Header
    doc.rect(0, 0, doc.page.width, 90).fill(GREEN);
    doc.fillColor('white').font('Helvetica-Bold').fontSize(20).text('Smart Campus Bike Parking', 48, 28);
    doc.font('Helvetica').fontSize(12).text(`${data.type === 'DAILY' ? 'Daily' : 'Weekly'} Parking Report  |  ${periodText}`, 48, 56);
    doc.fillColor(GREY).fontSize(9).text(`Generated ${fmtDateTime(new Date())}${generatedByName ? ` by ${generatedByName}` : ''}`, 48, 104);
    doc.y = 120;

    sectionTitle(doc, 'Summary');
    table(
      doc,
      ['Measure', 'Value'],
      [
        ['Total entries', t.entries],
        ['Total exits', t.exits],
        ['Different motorcycles', t.unique_vehicles],
        ['Completed parking sessions', t.completed_sessions],
        ['Average parking duration', fmtMinutes(t.avg_duration_min)],
        ['Longest parking duration', fmtMinutes(t.longest_duration_min)],
        ['Still inside at end of period', t.still_inside_at_end],
        ['Peak entry hour', data.peak_hour ? `${hourLabel(data.peak_hour.hour)} (${data.peak_hour.entries} entries)` : '-'],
      ],
      [300, 199]
    );

    sectionTitle(doc, 'Security');
    table(
      doc,
      ['Measure', 'Value'],
      [
        ['Unauthorized vehicle alerts', data.alerts.unauthorised],
        ['Exits without entry', data.alerts.unmatched_exit],
        ['Duplicate entry readings', t.duplicate_entries],
        ['Low-confidence readings sent to review', data.low_confidence.total],
        ['Still waiting for review', data.low_confidence.pending],
      ],
      [300, 199]
    );

    sectionTitle(doc, 'By gate');
    if (data.per_gate.length) {
      table(doc, ['Gate', 'Entries', 'Exits'], data.per_gate.map((g) => [g.gate, g.entries, g.exits]), [259, 120, 120]);
    } else {
      doc.fillColor(GREY).text('No gate activity in this period.');
    }

    sectionTitle(doc, 'Entries by hour');
    barChart(doc, data.hourly);

    if (data.type === 'WEEKLY') {
      sectionTitle(doc, 'By day');
      table(
        doc,
        ['Day', 'Entries', 'Exits'],
        data.daily.map((d) => [fmtDate(new Date(`${d.day}T12:00:00`)), d.entries, d.exits]),
        [259, 120, 120]
      );
    }

    doc.end();
  });
}

// ---------- public ----------

async function generateReport({ type, refDate, admin }) {
  const data = await buildReportData(type, refDate);
  fs.mkdirSync(REPORT_DIR, { recursive: true });

  const report = new Report({
    report_type: type,
    period_start: data.period_start,
    period_end: data.period_end,
    generated_by: admin?.id || null,
    summary: data,
  });
  const filePath = path.join(REPORT_DIR, `${report._id}.pdf`);
  await renderPdf(data, filePath, admin?.name);

  report.file_path = filePath;
  report.file_url = `/api/reports/${report._id}/download`;
  await report.save();
  return report;
}

module.exports = { generateReport, buildReportData, periodFor, REPORT_DIR };
