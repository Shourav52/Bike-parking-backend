const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const { verifyAdmin, verifyVisionService } = require('./middleware/auth');
const sanitize = require('./middleware/sanitize');
const { notFound, errorHandler } = require('./middleware/error');

const app = express();
app.set('trust proxy', 1); // Render/Vercel proxies: real client IP for the login rate limit

app.use(helmet());
app.use(cors({ origin: env.CLIENT_URLS }));
app.use(express.json({ limit: '5mb' })); // plate images arrive as base64
app.use(sanitize);

app.get('/api/health', (req, res) => res.json({ success: true, status: 'ok', time: new Date() }));

// ---- Authentication & Vehicle Management ----
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/admins', require('./routes/adminRoutes'));
app.use('/api/vehicles', require('./routes/vehicleRoutes'));

// ---- Entry-Exit & Parking Management ----
app.use('/api/events', require('./routes/eventRoutes'));
app.use('/api/sessions', require('./routes/sessionRoutes'));
app.use('/api/occupancy', require('./routes/occupancyRoutes'));
app.use('/api/alerts', require('./routes/alertRoutes'));
// Gate list: admins (dashboard) or the vision service (x-service-key header).
app.use('/api/gates', (req, res, next) => (req.headers['x-service-key'] ? verifyVisionService : verifyAdmin)(req, res, next), require('./routes/gateRoutes'));
app.use('/api', require('./routes/statusRoutes')); // /api/status, /api/vehicles/:id/status

// ---- Dashboard & Reporting ----
app.use('/api/dashboard', require('./routes/dashboardRoutes'));
app.use('/api/detections', require('./routes/detectionRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));

// ---- Website gate camera ----
app.use('/api/scan', require('./routes/scanRoutes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
