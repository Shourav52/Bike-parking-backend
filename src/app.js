const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const { verifyAdmin } = require('./middleware/auth');
const { notFound, errorHandler } = require('./middleware/error');

const app = express();

app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL }));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (req, res) => res.json({ success: true, status: 'ok', time: new Date() }));

// ---- Member 4: Entry-Exit & Parking Management ----
app.use('/api/events', require('./routes/eventRoutes'));
app.use('/api/sessions', require('./routes/sessionRoutes'));
app.use('/api/occupancy', require('./routes/occupancyRoutes'));
app.use('/api/alerts', require('./routes/alertRoutes'));
app.use('/api/gates', verifyAdmin, require('./routes/gateRoutes'));
app.use('/api', require('./routes/statusRoutes')); // /api/status, /api/vehicles/:id/status

// ---- Other members plug their routes in here ----
// app.use('/api/auth', require('./routes/authRoutes'));          // Member 1
// app.use('/api/vehicles', require('./routes/vehicleRoutes'));   // Member 1
// app.use('/api/detections', require('./routes/detectionRoutes')); // Member 5 (review queue)
// app.use('/api/dashboard', require('./routes/dashboardRoutes')); // Member 5
// app.use('/api/reports', require('./routes/reportRoutes'));      // Member 5

app.use(notFound);
app.use(errorHandler);

module.exports = app;
