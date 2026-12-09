const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { verifyAdmin } = require('../middleware/auth');
const c = require('../controllers/dashboardController');

router.get('/summary', verifyAdmin, asyncHandler(c.summary));

module.exports = router;
