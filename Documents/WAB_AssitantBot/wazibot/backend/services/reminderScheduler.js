const Order         = require("../models/Order");
const User          = require("../models/User");
const AbandonedCart = require("../models/AbandonedCart");
const { sendWhatsAppAuto, setConvShop, setPendingOrderReminder } = require("./botService");

const INTERVAL_MS    = 10 * 60 * 1000; // toutes les 10 minutes
const MAX_ORDER_AGE  = 4 * 60 * 60 * 1000; // on ne relance pas les commandes de plus de 4h

function buildMsg1h(shopName, amount, ref) {
  return (
    `⏰ *Rappel de commande — ${shopName}*\n\n` +
    `Votre commande *#${ref}* d'un montant de *${amount.toLocaleString("fr-FR")} CFA* est toujours en attente de paiement.\n\n` +
    `Pour finaliser, répondez *"lien de paiement"* et nous vous enverrons votre lien sécurisé 🙏\n\n` +
    `_${shopName}_`
  );
}

function buildMsg2h(shopName, amount, ref) {
  return (
    `⚠️ *Dernier rappel — ${shopName}*\n\n` +
    `Votre commande *#${ref}* de *${amount.toLocaleString("fr-FR")} CFA* n'est toujours pas réglée.\n\n` +
    `• Répondez *"lien de paiement"* pour finaliser\n` +
    `• Répondez *"annuler"* si vous ne souhaitez plus commander\n\n` +
    `_${shopName}_`
  );
}

async function runReminders() {
  const now = new Date();
  const oneHourAgo  = new Date(now - 1 * 60 * 60 * 1000);
  const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000);
  const maxAge      = new Date(now - MAX_ORDER_AGE);

  try {
    // Seuls les vendeurs Pro bénéficient des relances auto
    const proShops = await User.find({ plan: "pro", isActive: true }).select("_id shopName").lean();
    if (!proShops.length) return;

    const shopIds = proShops.map(s => s._id);
    const shopMap = {};
    proShops.forEach(s => { shopMap[s._id.toString()] = s.shopName; });

    const baseFilter = {
      shopId:  { $in: shopIds },
      isPaid:  { $ne: true },
      status:  { $in: ["new", "processing"] },
      createdAt: { $gte: maxAge },
    };

    // ── Relance 1h ──
    const orders1h = await Order.find({
      ...baseFilter,
      createdAt:        { $lte: oneHourAgo, $gte: maxAge },
      reminder1hSentAt: null,
    }).lean();

    for (const order of orders1h) {
      const shopName = shopMap[order.shopId?.toString()] || "WaziBot";
      const ref = order._id.toString().slice(-5).toUpperCase();
      try {
        setConvShop(order.clientPhone, order.shopId);
        await sendWhatsAppAuto(order.clientPhone,
          buildMsg1h(shopName, order.totalAmount || 0, ref),
          "wazibot_order_reminder_1h",
          [shopName, ref, (order.totalAmount || 0).toLocaleString("fr-FR")],
          order.shopId
        );
        setPendingOrderReminder(order.clientPhone, order._id);
        await Order.findByIdAndUpdate(order._id, { reminder1hSentAt: now });
        console.log(`⏰ Rappel 1h → ${order.clientPhone} (#${ref})`);
      } catch (err) {
        console.error(`❌ Rappel 1h échoué → ${order.clientPhone}:`, err.message);
      }
    }

    // ── Relance 2h ──
    const orders2h = await Order.find({
      ...baseFilter,
      createdAt:        { $lte: twoHoursAgo, $gte: maxAge },
      reminder2hSentAt: null,
    }).lean();

    for (const order of orders2h) {
      const shopName = shopMap[order.shopId?.toString()] || "WaziBot";
      const ref = order._id.toString().slice(-5).toUpperCase();
      try {
        setConvShop(order.clientPhone, order.shopId);
        await sendWhatsAppAuto(order.clientPhone,
          buildMsg2h(shopName, order.totalAmount || 0, ref),
          "wazibot_order_reminder_2h",
          [shopName, ref, (order.totalAmount || 0).toLocaleString("fr-FR")],
          order.shopId
        );
        setPendingOrderReminder(order.clientPhone, order._id);
        await Order.findByIdAndUpdate(order._id, { reminder2hSentAt: now });
        console.log(`⏰ Rappel 2h → ${order.clientPhone} (#${ref})`);
      } catch (err) {
        console.error(`❌ Rappel 2h échoué → ${order.clientPhone}:`, err.message);
      }
    }

  } catch (err) {
    console.error("❌ Reminder scheduler error:", err.message);
  }
}

// ─── Rappels panier abandonné (Pro) ──────────────────────────────────────────
const H5   =  5 * 60 * 60 * 1000; // 5h
const H2_5 =  2.5 * 60 * 60 * 1000; // 2h30
const H1   =  1 * 60 * 60 * 1000; // 1h
const H26  = 26 * 60 * 60 * 1000; // 26h — expiration panier

function buildCartMsg(num, shopName, items, total, catalogUrl) {
  const lines = items.map(i => `• ${i.name} × ${i.quantity} — ${(i.price * i.quantity).toLocaleString("fr-FR")} CFA`).join("\n");
  const totalStr = total.toLocaleString("fr-FR");
  if (num === 1) return (
    `🛒 *Votre panier vous attend — ${shopName}*\n\n` +
    `Vous n'avez pas finalisé votre commande :\n${lines}\n\n` +
    `💰 Total : *${totalStr} CFA*\n\n` +
    `Finalisez votre commande ici 👇\n${catalogUrl}`
  );
  if (num === 2) return (
    `⏰ *Rappel — votre panier expire bientôt*\n\n` +
    `Vos articles chez *${shopName}* vous attendent encore :\n${lines}\n\n` +
    `💰 Total : *${totalStr} CFA*\n\n` +
    `Commandez avant qu'ils ne soient plus disponibles 👇\n${catalogUrl}`
  );
  return (
    `⚡ *Dernier rappel — ${shopName}*\n\n` +
    `C'est votre dernière chance pour ce panier :\n${lines}\n\n` +
    `💰 Total : *${totalStr} CFA*\n\n` +
    `→ ${catalogUrl}`
  );
}

async function runCartReminders() {
  const now = new Date();
  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";

  try {
    // Récupérer les boutiques Pro actives et leur shopCode
    const proShops = await User.find({ plan: "pro", isActive: true }).select("_id shopCode shopName").lean();
    if (!proShops.length) return;

    const shopIds  = proShops.map(s => s._id);
    const shopMap  = {};
    proShops.forEach(s => { shopMap[s._id.toString()] = s; });

    // Expirer les paniers trop anciens (> 26h sans commande)
    await AbandonedCart.updateMany(
      { shopId: { $in: shopIds }, status: "active", lastSeenAt: { $lt: new Date(now - H26) } },
      { $set: { status: "expired" } }
    );

    const base = { shopId: { $in: shopIds }, status: "active" };

    // ── Rappel 1 : 5h après lastSeenAt ───────────────────────────────────────
    const carts1 = await AbandonedCart.find({
      ...base,
      lastSeenAt:      { $lte: new Date(now - H5) },
      reminder1SentAt: null,
    }).lean();

    for (const c of carts1) {
      const shop = shopMap[c.shopId?.toString()];
      if (!shop) continue;
      const url      = `${frontendUrl}/catalogue/${shop.shopCode}`;
      const itemsStr = c.items.map(i => `${i.name} x${i.quantity} - ${(i.price * i.quantity).toLocaleString("fr-FR")} CFA`).join("\n");
      try {
        setConvShop(c.clientPhone, c.shopId);
        await sendWhatsAppAuto(c.clientPhone,
          buildCartMsg(1, shop.shopName, c.items, c.totalAmount, url),
          "wazibot_cart_reminder_1",
          [shop.shopName, itemsStr, c.totalAmount.toLocaleString("fr-FR"), url],
          c.shopId
        );
        await AbandonedCart.findByIdAndUpdate(c._id, { reminder1SentAt: now });
        console.log(`🛒 Cart rappel 1 → ${c.clientPhone} (${shop.shopName})`);
      } catch (err) {
        console.error(`❌ Cart rappel 1 échoué → ${c.clientPhone}:`, err.message);
      }
    }

    // ── Rappel 2 : 2h30 après rappel 1 ──────────────────────────────────────
    const carts2 = await AbandonedCart.find({
      ...base,
      reminder1SentAt: { $lte: new Date(now - H2_5) },
      reminder2SentAt: null,
    }).lean();

    for (const c of carts2) {
      const shop = shopMap[c.shopId?.toString()];
      if (!shop) continue;
      const url      = `${frontendUrl}/catalogue/${shop.shopCode}`;
      const itemsStr = c.items.map(i => `${i.name} x${i.quantity} - ${(i.price * i.quantity).toLocaleString("fr-FR")} CFA`).join("\n");
      try {
        setConvShop(c.clientPhone, c.shopId);
        await sendWhatsAppAuto(c.clientPhone,
          buildCartMsg(2, shop.shopName, c.items, c.totalAmount, url),
          "wazibot_cart_reminder_2",
          [shop.shopName, itemsStr, c.totalAmount.toLocaleString("fr-FR"), url],
          c.shopId
        );
        await AbandonedCart.findByIdAndUpdate(c._id, { reminder2SentAt: now });
        console.log(`🛒 Cart rappel 2 → ${c.clientPhone} (${shop.shopName})`);
      } catch (err) {
        console.error(`❌ Cart rappel 2 échoué → ${c.clientPhone}:`, err.message);
      }
    }

    // ── Rappel 3 : 1h après rappel 2 ─────────────────────────────────────────
    const carts3 = await AbandonedCart.find({
      ...base,
      reminder2SentAt: { $lte: new Date(now - H1) },
      reminder3SentAt: null,
    }).lean();

    for (const c of carts3) {
      const shop = shopMap[c.shopId?.toString()];
      if (!shop) continue;
      const url      = `${frontendUrl}/catalogue/${shop.shopCode}`;
      const itemsStr = c.items.map(i => `${i.name} x${i.quantity} - ${(i.price * i.quantity).toLocaleString("fr-FR")} CFA`).join("\n");
      try {
        setConvShop(c.clientPhone, c.shopId);
        await sendWhatsAppAuto(c.clientPhone,
          buildCartMsg(3, shop.shopName, c.items, c.totalAmount, url),
          "wazibot_cart_reminder_3",
          [shop.shopName, itemsStr, c.totalAmount.toLocaleString("fr-FR"), url],
          c.shopId
        );
        await AbandonedCart.findByIdAndUpdate(c._id, { reminder3SentAt: now });
        console.log(`🛒 Cart rappel 3 → ${c.clientPhone} (${shop.shopName})`);
      } catch (err) {
        console.error(`❌ Cart rappel 3 échoué → ${c.clientPhone}:`, err.message);
      }
    }

  } catch (err) {
    console.error("❌ Cart reminder scheduler error:", err.message);
  }
}

function startReminderScheduler() {
  console.log("⏰ Planificateur de relances activé (Pro — toutes les 10 min)");
  // Premier passage après 1 minute (laisser MongoDB se connecter)
  setTimeout(() => { runReminders(); runCartReminders(); }, 60 * 1000);
  setInterval(() => { runReminders(); runCartReminders(); }, INTERVAL_MS);
}

module.exports = { startReminderScheduler };
