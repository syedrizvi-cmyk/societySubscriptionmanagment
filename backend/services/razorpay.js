const Razorpay = require("razorpay");
const crypto = require("crypto");

const client = process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
  ? new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    })
  : null;

async function createOrder({ amount, currency = "INR", receipt, notes }) {
  if (process.env.NODE_ENV === "test") {
    return {
      id: "order_test_123",
      entity: "order",
      amount: Math.round(amount * 100),
      amount_paid: 0,
      amount_due: Math.round(amount * 100),
      currency,
      receipt,
      notes,
      status: "created",
      attempts: 0,
      created_at: Math.floor(Date.now() / 1000)
    };
  }
  if (!client) throw new Error("Razorpay not configured");
  return client.orders.create({ amount: Math.round(amount * 100), currency, receipt, notes });
}

function verifyPaymentSignature({ order_id, payment_id, signature }) {
  const body = `${order_id}|${payment_id}`;
  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(body)
    .digest("hex");
  return expected === signature;
}

function verifyWebhookSignature(rawBody, signature) {
  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest("hex");
  return expected === signature;
}

module.exports = { createOrder, verifyPaymentSignature, verifyWebhookSignature };
