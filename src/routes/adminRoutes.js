const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { verifyAdmin, requireRole } = require('../middleware/auth');
const c = require('../controllers/authController');

router.use(verifyAdmin, requireRole('SUPER_ADMIN'));
router.get('/', asyncHandler(c.listAdmins));
router.patch('/:id', asyncHandler(c.updateAdmin));

module.exports = router;
