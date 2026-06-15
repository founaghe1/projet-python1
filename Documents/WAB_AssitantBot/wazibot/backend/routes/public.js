const express       = require("express");
const router        = express.Router();
const User          = require("../models/User");
const Order         = require("../models/Order");
const Client        = require("../models/Client");
const AbandonedCart = require("../models/AbandonedCart");
const { sendWhatsAppAuto } = require("../services/botService");
const socket        = require("../services/socketService");

// ─── Normalise un numéro saisi librement → format whatsapp:+221XXXXXXXX ────────
function normalizePhone(raw) {
  let p = (raw || "").trim().replace(/\s/g, "").replace(/^00/, "+");
  if (p.startsWith("whatsapp:")) p = p.slice(9);   // strip préfixe existant
  const digits = p.replace(/^\+/, "");              // chiffres bruts
  if (digits.startsWith("221")) return `whatsapp:+${digits}`;        // déjà indicatif
  if (digits.startsWith("0"))   return `whatsapp:+221${digits.slice(1)}`; // 0XXXXXXXXX
  return `whatsapp:+221${digits}`;                                    // 7XXXXXXXX local
}

// POST /api/public/orders — création commande depuis le catalogue public (sans auth)
router.post("/orders", async (req, res) => {
  try {
    const { shopCode, items, clientPhone, clientName, deliveryAddress, paymentMethod } = req.body;

    if (!shopCode || !items?.length || !clientPhone) {
      return res.status(400).json({ error: "shopCode, items et clientPhone sont requis." });
    }

    const shop = await User.findOne({
      shopCode: shopCode.toUpperCase(),
      isActive: true,
      role: { $ne: "superadmin" },
    }).lean();
    if (!shop) return res.status(404).json({ error: "Boutique introuvable." });

    const waPhone = normalizePhone(clientPhone);

    // Upsert client
    // Cherche le client par format exact OU formats alternatifs (évite les doublons)
    const altPhones = [waPhone];
    if (waPhone.startsWith("whatsapp:+")) {
      altPhones.push(waPhone.replace("whatsapp:+", "whatsapp:"));   // whatsapp:221...
      altPhones.push(waPhone.slice(9));                              // +221...
      altPhones.push(waPhone.replace("whatsapp:+221", "whatsapp:221")); // sans +
    }
    let client = await Client.findOne({ phone: { $in: altPhones } });
    if (!client) {
      client = await Client.create({ phone: waPhone, name: clientName || null });
    } else {
      // Corriger le format du numéro si nécessaire
      if (client.phone !== waPhone) { client.phone = waPhone; }
      if (clientName && !client.name) client.name = clientName;
      client.lastActivity = new Date();
      await client.save();
    }

    // Construire les items
    const orderItems = items.map((i) => ({
      product:   i.name,
      quantity:  Number(i.quantity) || 1,
      unitPrice: Number(i.price)    || 0,
    }));

    // Créer la commande
    const order = await Order.create({
      shopId:          shop._id,
      client:          client._id,
      clientPhone:     waPhone,
      items:           orderItems,
      deliveryAddress: deliveryAddress || null,
      paymentMethod:   paymentMethod   || "unknown",
      status:          "new",
    });

    // Mettre à jour les stats client
    await Client.findByIdAndUpdate(client._id, {
      $inc: { totalOrders: 1 },
      $set: { lastActivity: new Date() },
    });

    const ref5  = order._id.toString().slice(-5).toUpperCase();
    const total = order.totalAmount;
    const itemLines = orderItems
      .map((i) => `• ${i.product} × ${i.quantity} — ${(i.quantity * i.unitPrice).toLocaleString("fr-FR")} CFA`)
      .join("\n");

    // ── Instructions de paiement pour le template ────────────────────────────
    let paymentLine = "";
    if (paymentMethod === "wave") {
      paymentLine = shop.wavePhone
        ? `Envoyez ${total.toLocaleString("fr-FR")} CFA au Wave ${shop.wavePhone}. Mentionnez la réf #${ref5}.`
        : `Paiement Wave — notre numéro vous sera communiqué très rapidement.`;
    } else if (paymentMethod === "orange_money") {
      paymentLine = shop.orangeMoneyPhone
        ? `Envoyez ${total.toLocaleString("fr-FR")} CFA au Orange Money ${shop.orangeMoneyPhone}. Mentionnez la réf #${ref5}.`
        : `Paiement Orange Money — notre numéro vous sera communiqué très rapidement.`;
    } else {
      paymentLine = `Paiement en espèces à la livraison : ${total.toLocaleString("fr-FR")} CFA.`;
    }

    const richPaymentLine = paymentMethod === "wave" && shop.wavePhone
      ? `💚 *Paiement Wave*\nEnvoyez *${total.toLocaleString("fr-FR")} CFA* au : *${shop.wavePhone}*\nMentionnez la réf *#${ref5}*`
      : paymentMethod === "orange_money" && shop.orangeMoneyPhone
        ? `🟠 *Paiement Orange Money*\nEnvoyez *${total.toLocaleString("fr-FR")} CFA* au : *${shop.orangeMoneyPhone}*\nMentionnez la réf *#${ref5}*`
        : paymentMethod === "wave" || paymentMethod === "orange_money"
          ? `Notre numéro de paiement vous sera communiqué très rapidement.`
          : `💵 *Paiement à la livraison*\nPréparez *${total.toLocaleString("fr-FR")} CFA* en espèces.`;

    const richMsg =
      `✅ *Commande confirmée — ${shop.shopName}*\n\n` +
      `📦 Réf : *#${ref5}*\n\n` +
      `${itemLines}\n\n` +
      `💰 Total : *${total.toLocaleString("fr-FR")} CFA*\n\n` +
      `${richPaymentLine}\n\n` +
      `Merci pour votre confiance 🙏`;

    sendWhatsAppAuto(waPhone, richMsg, "wazibot_order_confirmation", [
      shop.shopName, ref5, total.toLocaleString("fr-FR"), paymentLine,
    ], shop._id).catch(err => {
      console.error(`⚠️ Confirmation WhatsApp non envoyée (#${ref5} → ${waPhone}):`, err.message);
    });
    socket.emit("order:new", { shopId: String(shop._id) });

    // Marquer le panier abandonné comme complété (stoppe les rappels)
    AbandonedCart.updateMany(
      { shopCode: shopCode.toUpperCase(), clientPhone: waPhone, status: "active" },
      { $set: { status: "completed" } }
    ).catch(() => {});

    res.json({ ok: true, ref: ref5, orderId: order._id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/public/cart/save — sauvegarde panier en cours (pour rappels abandon)
router.post("/cart/save", async (req, res) => {
  try {
    const { shopCode, clientPhone, clientName, items } = req.body;
    if (!shopCode || !clientPhone || !items?.length) {
      return res.status(400).json({ error: "shopCode, clientPhone et items requis" });
    }

    const shop = await User.findOne({
      shopCode: shopCode.toUpperCase(),
      isActive: true,
      plan: "pro",                // fonctionnalité Pro uniquement
      role: { $ne: "superadmin" },
    }).select("_id shopCode").lean();
    if (!shop) return res.status(200).json({ ok: false, reason: "not_pro" });

    const waPhone     = normalizePhone(clientPhone);
    const totalAmount = items.reduce((s, i) => s + (i.price * i.quantity), 0);

    await AbandonedCart.findOneAndUpdate(
      { shopCode: shopCode.toUpperCase(), clientPhone: waPhone, status: "active" },
      {
        $set: {
          shopId:      shop._id,
          shopCode:    shopCode.toUpperCase(),
          clientPhone: waPhone,
          clientName:  clientName || null,
          items:       items.map(i => ({ name: i.name, price: i.price, quantity: i.quantity })),
          totalAmount,
          lastSeenAt:  new Date(),
        },
      },
      { upsert: true, new: true }
    );

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
