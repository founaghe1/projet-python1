const express = require("express");
const router  = require("express").Router();
const auth    = require("../middleware/auth");
const axios   = require("axios");
const Order   = require("../models/Order");
const Payment = require("../models/Payment");
const Client  = require("../models/Client");
const Product = require("../models/Product");
const { sendWhatsApp, setPendingReview } = require("../services/botService");
const socket  = require("../services/socketService");

router.use(auth);

// GET /api/orders
router.get("/", async (req, res) => {
  try {
    const { status, limit = 50, page = 1 } = req.query;
    const filter = { shopId: req.user._id };
    if (status) filter.status = status;
    const [orders, total] = await Promise.all([
      Order.find(filter).populate("client","name phone").sort({ createdAt:-1 })
        .limit(Number(limit)).skip((Number(page)-1)*Number(limit)),
      Order.countDocuments(filter),
    ]);
    res.json({ orders, total });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/orders/stats
router.get("/stats", async (req, res) => {
  try {
    const shopFilter = { shopId: req.user._id };
    const today = new Date(); today.setHours(0,0,0,0);
    const [totalOrders, todayOrders, revenue, byStatus] = await Promise.all([
      Order.countDocuments(shopFilter),
      Order.countDocuments({ ...shopFilter, createdAt:{ $gte:today } }),
      Order.aggregate([{ $match:{ ...shopFilter, status:{ $ne:"cancelled" } } }, { $group:{ _id:null, total:{ $sum:"$totalAmount" } } }]),
      Order.aggregate([{ $match: shopFilter }, { $group:{ _id:"$status", count:{ $sum:1 } } }]),
    ]);
    res.json({
      totalOrders, todayOrders,
      totalRevenue: revenue[0]?.total || 0,
      byStatus: byStatus.reduce((a,s)=>({...a,[s._id]:s.count}),{}),
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/orders
router.post("/", async (req, res) => {
  try {
    const { clientPhone, items, deliveryAddress, notes, paymentMethod } = req.body;
    let cl = await Client.findOne({ phone: clientPhone });
    if (!cl) cl = await Client.create({ phone: clientPhone });
    const order = await Order.create({ shopId: req.user._id, client:cl._id, clientPhone, items, deliveryAddress, notes, paymentMethod });
    await Client.findByIdAndUpdate(cl._id, { $inc:{ totalOrders:1 } });
    socket.emit("order:new", order);
    res.status(201).json(order);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/orders/export/csv — export CSV (Starter + Pro uniquement)
router.get("/export/csv", async (req, res) => {
  try {
    const { plan } = req.user;
    if (plan !== "starter" && plan !== "pro") {
      return res.status(403).json({ error: "Fonctionnalité réservée aux plans Starter et Pro." });
    }

    const { from, to, status } = req.query;
    const filter = { shopId: req.user._id };
    if (status) filter.status = status;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) { const d = new Date(to); d.setHours(23, 59, 59, 999); filter.createdAt.$lte = d; }
    }

    const orders = await Order.find(filter)
      .populate("client", "name")
      .sort({ createdAt: -1 })
      .lean();

    const escape = (v) => {
      const s = String(v ?? "");
      return s.includes(",") || s.includes('"') || s.includes("\n")
        ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const headers = ["Référence","Date","Téléphone client","Nom client","Produit(s)","Montant (CFA)","Statut","Payé","Mode de paiement","Adresse livraison","Note (/5)","Notes"];
    const rows = orders.map(o => {
      const ref   = o._id.toString().slice(-5).toUpperCase();
      const date  = new Date(o.createdAt).toLocaleDateString("fr-FR");
      const phone = (o.clientPhone || "").replace("whatsapp:", "");
      const name  = o.client?.name || "";
      const items = (o.items || []).map(i => `${i.product} x${i.quantity}`).join(" | ");
      const statuses = { new:"En attente", paid:"Payé", processing:"En cours", delivered:"Livré", cancelled:"Annulé" };
      const methods  = { wave:"Wave", orange_money:"Orange Money", cash:"Espèces", unknown:"Inconnu" };
      return [
        ref, date, phone, name, items,
        o.totalAmount || 0,
        statuses[o.status] || o.status,
        o.isPaid ? "Oui" : "Non",
        methods[o.paymentMethod] || "",
        o.deliveryAddress || "",
        o.rating || "",
        o.notes || "",
      ].map(escape).join(",");
    });

    const csv      = [headers.join(","), ...rows].join("\n");
    const filename = `commandes-wazibot-${new Date().toISOString().split("T")[0]}.csv`;
    res.set({
      "Content-Type":        "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    });
    res.send("﻿" + csv); // BOM UTF-8 pour Excel
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PATCH /api/orders/:id/status
router.patch("/:id/status", async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ["new", "paid", "processing", "delivered", "cancelled"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: "Statut invalide" });
    }

    const [orderBefore, shop] = await Promise.all([
      Order.findOne({ _id: req.params.id, shopId: req.user._id }).populate("client"),
      require("../models/User").findById(req.user._id).select("shopName plan").lean(),
    ]);
    if (!orderBefore) return res.status(404).json({ error:"Commande introuvable" });

    const isAdvancedPlan = shop?.plan === "starter" || shop?.plan === "pro";
    const sig = isAdvancedPlan ? (shop?.shopName || "WaziBot") : "WaziBot";

    const oldStatus = orderBefore.status;
    orderBefore.status = status;

    // Synchroniser isPaid automatiquement selon le statut
    if (status === "paid" && !orderBefore.isPaid) {
      orderBefore.isPaid = true;
      orderBefore.paidAt = new Date();
    }
    if (status === "cancelled" && oldStatus === "paid") {
      orderBefore.isPaid = false;
      orderBefore.paidAt = null;
    }

    // Horodatage livraison
    if (status === "delivered" && oldStatus !== "delivered") {
      orderBefore.deliveredAt = new Date();
    }
    if (status === "cancelled" && oldStatus === "delivered") {
      orderBefore.deliveredAt = null;
    }

    await orderBefore.save();

    if (orderBefore.client) {
      // totalSpent : incrémenter si livré pour la 1ère fois, décrémenter si annulation d'une commande livrée
      if (orderBefore.totalAmount > 0) {
        if (status === "delivered" && oldStatus !== "delivered") {
          await Client.findByIdAndUpdate(orderBefore.client._id, { $inc: { totalSpent: orderBefore.totalAmount } });
        }
        if (status === "cancelled" && oldStatus === "delivered") {
          await Client.findByIdAndUpdate(orderBefore.client._id, { $inc: { totalSpent: -orderBefore.totalAmount } });
        }
      }
      // totalOrders : décrémenter si annulation d'une commande non encore annulée
      if (status === "cancelled" && oldStatus !== "cancelled") {
        await Client.findByIdAndUpdate(orderBefore.client._id, { $inc: { totalOrders: -1 } });
      }
    }

    // Restaurer le stock si annulation (depuis le dashboard admin)
    if (status === "cancelled" && oldStatus !== "cancelled") {
      for (const item of orderBefore.items) {
        const prod = await Product.findOne({ owner: orderBefore.shopId, name: item.product });
        if (prod && prod.stock !== null) {
          await Product.findByIdAndUpdate(prod._id, {
            $inc: { stock: item.quantity, soldCount: -item.quantity },
          });
        }
      }
    }

    // ── Confirmation commande (Starter + Pro) ────────────────────────────────
    if (status === "processing" && oldStatus !== "processing" && isAdvancedPlan) {
      const ref5  = orderBefore._id.toString().slice(-5).toUpperCase();
      const recap = (orderBefore.items || [])
        .map(i => `• ${i.product} × ${i.quantity} — ${(i.unitPrice * i.quantity).toLocaleString("fr-FR")} CFA`)
        .join("\n");
      const msg =
        `✅ *Votre commande est confirmée !*\n\n` +
        `📦 Réf : *#${ref5}*\n` +
        (recap ? `${recap}\n\n` : "") +
        `💰 Total : *${(orderBefore.totalAmount||0).toLocaleString("fr-FR")} CFA*\n\n` +
        `Votre commande est en cours de préparation. Nous vous contacterons très bientôt pour la livraison 🚚\n\n` +
        `Merci pour votre confiance 🙏\n\n_${sig}_`;
      await sendWhatsApp(orderBefore.clientPhone, msg, req.user._id).catch(() => {});
    }

    // ── Livraison confirmée ───────────────────────────────────────────────────
    if (status === "delivered" && oldStatus !== "delivered") {
      const ref5 = orderBefore._id.toString().slice(-5).toUpperCase();
      const msg =
        `🎉 *Votre commande #${ref5} a été livrée !*\n\n` +
        `Montant : *${(orderBefore.totalAmount||0).toLocaleString("fr-FR")} CFA*\n\n` +
        `Merci pour votre confiance 🙏 À bientôt !\n\n_${sig}_`;
      await sendWhatsApp(orderBefore.clientPhone, msg, req.user._id).catch(err =>
        console.error(`⚠️ Message livraison non envoyé (#${ref5} → ${orderBefore.clientPhone}):`, err.message)
      );

      // Demande d'avis 3 secondes après le message de livraison (Starter + Pro)
      if (isAdvancedPlan) {
        const reviewMsg =
          `⭐ *Donnez-nous votre avis !*\n\n` +
          `Comment s'est passée votre commande #${ref5} ?\n\n` +
          `Répondez simplement avec un chiffre :\n` +
          `1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣\n\n` +
          `_(1 = Mauvais · 5 = Excellent)_\n\n_${sig}_`;
        setTimeout(async () => {
          try {
            await sendWhatsApp(orderBefore.clientPhone, reviewMsg, req.user._id);
            await Order.findByIdAndUpdate(orderBefore._id, { reviewAskedAt: new Date() });
            setPendingReview(orderBefore.clientPhone, req.user._id, orderBefore._id);
          } catch (err) {
            console.error(`⚠️ Avis non envoyé (#${ref5} → ${orderBefore.clientPhone}):`, err.message);
          }
        }, 3000);
      }
    }

    // ── Commande annulée ──────────────────────────────────────────────────────
    if (status === "cancelled" && oldStatus !== "cancelled") {
      const ref5 = orderBefore._id.toString().slice(-5).toUpperCase();
      const msg =
        `❌ *Votre commande #${ref5} a été annulée.*\n\n` +
        `Si vous pensez que c'est une erreur, contactez-nous directement. Désolé pour la gêne 🙏\n\n_${sig}_`;
      await sendWhatsApp(orderBefore.clientPhone, msg, req.user._id).catch(() => {});
    }

    socket.emit("order:updated", { id: orderBefore._id, status, totalAmount: orderBefore.totalAmount });
    res.json(orderBefore);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PATCH /api/orders/:id/amount
router.patch("/:id/amount", async (req, res) => {
  try {
    const { amount, product } = req.body;
    const parsed = Number(amount);
    if (!parsed || parsed < 1) {
      return res.status(400).json({ error: "Montant invalide (minimum 1 FCFA)" });
    }
    const order = await Order.findOne({ _id: req.params.id, shopId: req.user._id });
    if (!order) return res.status(404).json({ error: "Commande introuvable" });
    if (order.status === "delivered") return res.status(403).json({ error: "Une commande livrée ne peut plus être modifiée." });

    order.totalAmount = parsed;
    if (order.items.length > 0) {
      if (product) order.items[0].product = product;
      order.items[0].unitPrice = parsed;
      order.items[0].quantity  = 1;
    }
    await order.save();
    socket.emit("order:updated", { id:order._id, totalAmount: parsed });
    res.json(order);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/orders/:id/screenshot — proxy la capture de paiement
router.get("/:id/screenshot", async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.params.id, shopId: req.user._id });
    if (!order)                        return res.status(404).json({ error: "Commande introuvable" });
    if (!order.paymentScreenshotUrl)   return res.status(404).json({ error: "Aucune capture pour cette commande" });
    if (order.paymentScreenshotUrl.startsWith("meta_image:")) {
      return res.status(400).json({ error: "Aperçu non disponible pour les images Meta (accès Graph API requis)" });
    }

    const url = order.paymentScreenshotUrl;

    let authConfig = {};
    if (url.includes("fbsbx.com") || url.includes("facebook.com") || url.includes("whatsapp.net")) {
      const token = process.env.WHATSAPP_TOKEN;
      if (token) authConfig = { headers: { Authorization: `Bearer ${token}` } };
    }

    const response = await axios.get(url, {
      ...authConfig,
      responseType: "stream",
      timeout:      15000,
    });

    const contentType = response.headers["content-type"] || "image/jpeg";
    res.set("Content-Type", contentType);
    res.set("Content-Disposition", `inline; filename="capture_${order._id.toString().slice(-5).toUpperCase()}.jpg"`);
    res.set("Cache-Control", "private, max-age=300");
    response.data.pipe(res);
  } catch (err) {
    console.error("Screenshot proxy error:", err.message);
    res.status(502).json({ error: "Impossible de récupérer la capture : " + err.message });
  }
});

// PATCH /api/orders/:id/confirm-screenshot — confirmer paiement depuis capture WhatsApp
router.patch("/:id/confirm-screenshot", async (req, res) => {
  try {
    const [order, shop] = await Promise.all([
      Order.findOne({ _id: req.params.id, shopId: req.user._id }),
      require("../models/User").findById(req.user._id).select("shopName plan").lean(),
    ]);
    if (!order) return res.status(404).json({ error: "Commande introuvable" });

    const isAdvancedPlan = shop?.plan === "starter" || shop?.plan === "pro";
    const sig = isAdvancedPlan ? (shop?.shopName || "WaziBot") : "WaziBot";

    const now = new Date();
    const wasProcessing = order.status === "processing";
    order.isPaid                = true;
    order.paidAt                = now;
    order.paymentScreenshotUrl  = null;
    order.screenshotReceivedAt  = null;
    if (!wasProcessing) order.status = "processing";
    await order.save();

    // Mettre à jour le paiement PayDunya associé s'il existe (pending → completed)
    const updatedPayment = await Payment.findOneAndUpdate(
      { order: order._id, status: "pending" },
      { status: "completed", paidAt: now },
      { new: true }
    );
    if (updatedPayment) {
      socket.emit("payment:confirmed", { orderId: order._id, method: updatedPayment.method, amount: updatedPayment.amount });
    }

    // Notifier le client
    if (isAdvancedPlan) {
      const ref5  = order._id.toString().slice(-5).toUpperCase();
      const recap = (order.items || [])
        .map(i => `• ${i.product} × ${i.quantity} — ${(i.unitPrice * i.quantity).toLocaleString("fr-FR")} CFA`)
        .join("\n");
      const modifiedTag = order.wasModified ? " _(modifiée)_" : "";
      const msg =
        `✅ *Paiement confirmé — Merci !*\n\n` +
        `📦 Commande *#${ref5}*${modifiedTag} en cours de préparation.\n` +
        (recap ? `${recap}\n\n` : "") +
        `💰 *${(order.totalAmount || 0).toLocaleString("fr-FR")} CFA* réglés.\n\n` +
        `Nous vous contacterons très bientôt pour la livraison 🚚\n\n_${sig}_`;
      await sendWhatsApp(order.clientPhone, msg, req.user._id).catch(() => {});
    }

    socket.emit("order:updated", { id: order._id, status: order.status, isPaid: true });
    res.json(order);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PATCH /api/orders/:id/items — modifier les articles d'une commande (bot modification flow)
router.patch("/:id/items", async (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "items requis" });
    }
    const order = await Order.findOne({ _id: req.params.id, shopId: req.user._id });
    if (!order) return res.status(404).json({ error: "Commande introuvable" });
    if (order.status === "delivered") return res.status(403).json({ error: "Une commande livrée ne peut plus être modifiée." });

    const prevAmount = order.totalAmount;
    order.items = items;
    order.wasModified = true;
    await order.save(); // pre-save recalcule totalAmount
    socket.emit("order:updated", { id: order._id, totalAmount: order.totalAmount, items: order.items });
    res.json({ order, prevAmount });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PATCH /api/orders/:id/payment — basculer isPaid manuellement
router.patch("/:id/payment", async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.params.id, shopId: req.user._id });
    if (!order) return res.status(404).json({ error: "Commande introuvable" });
    order.isPaid = !order.isPaid;
    order.paidAt = order.isPaid ? new Date() : null;
    await order.save();
    socket.emit("order:updated", { id: order._id, isPaid: order.isPaid });
    res.json(order);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE /api/orders/:id
router.delete("/:id", async (req, res) => {
  try {
    const order = await Order.findOneAndDelete({ _id: req.params.id, shopId: req.user._id });
    if (!order) return res.status(404).json({ error: "Commande introuvable" });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/orders/recalculate-clients — recompute totalSpent + totalOrders from real orders
router.post("/recalculate-clients", async (req, res) => {
  try {
    const shopId = req.user._id;
    const clients = await Client.find({ shopId: { $exists: false } }); // tous les clients
    let updated = 0;

    for (const cl of clients) {
      const orders = await Order.find({ shopId, clientPhone: cl.phone });
      const totalOrders = orders.filter(o => o.status !== "cancelled").length;
      const totalSpent  = orders
        .filter(o => o.status === "delivered")
        .reduce((s, o) => s + (o.totalAmount || 0), 0);

      await Client.findByIdAndUpdate(cl._id, { totalOrders, totalSpent });
      updated++;
    }

    res.json({ success: true, clientsUpdated: updated });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
