const express = require("express");
const { createRazorpayOrder, verifyRazorpayPayment, razorpayWebhook } = require("../controllers/paymentController");
const { auth, requireRole } = require("../middleware/auth");
const asyncHandler = require("../middleware/asyncHandler");

const router = express.Router();

router.post("/order", auth, requireRole("resident"), asyncHandler(createRazorpayOrder));
router.post("/verify", auth, requireRole("resident"), asyncHandler(verifyRazorpayPayment));
router.post("/webhook", asyncHandler(razorpayWebhook));

module.exports = router;
