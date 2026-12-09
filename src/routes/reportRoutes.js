const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { verifyAdmin } = require('../middleware/auth');
const c = require('../controllers/reportController');

router.use(verifyAdmin);
router.get('/', asyncHandler(c.listReports));
router.post('/', asyncHandler(c.createReport));
router.get('/:id/download', asyncHandler(c.downloadReport));

module.exports = router;
