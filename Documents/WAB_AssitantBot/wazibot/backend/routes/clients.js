const express = require("express");
const router  = require("express").Router();
const auth    = require("../middleware/auth");
const Client  = require("../models/Client");
const Message = require("../models/Message");
const Order   = require("../models/Order");

router.use(auth);

// GET /api/clients — clients de cette boutique uniquement
router.get("/", async (req, res) => {
  try {
    const shopId    = req.user._id;
    const clientIds = await Order.distinct("client", { shopId });

    // Calcul en temps réel pour éviter les incohérences des champs dénormalisés
    const [clients, statsAgg] = await Promise.all([
      Client.find({ _id: { $in: clientIds } }).sort({ lastActivity: -1 }),
      Order.aggregate([
        { $match: { shopId, client: { $in: clientIds } } },
        { $group: {
          _id:         "$client",
          totalOrders: { $sum: { $cond: [{ $ne: ["$status", "cancelled"] }, 1, 0] } },
          totalSpent:  { $sum: { $cond: [{ $eq: ["$status", "delivered"] }, "$totalAmount", 0] } },
        }},
      ]),
    ]);

    const statsMap = Object.fromEntries(statsAgg.map(s => [s._id.toString(), s]));

    const enriched = clients.map(c => {
      const s   = statsMap[c._id.toString()] || {};
      const obj = c.toObject();
      obj.totalOrders = s.totalOrders ?? 0;
      obj.totalSpent  = s.totalSpent  ?? 0;
      return obj;
    });

    res.json(enriched);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/clients/new-count — nouveaux clients depuis minuit aujourd'hui
router.get("/new-count", async (req, res) => {
  try {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const clientIds = await Order.distinct("client", { shopId: req.user._id });
    const count = await Client.countDocuments({
      _id: { $in: clientIds },
      createdAt: { $gte: today },
    });
    res.json({ count });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/clients/:id — fiche enrichie (Starter + Pro uniquement)
router.get("/:id", async (req, res) => {
  try {
    const { plan } = req.user;
    const isAdvanced = plan === "starter" || plan === "pro";

    const cl = await Client.findById(req.params.id);
    if (!cl) return res.status(404).json({ error: "Client introuvable" });

    const shopId = req.user._id;

    const [orders, messages, topProducts, ratingAgg, statsAgg] = await Promise.all([
      Order.find({ client: cl._id, shopId }).sort({ createdAt: -1 }).limit(isAdvanced ? 10 : 3),
      isAdvanced
        ? Message.find({ from: cl.phone, shopId }).sort({ createdAt: -1 }).limit(1)
        : Promise.resolve([]),
      isAdvanced
        ? Order.aggregate([
            { $match: { client: cl._id, shopId } },
            { $unwind: "$items" },
            { $group: { _id: "$items.product", count: { $sum: "$items.quantity" } } },
            { $sort: { count: -1 } },
            { $limit: 3 },
          ])
        : Promise.resolve([]),
      isAdvanced
        ? Order.aggregate([
            { $match: { client: cl._id, shopId, rating: { $ne: null } } },
            { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
      Order.aggregate([
        { $match: { client: cl._id, shopId } },
        { $group: {
          _id:         null,
          totalOrders: { $sum: { $cond: [{ $ne: ["$status", "cancelled"] }, 1, 0] } },
          totalSpent:  { $sum: { $cond: [{ $eq: ["$status", "delivered"] }, "$totalAmount", 0] } },
        }},
      ]),
    ]);

    const avgRating      = ratingAgg[0] ? Math.round(ratingAgg[0].avg * 10) / 10 : null;
    const ratingCount    = ratingAgg[0]?.count || 0;
    const lastBotMessage = messages[0]?.createdAt || null;

    const clientObj = cl.toObject();
    clientObj.totalOrders = statsAgg[0]?.totalOrders ?? 0;
    clientObj.totalSpent  = statsAgg[0]?.totalSpent  ?? 0;

    res.json({ client: clientObj, orders, topProducts, avgRating, ratingCount, lastBotMessage });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PATCH /api/clients/:id
router.patch("/:id", async (req, res) => {
  try {
    const { name, tags } = req.body;
    const cl = await Client.findByIdAndUpdate(
      req.params.id,
      { ...(name && { name }), ...(tags && { tags }) },
      { new: true }
    );
    res.json(cl);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
