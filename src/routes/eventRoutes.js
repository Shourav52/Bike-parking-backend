const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { verifyAdmin, verifyVisionService } = require('../middleware/auth');
const c = require('../controllers/eventController');

router.post('/', verifyVisionService, asyncHandler(c.createEvent)); // vision service -> backend
router.get('/', verifyAdmin, asyncHandler(c.listEvents)); // dashboard history

module.exports = router;
