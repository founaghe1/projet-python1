const Order          = require("../models/Order");
const User           = require("../models/User");
const { sendMetaMessage } = require("./metaService");

const MONTHS_FR = [
  "Janvier","Février","Mars","Avril","Mai","Juin",
  "Juillet","Août","Septembre","Octobre","Novembre","Décembre",
];

// ─── Calcul des stats d'une boutique pour un mois donné ──────────────────────
async function buildMonthStats(shopId, year, month) {
  const start = new Date(year, month, 1);
  const end   = new Date(year, month + 1, 1);

  const [orders, revenueAgg, topProducts] = await Promise.all([
    Order.find({ shopId, createdAt: { $gte: start, $lt: end } }).lean(),

    Order.aggregate([
      { $match: { shopId, isPaid: true, createdAt: { $gte: start, $lt: end } } },
      { $group: { _id: null, total: { $sum: "$totalAmount" } } },
    ]),

    Order.aggregate([
      { $match: { shopId, createdAt: { $gte: start, $lt: end } } },
      { $unwind: "$items" },
      { $group: { _id: "$items.product", count: { $sum: "$items.quantity" } } },
      { $sort: { count: -1 } },
      { $limit: 3 },
    ]),
  ]);

  const total     = orders.length;
  const delivered = orders.filter(o => o.status === "delivered").length;
  const cancelled = orders.filter(o => o.status === "cancelled").length;
  const paidCount = orders.filter(o => o.isPaid).length;
  const revenue   = revenueAgg[0]?.total || 0;
  const avgBasket = paidCount > 0 ? Math.round(revenue / paidCount) : 0;

  // Clients uniques (via clientPhone distincts sur les commandes du mois)
  const uniqueClients = new Set(orders.map(o => o.clientPhone)).size;

  return { total, delivered, cancelled, paidCount, revenue, avgBasket, uniqueClients, topProducts };
}

// ─── Formatage du message WhatsApp ───────────────────────────────────────────
function formatReport(vendor, stats, year, month) {
  const monthName = MONTHS_FR[month];
  const prenom    = (vendor.ownerName || vendor.shopName).split(" ")[0];

  const revenueStr  = stats.revenue.toLocaleString("fr-FR");
  const avgStr      = stats.avgBasket.toLocaleString("fr-FR");

  const topLines = stats.topProducts.length
    ? "\n\n📦 *Produits les + commandés*\n" +
      stats.topProducts
        .map((p, i) => `   ${i + 1}. ${p._id || "Produit"} — ${p.count} fois`)
        .join("\n")
    : "";

  const avgLine = stats.avgBasket > 0
    ? `\n   Panier moyen : *${avgStr} CFA*`
    : "";

  return (
    `📊 *Rapport WaziBot — ${monthName} ${year}*\n\n` +
    `Bonjour ${prenom} ! Voici le bilan de *${vendor.shopName}*.\n\n` +
    `🛒 *Commandes*\n` +
    `   Total : *${stats.total}* commande${stats.total > 1 ? "s" : ""}\n` +
    `   Livrées : *${stats.delivered}* ✅  |  Annulées : *${stats.cancelled}* ❌\n\n` +
    `💰 *Chiffre d'affaires*\n` +
    `   Encaissé : *${revenueStr} CFA*` +
    avgLine +
    `\n\n👥 Clients actifs ce mois : *${stats.uniqueClients}*` +
    topLines +
    `\n\nBonne continuation ! 🚀\n_— WaziBot_`
  );
}

// ─── Envoi du rapport pour un vendeur ────────────────────────────────────────
async function sendReportToVendor(vendor, year, month) {
  if (!vendor.phone) throw new Error("Aucun numéro de téléphone configuré");

  const stats   = await buildMonthStats(vendor._id, year, month);
  if (stats.total === 0) return { skipped: true, reason: "Aucune commande ce mois" };

  const message = formatReport(vendor, stats, year, month);
  await sendMetaMessage(vendor.phone, message);
  return { skipped: false, stats };
}

// ─── Envoi groupé — tous les vendeurs Starter+Pro ────────────────────────────
async function sendAllMonthlyReports(year, month) {
  const vendors = await User.find({
    plan:  { $in: ["starter", "pro"] },
    phone: { $nin: [null, ""] },
  }).lean();

  let sent = 0, skipped = 0, errors = 0;

  for (const vendor of vendors) {
    try {
      const result = await sendReportToVendor(vendor, year, month);
      result.skipped ? skipped++ : sent++;
    } catch (err) {
      console.error(`[REPORT] ${vendor.shopName}:`, err.message);
      errors++;
    }
    // Petite pause pour ne pas saturer l'API Meta
    await new Promise(r => setTimeout(r, 400));
  }

  console.log(`[REPORT] ${MONTHS_FR[month]} ${year} — envoyés: ${sent}, ignorés: ${skipped}, erreurs: ${errors}`);
  return { sent, skipped, errors, total: vendors.length };
}

// ─── Calcule l'année/mois du mois précédent ───────────────────────────────────
function previousMonth() {
  const now = new Date();
  const month = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
  const year  = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  return { year, month };
}

module.exports = { sendAllMonthlyReports, sendReportToVendor, buildMonthStats, previousMonth };
