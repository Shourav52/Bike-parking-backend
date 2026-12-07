const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { verifyAdmin } = require('../middleware/auth');
const c = require('../controllers/alertController');

router.get('/', verifyAdmin, asyncHandler(c.listAlerts));
router.patch('/:id', verifyAdmin, asyncHandler(c.resolveAlert));

module.exports = router;
