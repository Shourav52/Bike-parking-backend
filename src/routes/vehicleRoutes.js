const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { verifyAdmin } = require('../middleware/auth');
const c = require('../controllers/vehicleController');

router.use(verifyAdmin);
router.get('/', asyncHandler(c.listVehicles));
router.get('/search', asyncHandler(c.searchVehicles)); // must stay above /:id
router.get('/:id', asyncHandler(c.getVehicle));
router.post('/', asyncHandler(c.createVehicle));
router.patch('/:id', asyncHandler(c.updateVehicle));
router.delete('/:id', asyncHandler(c.removeVehicle));

module.exports = router;
