const express = require("express");
const router  = require("express").Router();
const auth    = require("../middleware/auth");
const axios   = require("axios");
const Message = require("../models/Message");
const Order   = require("../models/Order");
const Client  = require("../models/Client");
const User    = require("../models/User");
const socket  = require("../services/socketService");
const { sendWhatsApp, sendWhatsAppTemplate, sendWhatsAppAuto, setConvShop } = require("../services/botService");

router.use(auth);

// GET /api/messages — conversations groupées par numéro, filtrées par boutique
router.get("/", async (req, res) => {
  try {
    const conversations = await Message.aggregate([
      { $match: { shopId: req.user._id } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: { $cond: [{ $eq: ["$direction","inbound"] }, "$from", "$to"] },
          lastMessage: { $first: "$body" },
          lastTime:    { $first: "$createdAt" },
          unread: { $sum: { $cond: [{ $eq: ["$direction","inbound"] }, 1, 0] } },
        },
      },
      { $sort: { lastTime: -1 } },
      { $limit: 50 },
    ]);
    res.json(conversations);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/messages/unread-count — conversations dont le dernier message est du client (sans réponse)
router.get("/unread-count", async (req, res) => {
  try {
    const result = await Message.aggregate([
      { $match: { shopId: req.user._id } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: { $cond: [{ $eq: ["$direction", "inbound"] }, "$from", "$to"] },
          lastDirection: { $first: "$direction" },
        },
      },
      { $match: { lastDirection: "inbound" } },
      { $count: "total" },
    ]);
    res.json({ count: result[0]?.total || 0 });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/messages/broadcast-info — nombre de destinataires potentiels (Starter/Pro)
router.get("/broadcast-info", async (req, res) => {
  try {
    const shop = await User.findById(req.user._id).select("plan isActive trialEndsAt").lean();
    const plan = shop?.plan;
    if (plan !== "starter" && plan !== "pro") return res.status(403).json({ error: "Plan Starter ou Pro requis" });
    const isTrialActive = shop?.trialEndsAt ? Date.now() < new Date(shop.trialEndsAt).getTime() : false;
    const limit = (plan === "pro" && !isTrialActive) ? 30 : 15;

    const clientIds = await Order.distinct("client", { shopId: req.user._id });
    const clientCount = await Client.countDocuments({ _id: { $in: clientIds } });
    res.json({ clientCount: Math.min(clientCount, limit), limit });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/messages/media/:id — proxy image d'un message (Twilio Basic auth ou Meta Bearer)
router.get("/media/:id", async (req, res) => {
  try {
    const msg = await Message.findOne({ _id: req.params.id, shopId: req.user._id });
    if (!msg) return res.status(404).json({ error: "Message introuvable" });

    let url        = msg.mediaUrl;
    let authConfig = {};

    const metaToken = process.env.WHATSAPP_TOKEN;

    if (msg.metaMediaId) {
      // Re-fetcher l'URL (expire ~5 min) depuis Graph API
      if (!metaToken) return res.status(500).json({ error: "WHATSAPP_TOKEN manquant" });
      const meta = await axios.get(
        `https://graph.facebook.com/v19.0/${msg.metaMediaId}`,
        { headers: { Authorization: `Bearer ${metaToken}` } }
      );
      url        = meta.data.url;
      authConfig = { headers: { Authorization: `Bearer ${metaToken}` } };
    } else if (url && (url.includes("fbsbx.com") || url.includes("lookaside.facebook") || url.includes("whatsapp.net"))) {
      if (metaToken) authConfig = { headers: { Authorization: `Bearer ${metaToken}` } };
    }

    if (!url) return res.status(404).json({ error: "Aucun média pour ce message" });

    const response = await axios.get(url, { ...authConfig, responseType: "stream", timeout: 15000 });
    const contentType = response.headers["content-type"] || msg.mediaType || "image/jpeg";
    res.set("Content-Type", contentType);
    res.set("Cache-Control", "no-store"); // ne pas cacher — URL re-générée à chaque fois
    response.data.pipe(res);
  } catch (err) {
    const status = err?.response?.status;
    if (status === 401 || status === 403) {
      // URL expirée (Meta CDN ~5min) ou token invalide — pas une erreur critique
      console.warn(`⚠️  Media proxy ${status} — URL expirée ou token invalide (msg ${req.params.id})`);
    } else {
      console.error("Message media proxy error:", err.message);
    }
    res.status(502).json({ error: "Média inaccessible" });
  }
});

// GET /api/messages/segment-info — Pro only, compte les destinataires d'un segment
router.get("/segment-info", async (req, res) => {
  try {
    const shop = await User.findById(req.user._id).select("plan trialEndsAt").lean();
    if (shop?.plan !== "pro") return res.status(403).json({ error: "Plan Pro requis" });

    const { type, days, product, top } = req.query;
    const clientIds = await Order.distinct("client", { shopId: req.user._id });
    if (!clientIds.length) return res.json({ count: 0 });

    let count = 0;
    if (type === "inactive") {
      const d = Math.max(1, parseInt(days) || 30);
      const cutoff = new Date(Date.now() - d * 24 * 60 * 60 * 1000);
      count = await Client.countDocuments({ _id: { $in: clientIds }, lastActivity: { $lt: cutoff } });
    } else if (type === "product") {
      if (!product?.trim()) return res.json({ count: 0 });
      const ids = await Order.distinct("client", {
        shopId:          req.user._id,
        "items.product": { $regex: product.trim(), $options: "i" },
      });
      count = ids.length;
    } else if (type === "new") {
      const d = Math.max(1, parseInt(days) || 7);
      const cutoff = new Date(Date.now() - d * 24 * 60 * 60 * 1000);
      count = await Client.countDocuments({ _id: { $in: clientIds }, createdAt: { $gte: cutoff } });
    } else if (type === "vip") {
      const t = Math.min(50, Math.max(1, parseInt(top) || 10));
      count = Math.min(t, clientIds.length);
    } else {
      return res.status(400).json({ error: "Type de segment invalide" });
    }

    res.json({ count });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/messages/:phone
router.get("/:phone", async (req, res) => {
  try {
    const phone = decodeURIComponent(req.params.phone);
    const messages = await Message.find({
      shopId: req.user._id,
      $or: [{ from: phone }, { to: phone }],
    }).sort({ createdAt: 1 });
    res.json(messages);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/messages/send — réponse manuelle depuis le dashboard
router.post("/send", async (req, res) => {
  const { to, body } = req.body;
  if (!to || !body) {
    return res.status(400).json({ error: "Les champs 'to' et 'body' sont requis" });
  }

  let savedMessage = null;
  try {
    savedMessage = await Message.create({
      from:      process.env.WHATSAPP_PHONE_ID || "dashboard",
      to,
      body,
      direction: "outbound",
      source:    "manual",
      shopId:    req.user._id,
    });
  } catch (dbErr) {
    console.error("Erreur sauvegarde message:", dbErr.message);
  }

  try {
    await sendWhatsApp(to, body);
    return res.json({ success: true, saved: true, sent: true, messageId: savedMessage?._id });
  } catch (sendErr) {
    console.error("Erreur envoi manuel:", sendErr.message);
    return res.status(500).json({ error: sendErr.message, saved: true, sent: false });
  }
});

// POST /api/messages/broadcast-segmented — Pro only, envoi ciblé par segment
router.post("/broadcast-segmented", async (req, res) => {
  try {
    const shop = await User.findById(req.user._id).select("plan shopName trialEndsAt").lean();
    if (shop?.plan !== "pro") return res.status(403).json({ error: "Fonctionnalité réservée au plan Pro" });

    const { message, segment } = req.body;
    if (!message?.trim())  return res.status(400).json({ error: "Message requis" });
    if (!segment?.type)    return res.status(400).json({ error: "Segment requis" });

    const clientIds = await Order.distinct("client", { shopId: req.user._id });
    if (!clientIds.length) return res.json({ sent: 0, failed: 0, total: 0 });

    let clients = [];
    const { type, days, product, top } = segment;

    if (type === "inactive") {
      const d = Math.max(1, parseInt(days) || 30);
      const cutoff = new Date(Date.now() - d * 24 * 60 * 60 * 1000);
      clients = await Client.find({ _id: { $in: clientIds }, lastActivity: { $lt: cutoff } }).select("phone").lean();
    } else if (type === "product") {
      if (!product?.trim()) return res.status(400).json({ error: "Nom du produit requis" });
      const ids = await Order.distinct("client", {
        shopId:         req.user._id,
        "items.product": { $regex: product.trim(), $options: "i" },
      });
      clients = await Client.find({ _id: { $in: ids } }).select("phone").lean();
    } else if (type === "new") {
      const d = Math.max(1, parseInt(days) || 7);
      const cutoff = new Date(Date.now() - d * 24 * 60 * 60 * 1000);
      clients = await Client.find({ _id: { $in: clientIds }, createdAt: { $gte: cutoff } }).select("phone").lean();
    } else if (type === "vip") {
      const t = Math.min(50, Math.max(1, parseInt(top) || 10));
      clients = await Client
        .find({ _id: { $in: clientIds } })
        .select("phone totalOrders totalSpent")
        .sort({ totalOrders: -1, totalSpent: -1 })
        .limit(t)
        .lean();
    } else {
      return res.status(400).json({ error: "Type de segment invalide" });
    }

    const total = clients.length;
    if (total === 0) return res.json({ sent: 0, failed: 0, total: 0 });

    res.json({ total, queued: true });

    let sent = 0, failed = 0;
    for (const client of clients) {
      try {
        setConvShop(client.phone, req.user._id);
        await sendWhatsAppAuto(client.phone,
          `📢 *${shop.shopName}*\n\n${message}\n\nRépondez à ce message pour commander.`,
          "wazibot_promo", [shop.shopName, message], req.user._id);
        sent++;
      } catch (err) {
        console.error(`❌ Broadcast ciblé → ${client.phone}:`, err.message);
        failed++;
      }
      await new Promise(r => setTimeout(r, 600));
    }

    console.log(`📢 Broadcast ciblé (${type}) terminé — ${sent} envoyés, ${failed} échoués / ${total}`);
    socket.emit("broadcast:done", { sent, failed, total });
  } catch (err) {
    console.error("Broadcast segmented error:", err.message);
  }
});

// POST /api/messages/broadcast — envoi groupé (Starter: 15 meilleurs / Pro: 30 meilleurs)
router.post("/broadcast", async (req, res) => {
  try {
    const shop = await User.findById(req.user._id).select("plan shopName trialEndsAt").lean();
    const plan = shop?.plan;
    if (plan !== "starter" && plan !== "pro") return res.status(403).json({ error: "Fonctionnalité réservée aux plans Starter et Pro" });

    const { message } = req.body;
    if (!message?.trim()) return res.status(400).json({ error: "Message requis" });

    const isTrialActive = shop?.trialEndsAt ? Date.now() < new Date(shop.trialEndsAt).getTime() : false;
    const limit = (plan === "pro" && !isTrialActive) ? 30 : 15;

    // Top clients : d'abord par nombre de commandes, puis par montant dépensé
    const clientIds = await Order.distinct("client", { shopId: req.user._id });
    const clients   = await Client
      .find({ _id: { $in: clientIds } })
      .select("phone totalOrders totalSpent")
      .sort({ totalOrders: -1, totalSpent: -1 })
      .limit(limit)
      .lean();
    const total = clients.length;

    if (total === 0) return res.json({ sent: 0, failed: 0, total: 0 });

    // Répondre immédiatement et traiter en arrière-plan
    res.json({ total, queued: true });

    let sent = 0, failed = 0;
    for (const client of clients) {
      try {
        setConvShop(client.phone, req.user._id);
        await sendWhatsAppAuto(client.phone,
          `📢 *${shop.shopName}*\n\n${message}\n\nRépondez à ce message pour commander.`,
          "wazibot_promo", [shop.shopName, message], req.user._id);
        sent++;
      } catch (err) {
        console.error(`❌ Broadcast → ${client.phone}:`, err.message);
        failed++;
      }
      await new Promise(r => setTimeout(r, 600));
    }

    console.log(`📢 Broadcast terminé — ${sent} envoyés, ${failed} échoués / ${total}`);
    socket.emit("broadcast:done", { sent, failed, total });
  } catch (err) {
    console.error("Broadcast error:", err.message);
  }
});

// POST /api/messages/winback — relance clients inactifs (Pro uniquement)
router.post("/winback", async (req, res) => {
  try {
    const { plan, trialEndsAt } = req.user;
    const isTrialActive = trialEndsAt ? Date.now() < new Date(trialEndsAt).getTime() : false;
    if (plan !== "pro" || isTrialActive) {
      return res.status(403).json({ error: "Fonctionnalité réservée au plan Pro" });
    }
    const shop = await User.findById(req.user._id).lean();
    res.json({ queued: true });

    const { sendWinbackForShop } = require("../services/winbackService");
    const { sent, skipped } = await sendWinbackForShop(shop);
    console.log(`[WINBACK] ${shop.shopName} → ${sent} envoyés, ${skipped} ignorés (manuel)`);
    socket.emit("winback:done", { sent, skipped });
  } catch (err) {
    console.error("Winback error:", err.message);
  }
});

module.exports = router;
