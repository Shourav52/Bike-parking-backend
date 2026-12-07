const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { verifyAdmin } = require('../middleware/auth');
const c = require('../controllers/statusController');

router.get('/status', verifyAdmin, asyncHandler(c.statusByQuery));
router.get('/vehicles/:id/status', verifyAdmin, asyncHandler(c.statusById));

module.exports = router;
