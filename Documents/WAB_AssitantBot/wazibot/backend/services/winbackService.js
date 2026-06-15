const Order  = require("../models/Order");
const User   = require("../models/User");
const Client = require("../models/Client");
const { sendWhatsAppTemplate } = require("./botService");

const INACTIVE_DAYS   = 21;  // seuil inactivité
const MAX_INACTIVE_DAYS = 60; // on ne relance pas les clients perdus depuis trop longtemps
const WINBACK_COOLDOWN  = 14; // jours minimum entre deux win-back pour le même client

async function sendWinbackForShop(shop) {
  const now = new Date();
  const cutoffRecent  = new Date(now - INACTIVE_DAYS     * 86400000);
  const cutoffOld     = new Date(now - MAX_INACTIVE_DAYS * 86400000);
  const cooldownLimit = new Date(now - WINBACK_COOLDOWN  * 86400000);

  // Clients inactifs de cette boutique : dernier achat entre 21 et 60 jours
  const inactiveClients = await Order.aggregate([
    { $match: { shopId: shop._id, status: { $ne: "cancelled" } } },
    { $group: { _id: "$clientPhone", lastOrderAt: { $max: "$createdAt" }, orderCount: { $sum: 1 } } },
    { $match: { lastOrderAt: { $lt: cutoffRecent, $gte: cutoffOld }, orderCount: { $gte: 1 } } },
  ]);

  let sent = 0, skipped = 0;

  for (const c of inactiveClients) {
    const clientDoc = await Client.findOne({ phone: c._id }).lean();

    // Ne pas renvoyer si un win-back a déjà été envoyé récemment
    if (clientDoc?.lastWinbackSentAt && new Date(clientDoc.lastWinbackSentAt) > cooldownLimit) {
      skipped++;
      continue;
    }

    const firstName  = clientDoc?.name?.split(" ")[0] || "cher client";
    const daysSince  = Math.floor((now - new Date(c.lastOrderAt)) / 86400000);
    const frontendUrl = process.env.FRONTEND_URL || "https://wazibot.com";
    const catalogUrl  = `${frontendUrl}/catalogue/${shop.shopCode}`;

    try {
      await sendWhatsAppTemplate(c._id, "wazibot_winback", [
        firstName,
        String(daysSince),
        shop.shopName,
        catalogUrl,
      ], shop._id);
      await Client.findOneAndUpdate(
        { phone: c._id },
        { $set: { lastWinbackSentAt: now } },
        { upsert: false }
      );
      sent++;
    } catch (err) {
      console.error(`[WINBACK] Erreur envoi ${c._id}:`, err.message);
    }

    // Pause anti-spam entre chaque envoi
    await new Promise(r => setTimeout(r, 500));
  }

  return { sent, skipped };
}

async function sendWinbackForAllShops() {
  const shops = await User.find({
    plan: "pro",
    isActive: true,
  }).lean();

  let totalSent = 0, totalSkipped = 0, errors = 0;

  for (const shop of shops) {
    try {
      const { sent, skipped } = await sendWinbackForShop(shop);
      totalSent    += sent;
      totalSkipped += skipped;
      console.log(`[WINBACK] ${shop.shopName} → ${sent} envoyés, ${skipped} ignorés`);
    } catch (err) {
      errors++;
      console.error(`[WINBACK] Erreur boutique ${shop.shopName}:`, err.message);
    }
    await new Promise(r => setTimeout(r, 300));
  }

  console.log(`[WINBACK] Total : ${totalSent} envoyés · ${totalSkipped} ignorés · ${errors} erreurs`);
  return { totalSent, totalSkipped, errors, shopCount: shops.length };
}

module.exports = { sendWinbackForAllShops, sendWinbackForShop };
