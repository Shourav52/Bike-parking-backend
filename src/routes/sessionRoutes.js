const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { verifyAdmin } = require('../middleware/auth');
const c = require('../controllers/sessionController');

router.get('/', verifyAdmin, asyncHandler(c.listSessions));

module.exports = router;
