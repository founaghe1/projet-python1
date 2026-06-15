const express    = require("express");
const router     = express.Router();
const jwt        = require("jsonwebtoken");
const SuperAdmin = require("../models/SuperAdmin");
const User       = require("../models/User");
const Order      = require("../models/Order");
const Message    = require("../models/Message");
const Client     = require("../models/Client");
const superAuth  = require("../middleware/superAuth");

const SUPER_SECRET = process.env.SUPER_JWT_SECRET || process.env.JWT_SECRET + "_super";

// ─── Auth super admin ─────────────────────────────────────────────────────────

// POST /api/super/setup — créer le premier super admin (une seule fois)
router.post("/setup", async (req, res) => {
  try {
    const exists = await SuperAdmin.countDocuments();
    if (exists > 0) return res.status(403).json({ error: "Super admin déjà configuré" });

    const { email, password, name } = req.body;
    if (!email || !password) return res.status(400).json({ error: "Email et mot de passe requis" });

    const admin = await SuperAdmin.create({ email, password, name: name || "Super Admin" });
    const token = jwt.sign({ id: admin._id, isSuperAdmin: true }, SUPER_SECRET, { expiresIn: "90d" });
    res.status(201).json({ token, admin: { id: admin._id, email, name: admin.name } });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/super/login
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const admin = await SuperAdmin.findOne({ email });
    if (!admin || !(await admin.comparePassword(password))) {
      return res.status(401).json({ error: "Identifiants incorrects" });
    }
    const token = jwt.sign({ id: admin._id, isSuperAdmin: true }, SUPER_SECRET, { expiresIn: "90d" });
    res.json({ token, admin: { id: admin._id, email: admin.email, name: admin.name } });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── Tableau de bord global ───────────────────────────────────────────────────

// GET /api/super/stats — métriques globales WaziBot
router.get("/stats", superAuth, async (req, res) => {
  try {
    const [
      totalVendors, activeVendors, trialVendors, suspendedVendors,
      freeVendors, starterVendors, proVendors,
      totalOrders, totalMessages, totalClients,
      revenueAgg,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ status: "active" }),
      User.countDocuments({ status: "trial" }),
      User.countDocuments({ status: "suspended" }),
      User.countDocuments({ plan: "free" }),
      User.countDocuments({ plan: "starter" }),
      User.countDocuments({ plan: "pro" }),
      Order.countDocuments(),
      Message.countDocuments({ direction: "inbound" }),
      Client.countDocuments(),
      User.aggregate([{ $group: { _id: null, total: { $sum: "$totalPaid" } } }]),
    ]);

    const PRICES = { free: 0, starter: 14500, pro: 24500 };
    const monthlyMRR = starterVendors * PRICES.starter + proVendors * PRICES.pro;

    res.json({
      vendors: { total: totalVendors, active: activeVendors, trial: trialVendors, suspended: suspendedVendors },
      plans:   { free: freeVendors, starter: starterVendors, pro: proVendors },
      usage:   { totalOrders, totalMessages, totalClients },
      revenue: { mrr: monthlyMRR, totalPaid: revenueAgg[0]?.total || 0 },
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── Gestion des vendeurs ─────────────────────────────────────────────────────

// GET /api/super/vendors — liste tous les vendeurs
router.get("/vendors", superAuth, async (req, res) => {
  try {
    const { status, plan, search, sort = "createdAt" } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (plan)   filter.plan   = plan;
    if (search) filter.$or = [
      { shopName:  { $regex: search, $options: "i" } },
      { email:     { $regex: search, $options: "i" } },
      { ownerName: { $regex: search, $options: "i" } },
    ];

    const vendors = await User.find(filter)
      .select("-password")
      .sort({ [sort]: -1 })
      .limit(200);

    // Enrichir avec les stats de chaque vendeur
    const enriched = await Promise.all(vendors.map(async (v) => {
      const [orders, messages, clients] = await Promise.all([
        Order.countDocuments({ clientPhone: { $regex: v._id.toString() } })
          .catch(() => 0),
        Message.countDocuments().catch(() => 0),
        Client.countDocuments().catch(() => 0),
      ]);
      const rawLimit = v.msgLimit();
      return {
        ...v.toObject(),
        msgLimit: rawLimit === Infinity ? -1 : rawLimit,
        _stats: { orders, messages, clients },
        daysLeft: v.planExpiresAt
          ? Math.max(0, Math.ceil((new Date(v.planExpiresAt) - Date.now()) / 86400000))
          : null,
        trialDaysLeft: v.trialEndsAt
          ? Math.max(0, Math.ceil((new Date(v.trialEndsAt) - Date.now()) / 86400000))
          : null,
      };
    }));

    res.json(enriched);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/super/vendors/:id — détail d'un vendeur
router.get("/vendors/:id", superAuth, async (req, res) => {
  try {
    const vendor = await User.findById(req.params.id).select("-password");
    if (!vendor) return res.status(404).json({ error: "Vendeur introuvable" });
    res.json(vendor);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PATCH /api/super/vendors/:id — modifier plan / statut / notes
router.patch("/vendors/:id", superAuth, async (req, res) => {
  try {
    const allowed = ["plan","status","planExpiresAt","adminNotes","suspendReason",
                     "msgUsedThisMonth","monthlyRevenue","totalPaid","lastPaymentAt"];
    const updates = {};
    allowed.forEach(k => { if (req.body[k] !== undefined) updates[k] = req.body[k]; });

    // Si suspension → enregistrer la date
    if (updates.status === "suspended" && !updates.suspendedAt) {
      updates.suspendedAt = new Date();
    }
    // Si réactivation → effacer la date de suspension
    if (updates.status === "active") {
      updates.suspendedAt   = null;
      updates.suspendReason = null;
    }

    const vendor = await User.findByIdAndUpdate(req.params.id, updates, { new: true }).select("-password");
    if (!vendor) return res.status(404).json({ error: "Vendeur introuvable" });
    res.json(vendor);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/super/vendors/:id/upgrade — changer de plan + enregistrer paiement
router.post("/vendors/:id/upgrade", superAuth, async (req, res) => {
  try {
    const { plan, months = 1, amount } = req.body;
    const PRICES = { free: 0, starter: 14500, pro: 24500 };
    const paid   = amount || (PRICES[plan] || 0) * months;

    const expiresAt = new Date();
    expiresAt.setMonth(expiresAt.getMonth() + months);

    const vendor = await User.findByIdAndUpdate(req.params.id, {
      plan,
      status:        "active",
      planExpiresAt: expiresAt,
      lastPaymentAt: new Date(),
      suspendedAt:   null,
      suspendReason: null,
      $inc: { totalPaid: paid, monthlyRevenue: PRICES[plan] || 0 },
    }, { new: true }).select("-password");

    res.json({ vendor, paid, expiresAt });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE /api/super/vendors/:id — supprimer un vendeur (irréversible)
router.delete("/vendors/:id", superAuth, async (req, res) => {
  try {
    await User.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/super/vendors/create — créer un vendeur directement (sans inscription)
router.post("/vendors/create", superAuth, async (req, res) => {
  try {
    const { shopName, ownerName, email, password, plan, phone, city } = req.body;
    if (!shopName || !email || !password) {
      return res.status(400).json({ error: "shopName, email et password requis" });
    }
    const exists = await User.findOne({ email });
    if (exists) return res.status(409).json({ error: "Email déjà utilisé" });

    const vendor = await User.create({
      shopName, ownerName, email, password, phone, city,
      plan:   plan || "trial",
      status: "active",
    });
    res.status(201).json({ ...vendor.toObject(), password: undefined });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
