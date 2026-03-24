const express = require("express");
const { userLogin } = require("../controllers/authController");
const { userDashboard, subscriptionHistory, subscriptionDetail, paymentReceipt, updateProfile, changePassword } = require("../controllers/userController");
const { saveNotificationToken, listNotifications, markNotificationsRead } = require("../controllers/notificationController");
const { auth, requireRole } = require("../middleware/auth");
const asyncHandler = require("../middleware/asyncHandler");

const router = express.Router();

router.post("/login", asyncHandler(userLogin));

router.use(auth, requireRole("resident"));
router.get("/dashboard", asyncHandler(userDashboard));
router.get("/subscriptions", asyncHandler(subscriptionHistory));
router.get("/subscriptions/:year/:month", asyncHandler(subscriptionDetail));
router.get("/receipt/:id", asyncHandler(paymentReceipt));
router.put("/profile", asyncHandler(updateProfile));
router.put("/profile/password", asyncHandler(changePassword));
router.post("/notifications/token", asyncHandler(saveNotificationToken));
router.get("/notifications", asyncHandler(listNotifications));
router.post("/notifications/read", asyncHandler(markNotificationsRead));

module.exports = router;
