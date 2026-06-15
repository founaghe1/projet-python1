const express = require("express");
const router  = express.Router();
const auth    = require("../middleware/auth");
const Payment = require("../models/Payment");
const Order   = require("../models/Order");
const User    = require("../models/User");
const socket  = require("../services/socketService");
const {
  createWavePayment,
  createOrangeMoneyPayment,
  confirmPayment,
  checkPayDunyaStatus,
  buildPaymentMessage,
} = require("../services/paymentService");
const { sendWhatsApp } = require("../services/botService");

const MIN_AMOUNT = 200;

// Émet les événements socket vers le dashboard (broadcast — pas besoin de room join)
function emitPaymentConfirmed(payment) {
  socket.emit("payment:confirmed", { paymentId: payment._id, method: payment.method, orderId: payment.order });
  socket.emit("order:updated",     { orderId: payment.order, status: "paid" });
}

function checkAmount(order, res) {
  if (!order.totalAmount || order.totalAmount < MIN_AMOUNT) {
    res.status(400).json({
      error: `Montant de la commande insuffisant (${order.totalAmount || 0} FCFA). Le minimum PayDunya est ${MIN_AMOUNT} FCFA.`,
      hint: "Cliquez sur l'icone crayon dans la colonne Montant pour saisir le vrai montant avant d'envoyer le lien.",
      currentAmount: order.totalAmount || 0,
    });
    return false;
  }
  return true;
}

// POST /api/payments/wave
router.post("/wave", auth, async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.body.orderId, shopId: req.user._id });
    if (!order) return res.status(404).json({ error: "Commande introuvable" });
    if (!checkAmount(order, res)) return;

    const shop = await User.findById(req.user._id).select("shopName city").lean();
    const result = await createWavePayment({ order, amount: order.totalAmount, clientPhone: order.clientPhone, shopId: req.user._id, shopName: shop?.shopName, shopCity: shop?.city });
    const msg = buildPaymentMessage({ method:"wave", paymentLink:result.paymentLink, amount:order.totalAmount, ref:result.ref, mode:result.mode });
    await sendWhatsApp(order.clientPhone, msg, req.user._id).catch(console.error);
    socket.emit("payment:new", { method: "wave" });
    res.json({ payment:result.payment, paymentLink:result.paymentLink, mode:result.mode });
  } catch (err) {
    console.error("Wave/PayDunya error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/payments/orange
router.post("/orange", auth, async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.body.orderId, shopId: req.user._id });
    if (!order) return res.status(404).json({ error: "Commande introuvable" });
    if (!checkAmount(order, res)) return;

    const shop = await User.findById(req.user._id).select("shopName city").lean();
    const result = await createOrangeMoneyPayment({ order, amount: order.totalAmount, clientPhone: order.clientPhone, shopId: req.user._id, shopName: shop?.shopName, shopCity: shop?.city });
    const msg = buildPaymentMessage({ method:"orange_money", paymentLink:result.paymentLink, amount:order.totalAmount, ref:result.ref, mode:result.mode });
    await sendWhatsApp(order.clientPhone, msg, req.user._id).catch(console.error);
    socket.emit("payment:new", { method: "orange_money" });
    res.json({ payment:result.payment, paymentLink:result.paymentLink, mode:result.mode });
  } catch (err) {
    console.error("Orange/PayDunya error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/payments/callback  (PayDunya webhook)
router.post("/callback", async (req, res) => {
  try {
    res.status(200).json({ status: "ok" });
    const data = req.body;
    console.log("PayDunya callback raw:", JSON.stringify(data));

    // PayDunya sandbox envoie les données en clés plates bracket-notation :
    //   "data[custom_data][ref]", "data[invoice][token]", "data[status]"
    const ref =
      data["data[custom_data][ref]"] ||
      data?.custom_data?.ref;

    const pdStatus = (
      data["data[status]"] ||
      data?.status ||
      ""
    ).toLowerCase();

    console.log("Callback ref:", ref, "| pdStatus:", pdStatus);

    if (!ref)                     { console.log("Callback ignoré: ref manquant"); return; }
    if (pdStatus !== "completed") { console.log("Callback ignoré: statut", pdStatus); return; }

    const payment = await confirmPayment(ref, data);
    emitPaymentConfirmed(payment);
    console.log("Paiement confirmé:", ref);
  } catch (err) {
    console.error("Callback PayDunya error:", err.message);
  }
});

// GET /api/payments/success
router.get("/success", async (req, res) => {
  const { ref } = req.query;
  try {
    if (ref) {
      const payment = await Payment.findOne({ externalRef: ref });
      if (payment && payment.status !== "completed") {
        const confirmed = await confirmPayment(ref, {});
        emitPaymentConfirmed(confirmed);
      }
    }
  } catch (err) { console.error(err.message); }
  res.send(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Paiement confirme</title><style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f0faf5}.card{background:#fff;border-radius:16px;padding:40px;text-align:center;box-shadow:0 4px 24px rgba(0,0,0,.08);max-width:360px}.icon{font-size:48px;margin-bottom:12px}h2{color:#0a4d30;margin:0 0 8px}p{color:#666;font-size:14px;margin:0}.ref{font-family:monospace;background:#f0faf5;padding:6px 12px;border-radius:6px;font-size:13px;color:#0a4d30;margin-top:12px;display:inline-block}</style></head><body><div class="card"><div class="icon">&#x2705;</div><h2>Paiement confirme !</h2><p>Votre paiement a ete recu.<br/>Vous serez contacte pour la livraison.</p>${ref?`<div class="ref">Ref : ${ref}</div>`:""}</div></body></html>`);
});

// GET /api/payments/cancel
router.get("/cancel", (req, res) => {
  res.send(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Annule</title><style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#fff5f5}.card{background:#fff;border-radius:16px;padding:40px;text-align:center;box-shadow:0 4px 24px rgba(0,0,0,.08);max-width:360px}.icon{font-size:48px;margin-bottom:12px}h2{color:#c0392b;margin:0 0 8px}p{color:#666;font-size:14px;margin:0}</style></head><body><div class="card"><div class="icon">&#x274C;</div><h2>Paiement annule</h2><p>Contactez-nous sur WhatsApp pour reessayer.</p></div></body></html>`);
});

// POST /api/payments/verify — vérifier manuellement le statut PayDunya
router.post("/verify", auth, async (req, res) => {
  try {
    const { paymentId } = req.body;
    if (!paymentId) return res.status(400).json({ error: "paymentId requis" });

    const payment = await Payment.findOne({ _id: paymentId, shopId: req.user._id });
    if (!payment) return res.status(404).json({ error: "Paiement introuvable" });
    if (payment.status === "completed") return res.json({ already: true, payment });

    const { invoiceToken } = payment;
    if (!invoiceToken) return res.status(400).json({ error: "Token PayDunya manquant — recréez le lien de paiement" });

    const details = await checkPayDunyaStatus(invoiceToken);
    console.log("PayDunya verify details:", JSON.stringify(details));

    const pdStatus = (details?.invoice?.status || "").toLowerCase();
    if (pdStatus !== "completed") {
      return res.json({ confirmed: false, pdStatus: pdStatus || "unknown" });
    }

    const updated = await confirmPayment(payment.externalRef, details);
    emitPaymentConfirmed(updated);
    res.json({ confirmed: true, payment: updated });
  } catch (err) {
    console.error("Verify payment error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/payments/:id
router.delete("/:id", auth, async (req, res) => {
  try {
    const payment = await Payment.findOneAndDelete({ _id: req.params.id, shopId: req.user._id });
    if (!payment) return res.status(404).json({ error: "Paiement introuvable" });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/payments/pending-count — paiements en attente
router.get("/pending-count", auth, async (req, res) => {
  try {
    const count = await Payment.countDocuments({ shopId: req.user._id, status: "pending" });
    res.json({ count });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/payments
router.get("/", auth, async (req, res) => {
  try {
    const payments = await Payment.find({ shopId: req.user._id })
      .populate("order", "clientPhone totalAmount")
      .sort({ createdAt: -1 }).limit(100);
    res.json(payments);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
