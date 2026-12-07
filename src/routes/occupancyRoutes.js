const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { verifyAdmin } = require('../middleware/auth');
const c = require('../controllers/occupancyController');

router.get('/', verifyAdmin, asyncHandler(c.current));
router.get('/snapshots', verifyAdmin, asyncHandler(c.snapshots));

module.exports = router;
