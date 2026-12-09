const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { verifyAdmin } = require('../middleware/auth');
const c = require('../controllers/scanController');

router.post('/', verifyAdmin, asyncHandler(c.scan));

module.exports = router;
