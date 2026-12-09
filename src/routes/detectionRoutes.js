const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { verifyAdmin } = require('../middleware/auth');
const c = require('../controllers/detectionController');

// <img src> cannot send headers, so the image route also accepts ?token=
const tokenFromQuery = (req, res, next) => {
  if (!req.headers.authorization && typeof req.query.token === 'string') {
    req.headers.authorization = `Bearer ${req.query.token}`;
  }
  next();
};

router.get('/:id/image', tokenFromQuery, verifyAdmin, asyncHandler(c.detectionImage));
router.use(verifyAdmin);
router.get('/', asyncHandler(c.listDetections));
router.patch('/:id', asyncHandler(c.reviewDetection));

module.exports = router;
