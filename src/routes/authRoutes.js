const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const rateLimit = require('../middleware/rateLimit');
const { verifyAdmin, requireRole } = require('../middleware/auth');
const { Admin } = require('../models');
const c = require('../controllers/authController');

const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many login attempts. Try again in 15 minutes.' });
const resetLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, message: 'Too many reset requests. Try again later.' });

// First account: anyone may create it. After that: only a logged-in SUPER_ADMIN.
const firstAdminOrSuperAdmin = asyncHandler(async (req, res, next) => {
  if ((await Admin.estimatedDocumentCount()) === 0) return next();
  return verifyAdmin(req, res, (err) => {
    if (err) return next(err);
    return requireRole('SUPER_ADMIN')(req, res, next);
  });
});

router.get('/setup-status', asyncHandler(c.setupStatus));
router.post('/register', firstAdminOrSuperAdmin, asyncHandler(c.register));
router.post('/login', loginLimit, asyncHandler(c.login));
router.post('/logout', verifyAdmin, asyncHandler(c.logout));
router.get('/me', verifyAdmin, asyncHandler(c.me));
router.post('/forgot-password', resetLimit, asyncHandler(c.forgotPassword));
router.post('/reset-password', resetLimit, asyncHandler(c.resetPassword));
router.post('/change-password', verifyAdmin, asyncHandler(c.changePassword));

module.exports = router;
