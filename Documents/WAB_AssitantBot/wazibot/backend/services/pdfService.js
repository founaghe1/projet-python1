const PDFDocument = require("pdfkit");
const Order   = require("../models/Order");
const Client  = require("../models/Client");
const Message = require("../models/Message");

// ─── Couleurs ──────────────────────────────────────────────────────────────────
const GREEN = "#25D366";
const DARK  = "#0a4d30";
const GRAY  = "#888888";
const BLACK = "#111111";

// ─── Helpers ───────────────────────────────────────────────────────────────────
// Formater sans espaces insécables (toLocaleString("fr-FR") génère   → affiché "/" par PDFKit)
function fmtNum(n) {
  return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}
function fmtF(n) { return fmtNum(n) + " CFA"; }
function fmtDate(d) {
  return new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
}
function fmtShort(d) {
  return new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
}

// ─── Génération ────────────────────────────────────────────────────────────────
async function generateWeeklyReport(user, dateFrom, dateTo) {
  const from = new Date(dateFrom);
  const to   = new Date(dateTo);
  to.setHours(23, 59, 59, 999);

  const [orders, clients, messages] = await Promise.all([
    Order.find({ shopId: user._id, createdAt: { $gte: from, $lte: to } }).sort({ createdAt: -1 }),
    Client.find({ shopId: user._id, createdAt: { $gte: from, $lte: to } }),
    Message.countDocuments({ shopId: user._id, direction: "inbound", createdAt: { $gte: from, $lte: to } }),
  ]);

  const paidOrders     = orders.filter((o) => o.isPaid);
  const totalRevenue   = paidOrders.reduce((s, o) => s + (o.totalAmount || 0), 0);
  const deliveredCount = orders.filter((o) => o.status === "delivered").length;
  const activeCount    = orders.filter((o) => ["new", "processing"].includes(o.status)).length;
  const cancelledCount = orders.filter((o) => o.status === "cancelled").length;

  const byMethod = { wave: 0, orange_money: 0, cash: 0, unknown: 0 };
  paidOrders.forEach((o) => { byMethod[o.paymentMethod || "unknown"] += o.totalAmount || 0; });

  const PAGE_W  = 595.28; // A4
  const PAGE_H  = 841.89;
  const MARGIN  = 45;
  const CONTENT = PAGE_W - MARGIN * 2;

  const doc = new PDFDocument({ margin: MARGIN, size: "A4", autoFirstPage: true });
  const buffers = [];
  doc.on("data", (d) => buffers.push(d));

  return new Promise((resolve, reject) => {
    doc.on("end",   () => resolve(Buffer.concat(buffers)));
    doc.on("error", reject);

    // ── Bande header verte ─────────────────────────────────────────────────────
    const HEADER_H = 82;
    doc.rect(0, 0, PAGE_W, HEADER_H).fill(DARK);

    doc.fontSize(24).fillColor("#ffffff").font("Helvetica-Bold")
       .text("WaziBot", MARGIN, 20, { continued: false });

    doc.fontSize(10).fillColor("rgba(255,255,255,0.7)").font("Helvetica")
       .text("Rapport hebdomadaire — " + user.shopName, MARGIN, 52);

    // Période (droite) — "→" remplacé par "au" pour compatibilité PDFKit/Helvetica
    const periodeText = "Periode : " + fmtDate(from) + " au " + fmtDate(to);
    doc.fontSize(10).fillColor(GREEN).font("Helvetica-Bold")
       .text(periodeText, MARGIN, 52, { width: CONTENT, align: "right" });

    // ── Sous-ligne ─────────────────────────────────────────────────────────────
    doc.fontSize(8).fillColor(GRAY).font("Helvetica")
       .text("Genere le " + fmtDate(new Date()) + "  |  " + user.email, MARGIN, HEADER_H + 10);

    // ── 4 cartes KPI ──────────────────────────────────────────────────────────
    const CARD_Y = HEADER_H + 30;
    const CARD_W = (CONTENT - 30) / 4; // 3 gaps de 10px
    const CARD_H = 68;
    const GAP    = 10;

    const cards = [
      { label: "Chiffre d'affaires", num: fmtNum(totalRevenue), unit: "CFA", color: DARK },
      { label: "Commandes totales",  num: String(orders.length), unit: "",    color: DARK },
      { label: "Nouveaux clients",   num: String(clients.length), unit: "",   color: "#185FA5" },
      { label: "Messages recus",     num: String(messages),      unit: "",    color: "#854F0B" },
    ];

    cards.forEach((c, i) => {
      const x = MARGIN + i * (CARD_W + GAP);
      // Fond carte
      doc.roundedRect(x, CARD_Y, CARD_W, CARD_H, 7).fill("#f5f5f0");
      // Valeur principale — fontSize réduit pour éviter le débordement sur la carte
      doc.fontSize(14).fillColor(c.color).font("Helvetica-Bold")
         .text(c.num, x + 10, CARD_Y + 10, { width: CARD_W - 20, lineBreak: true });
      // Unité "CFA" juste après le nombre
      if (c.unit) {
        doc.fontSize(8).fillColor(c.color).font("Helvetica")
           .text(c.unit, x + 10, CARD_Y + 30, { width: CARD_W - 20 });
      }
      // Label descriptif
      const labelY = c.unit ? CARD_Y + 44 : CARD_Y + 36;
      doc.fontSize(8).fillColor(GRAY).font("Helvetica")
         .text(c.label, x + 10, labelY, { width: CARD_W - 20 });
    });

    // ── Section : Détail des commandes ────────────────────────────────────────
    let curY = CARD_Y + CARD_H + 24;

    doc.fontSize(12).fillColor(DARK).font("Helvetica-Bold")
       .text("Detail des commandes", MARGIN, curY);
    curY += 20;

    const statRows = [
      ["Livrees",              deliveredCount,                     GREEN],
      ["En cours / Nouvelles", activeCount,                        "#854F0B"],
      ["Annulees",             cancelledCount,                     "#e24b4a"],
      ["Wave",                 byMethod.wave        > 0 ? fmtF(byMethod.wave)        : "—", GREEN],
      ["Orange Money",         byMethod.orange_money > 0 ? fmtF(byMethod.orange_money) : "—", "#FF6600"],
      ["Especes (cash)",       byMethod.cash        > 0 ? fmtF(byMethod.cash)        : "—", "#854F0B"],
    ];

    statRows.forEach(([label, val, color]) => {
      doc.fontSize(10).fillColor(GRAY).font("Helvetica")
         .text(label, MARGIN, curY, { continued: true, width: 260 });
      doc.fillColor(color).font("Helvetica-Bold")
         .text(String(val), { align: "right" });
      curY += 16;
      doc.moveTo(MARGIN, curY - 3).lineTo(MARGIN + CONTENT, curY - 3)
         .strokeColor("#eeeeee").lineWidth(0.5).stroke();
    });

    curY += 16;

    // ── Section : Dernières commandes ─────────────────────────────────────────
    doc.fontSize(12).fillColor(DARK).font("Helvetica-Bold")
       .text("Dernieres commandes", MARGIN, curY);
    curY += 18;

    // En-têtes tableau
    const COLS  = [MARGIN, MARGIN + 130, MARGIN + 300, MARGIN + 400, MARGIN + 478];
    const HEADS = ["Client", "Produit(s)", "Montant", "Statut", "Date"];

    doc.rect(MARGIN, curY, CONTENT, 18).fill("#eef2ef");
    HEADS.forEach((h, i) => {
      doc.fontSize(8).fillColor(DARK).font("Helvetica-Bold")
         .text(h, COLS[i], curY + 5, { width: (COLS[i + 1] || MARGIN + CONTENT) - COLS[i] - 4 });
    });
    curY += 20;

    const statusLabel = { new: "Nouveau", processing: "En cours", delivered: "Livre", cancelled: "Annule" };
    const statusColor = { new: "#3B6D11", processing: "#854F0B", delivered: GREEN, cancelled: "#e24b4a" };
    const ROW_H = 17;

    orders.slice(0, 50).forEach((o, idx) => {
      if (idx % 2 === 0) {
        doc.rect(MARGIN, curY - 2, CONTENT, ROW_H).fill("#fafafa");
      }
      const items = (o.items || []).map((it) => `${it.product} x${it.quantity}`).join(", ");
      const sl    = statusLabel[o.status] || o.status;
      const sc    = statusColor[o.status] || GRAY;

      doc.fontSize(8).fillColor(BLACK).font("Helvetica")
         .text(o.clientPhone || "-", COLS[0], curY, { width: 126, ellipsis: true });
      doc.text(items || "-", COLS[1], curY, { width: 165, ellipsis: true });
      doc.text(fmtF(o.totalAmount), COLS[2], curY, { width: 95 });
      doc.fillColor(sc).text(sl, COLS[3], curY, { width: 74 });
      doc.fillColor(GRAY).text(fmtShort(o.createdAt), COLS[4], curY, { width: 48 });

      curY += ROW_H;
    });

    // ── Footer collé au bas de la page 1 ──────────────────────────────────────
    const FOOTER_H = 36;
    const footerY  = PAGE_H - FOOTER_H;

    doc.rect(0, footerY, PAGE_W, FOOTER_H).fill(DARK);
    doc.fontSize(8).fillColor("rgba(255,255,255,0.55)").font("Helvetica")
       .text(
         "WaziBot  |  Rapport genere automatiquement  |  " + user.shopName,
         MARGIN, footerY + 13,
         { align: "center", width: CONTENT }
       );

    doc.end();
  });
}

module.exports = { generateWeeklyReport };
