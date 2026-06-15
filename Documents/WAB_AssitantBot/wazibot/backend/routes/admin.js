/**
 * Routes Super Admin — /api/admin/*
 * Accessible uniquement au compte rôle "superadmin"
 */
const express    = require("express");
const router     = express.Router();
const auth       = require("../middleware/auth");
const superAdmin = require("../middleware/superAdmin");
const User       = require("../models/User");
const Order      = require("../models/Order");
const Message    = require("../models/Message");
const Settings   = require("../models/Settings");
const { PLAN_LIMITS } = require("../models/User");
const { clearShopCache } = require("../services/botService");
const AdminVendorNote  = require("../models/AdminVendorNote");
const SubPaymentLog    = require("../models/SubPaymentLog");

const DEFAULT_FEATURES = {
  free: [
    { id: "f1", text: "50 messages / mois" },
    { id: "f2", text: "Prise de commandes via WhatsApp" },
    { id: "f3", text: "Catalogue produits texte" },
    { id: "f4", text: "Règles de réponses automatiques" },
    { id: "f5", text: "Signature WaziBot (non personnalisable)" },
  ],
  starter: [
    { id: "s1", text: "500 messages / mois" },
    { id: "s2", text: "Prise de commandes via WhatsApp" },
    { id: "s3", text: "Catalogue produits avec photos et prix" },
    { id: "s4", text: "Page catalogue client (lien partageable)" },
    { id: "s5", text: "Vente en gros avec seuil de quantité" },
    { id: "s6", text: "Suivi statut commande par WhatsApp" },
    { id: "s7", text: "Liens de paiement PayDunya (Wave & Orange Money)" },
    { id: "s8", text: "Numéros de paiement direct Wave / OM" },
    { id: "s9", text: "Gestion et contact livreurs" },
    { id: "s10", text: "Signature boutique personnalisée" },
    { id: "s11", text: "Votre propre numéro WhatsApp Business (Meta API)" },
  ],
  pro: [
    { id: "p1", text: "Messages illimités" },
    { id: "p2", text: "Tout le plan Starter inclus" },
    { id: "p3", text: "Mode promotion avec prix promo et date d'expiration" },
    { id: "p4", text: "Notification automatique promo aux clients fidèles" },
    { id: "p5", text: "IA multi-modèles (Llama + GPT-4o)" },
    { id: "p6", text: "Wolof complet (franco-wolof)" },
    { id: "p7", text: "Statistiques avancées et rapports PDF" },
    { id: "p8", text: "Support prioritaire" },
  ],
};

// Toutes les routes admin nécessitent auth + rôle superadmin
router.use(auth, superAdmin);

// ── GET /api/admin/stats ──────────────────────────────────────────────────────
// Métriques globales du SaaS
router.get("/stats", async (req, res) => {
  try {
    const [allUsers, totalOrders, totalMessages] = await Promise.all([
      // role: {$ne:"superadmin"} capture aussi les anciens comptes sans role défini
      User.find({ role: { $ne: "superadmin" } }).select("-password"),
      Order.countDocuments(),
      Message.countDocuments({ direction: "outbound" }),
    ]);

    const now = new Date();
    const active   = allUsers.filter(u => u.isActive);
    const inactive = allUsers.filter(u => !u.isActive);
    const trial    = allUsers.filter(u => u.trialEndsAt && now < new Date(u.trialEndsAt));
    const expired  = allUsers.filter(u => u.planExpiresAt && now > new Date(u.planExpiresAt));

    // MRR (Monthly Recurring Revenue) — exclure les essais gratuits
    const mrr = active
      .filter(u => !u.isTrialActive())
      .reduce((s, u) => s + (PLAN_LIMITS[u.plan]?.price || 0), 0);

    // Répartition par plan
    const byPlan = { free:0, starter:0, pro:0 };
    allUsers.forEach(u => { byPlan[u.plan] = (byPlan[u.plan]||0) + 1; });

    res.json({
      totalClients:  allUsers.length,
      activeClients: active.length,
      suspended:     inactive.length,
      onTrial:       trial.length,
      planExpired:   expired.length,
      mrr,
      totalOrders,
      totalMessages,
      byPlan,
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/admin/clients ────────────────────────────────────────────────────
// Liste tous les vendeurs
router.get("/clients", async (req, res) => {
  try {
    const { plan, status, search } = req.query;
    // Inclure les comptes sans role (créés avant la mise à jour du schéma)
    const filter = { role: { $ne: "superadmin" } };
    if (plan)   filter.plan     = plan;
    if (status === "active")    filter.isActive = true;
    if (status === "suspended") filter.isActive = false;
    if (search) filter.$or = [
      { shopName:  { $regex: search, $options: "i" } },
      { email:     { $regex: search, $options: "i" } },
      { ownerName: { $regex: search, $options: "i" } },
      { phone:     { $regex: search, $options: "i" } },
      { city:      { $regex: search, $options: "i" } },
      { shopCode:  { $regex: search, $options: "i" } },
    ];

    const clients = await User.find(filter)
      .select("-password")
      .sort({ createdAt: -1 });

    // Enrichir aussi avec le rang d'activité pour ce jeu de résultats
    const maxMsg = Math.max(...clients.map(u => u.msgUsedThisMonth || 0), 0);

    const ONLINE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes
    const now = Date.now();

    const enriched = clients.map((u) => {
      const limit = u.msgLimit();
      const lastActive = u.lastActivityAt ? new Date(u.lastActivityAt).getTime() : 0;
      return {
        ...u.toObject(),
        // Infinity n'est pas sérialisable en JSON → on utilise -1 pour "illimité"
        msgLimit:      limit === Infinity ? -1 : limit,
        isTrialActive: u.isTrialActive(),
        isPlanExpired: u.isPlanExpired(),
        isTopActivity: maxMsg > 0 && (u.msgUsedThisMonth || 0) === maxMsg,
        isOnline:      lastActive > 0 && (now - lastActive) < ONLINE_THRESHOLD_MS,
        lastActivityAt: u.lastActivityAt || null,
      };
    });

    res.json(enriched);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/admin/clients/:id ────────────────────────────────────────────────
router.get("/clients/:id", async (req, res) => {
  try {
    const u = await User.findById(req.params.id).select("-password");
    if (!u) return res.status(404).json({ error: "Client introuvable" });
    res.json({ ...u.toObject(), msgLimit: u.msgLimit(), isTrialActive: u.isTrialActive() });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── PATCH /api/admin/clients/:id/plan ─────────────────────────────────────────
// Changer le plan d'un vendeur
router.patch("/clients/:id/plan", async (req, res) => {
  try {
    const { plan, months } = req.body;
    if (!["free","starter","pro"].includes(plan)) {
      return res.status(400).json({ error: "Plan invalide" });
    }
    const now      = new Date();
    const duration = parseInt(months) || 1;
    const expires  = new Date(now);
    expires.setMonth(expires.getMonth() + duration);

    const u = await User.findByIdAndUpdate(
      req.params.id,
      {
        plan,
        planStartedAt: now,
        planExpiresAt: plan === "free" ? null : expires,
        isActive: true,
        suspendedAt: null,
        suspendReason: null,
      },
      { new: true }
    ).select("-password");

    clearShopCache(req.params.id);
    console.log(`[ADMIN] Plan de ${u.shopName} → ${plan} (expire: ${expires})`);
    res.json(u);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── PATCH /api/admin/clients/:id/trial ────────────────────────────────────────
// Activer une période d'essai
router.patch("/clients/:id/trial", async (req, res) => {
  try {
    const days   = parseInt(req.body.days) || 14;
    const trialEnd = new Date();
    trialEnd.setDate(trialEnd.getDate() + days);

    const u = await User.findByIdAndUpdate(
      req.params.id,
      { trialEndsAt: trialEnd, plan: "pro", isActive: true },
      { new: true }
    ).select("-password");

    res.json({ ...u.toObject(), trialDays: days });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── PATCH /api/admin/clients/:id/suspend ──────────────────────────────────────
// Suspendre un compte
router.patch("/clients/:id/suspend", async (req, res) => {
  try {
    const { reason } = req.body;
    const u = await User.findByIdAndUpdate(
      req.params.id,
      { isActive: false, suspendedAt: new Date(), suspendReason: reason || "Non précisé" },
      { new: true }
    ).select("-password");

    if (!u) return res.status(404).json({ error: "Client introuvable" });
    console.log(`[ADMIN] Compte suspendu : ${u.shopName} — ${reason}`);
    res.json(u);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── PATCH /api/admin/clients/:id/activate ─────────────────────────────────────
// Réactiver un compte suspendu
router.patch("/clients/:id/activate", async (req, res) => {
  try {
    const u = await User.findByIdAndUpdate(
      req.params.id,
      { isActive: true, suspendedAt: null, suspendReason: null },
      { new: true }
    ).select("-password");

    if (!u) return res.status(404).json({ error: "Client introuvable" });
    res.json(u);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── PATCH /api/admin/clients/:id/notes ───────────────────────────────────────
// Ajouter des notes internes sur un client
router.patch("/clients/:id/notes", async (req, res) => {
  try {
    const u = await User.findByIdAndUpdate(
      req.params.id,
      { adminNotes: req.body.notes },
      { new: true }
    ).select("-password");
    res.json(u);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── PATCH /api/admin/clients/:id/meta ────────────────────────────────────────
// Assigner les credentials Meta WhatsApp Business d'un vendeur
router.patch("/clients/:id/meta", async (req, res) => {
  try {
    const { metaPhoneNumberId, metaAccessToken } = req.body;
    const updates = {};
    if (metaPhoneNumberId !== undefined) updates.metaPhoneNumberId = metaPhoneNumberId;
    if (metaAccessToken   !== undefined) updates.metaAccessToken   = metaAccessToken;

    const u = await User.findByIdAndUpdate(req.params.id, updates, { new: true }).select("-password");
    if (!u) return res.status(404).json({ error: "Client introuvable" });

    clearShopCache(req.params.id);
    const obj = u.toObject();
    delete obj.metaAccessToken;
    res.json({ ...obj, hasMetaConfig: !!(u.metaPhoneNumberId && u.metaAccessToken) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/admin/online ─────────────────────────────────────────────────────
// IDs des vendeurs actifs (lastActivityAt < 5 min) — polling léger depuis l'admin
router.get("/online", async (req, res) => {
  try {
    const cutoff = new Date(Date.now() - 5 * 60 * 1000);
    const users  = await User.find({
      role:           { $ne: "superadmin" },
      lastActivityAt: { $gte: cutoff },
    }).select("_id").lean();
    res.json(users.map(u => String(u._id)));
  } catch { res.json([]); }
});

// ── GET /api/admin/expiring ───────────────────────────────────────────────────
// Clients dont le plan expire dans les N jours (défaut 7)
router.get("/expiring", async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 7;
    const now = new Date();
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() + days);

    const clients = await User.find({
      role: { $ne: "superadmin" },
      plan: { $ne: "free" },
      planExpiresAt: { $gte: now, $lte: cutoff },
      isActive: true,
    })
    .select("shopName ownerName email plan planExpiresAt")
    .sort({ planExpiresAt: 1 })
    .limit(20);

    res.json(clients);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/admin/sub-payments — liste des tentatives de paiement abonnement ─
router.get("/sub-payments", superAdmin, async (req, res) => {
  try {
    const logs = await SubPaymentLog.find()
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json(logs);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── POST /api/admin/sub-payments/:id/activate — activation manuelle ───────────
router.post("/sub-payments/:id/activate", superAdmin, async (req, res) => {
  try {
    const log = await SubPaymentLog.findById(req.params.id);
    if (!log) return res.status(404).json({ error: "Log introuvable" });
    if (log.activatedBy === "admin" || (log.status === "approved" && log.activatedBy === "auto")) {
      return res.status(400).json({ error: "Plan déjà activé" });
    }

    const now     = new Date();
    const expires = new Date(now);
    expires.setMonth(expires.getMonth() + (log.months || 1));

    const u = await User.findByIdAndUpdate(
      log.vendorId,
      { plan: log.plan, planStartedAt: now, planExpiresAt: expires, isActive: true, trialEndsAt: null },
      { new: true }
    );
    if (!u) return res.status(404).json({ error: "Vendeur introuvable" });

    clearShopCache(log.vendorId.toString());

    await SubPaymentLog.findByIdAndUpdate(log._id, {
      status: "approved", activatedBy: "admin", activatedAt: now,
    });

    const socket = require("../services/socketService");
    socket.emit("admin:plan_updated", {
      userId: log.vendorId, shopName: u.shopName, plan: log.plan, expires, paidAt: now,
    });

    console.log(`✅ [SUB-MANUAL] Plan activé manuellement: ${u.shopName} → ${log.plan}`);
    res.json({ success: true, expires });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── DELETE /api/admin/sub-payments/:id — supprimer une entrée ─────────────────
router.delete("/sub-payments/:id", superAdmin, async (req, res) => {
  try {
    await SubPaymentLog.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/admin/payment-numbers ───────────────────────────────────────────
router.get("/payment-numbers", async (req, res) => {
  try {
    const doc = await Settings.findOne({ key: "payment_numbers" });
    res.json(doc?.value || { wave: "", orangeMoney: "" });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── PUT /api/admin/payment-numbers ───────────────────────────────────────────
router.put("/payment-numbers", async (req, res) => {
  try {
    const { wave, orangeMoney } = req.body;
    await Settings.findOneAndUpdate(
      { key: "payment_numbers" },
      { $set: { value: { wave: (wave || "").trim(), orangeMoney: (orangeMoney || "").trim() } } },
      { upsert: true, new: true }
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/admin/features ───────────────────────────────────────────────────
router.get("/features", async (req, res) => {
  try {
    const doc = await Settings.findOne({ key: "plan_features" });
    res.json(doc?.value || DEFAULT_FEATURES);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── PUT /api/admin/features ───────────────────────────────────────────────────
router.put("/features", async (req, res) => {
  try {
    await Settings.findOneAndUpdate(
      { key: "plan_features" },
      { $set: { value: req.body } },
      { upsert: true, new: true }
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/admin/notes-unread — nb messages non lus par vendeur ────────────
router.get("/notes-unread", async (req, res) => {
  try {
    const counts = await AdminVendorNote.aggregate([
      { $match: { fromRole: "vendor", readByAdmin: false } },
      { $group: { _id: "$vendorId", count: { $sum: 1 } } },
    ]);
    const map = {};
    counts.forEach(c => { map[c._id.toString()] = c.count; });
    res.json(map);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/admin/notes/:vendorId ────────────────────────────────────────────
router.get("/notes/:vendorId", async (req, res) => {
  try {
    const { limit = 50 } = req.query;
    const notes = await AdminVendorNote.find({ vendorId: req.params.vendorId })
      .sort({ createdAt: -1 })
      .limit(Number(limit));
    await AdminVendorNote.updateMany(
      { vendorId: req.params.vendorId, fromRole: "vendor", readByAdmin: false },
      { readByAdmin: true }
    );
    res.json(notes.reverse());
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── POST /api/admin/notes/:vendorId ───────────────────────────────────────────
router.post("/notes/:vendorId", async (req, res) => {
  try {
    const { message } = req.body;
    if (!message?.trim()) return res.status(400).json({ error: "Message requis" });
    const note = await AdminVendorNote.create({
      vendorId:    req.params.vendorId,
      fromRole:    "admin",
      message:     message.trim(),
      readByAdmin: true,
    });
    const io = req.app.get("io");
    if (io) io.to(`vendor:${req.params.vendorId}`).emit("note:new", note);
    res.status(201).json(note);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── POST /api/admin/create-superadmin ─────────────────────────────────────────
// Créer le compte super admin (utiliser une seule fois)
router.post("/create-superadmin", async (req, res) => {
  try {
    const { email, password, name } = req.body;
    const existing = await User.findOne({ email });
    if (existing) {
      if (existing.role === "superadmin") {
        return res.status(409).json({ error: "Super admin déjà existant" });
      }
      existing.role = "superadmin";
      await existing.save();
      return res.json({ message: "Rôle superadmin ajouté", email });
    }
    const u = await User.create({
      shopName:  "WaziBot Admin",
      ownerName: name || "Super Admin",
      email,
      password,
      role:      "superadmin",
      isActive:  true,
    });
    res.status(201).json({ message: "Super admin créé", email: u.email });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── POST /api/admin/reports/send-now — déclencher le rapport manuellement ─────
// Body optionnel : { year, month } (0-indexed). Défaut = mois précédent.
router.post("/reports/send-now", async (req, res) => {
  try {
    const { sendAllMonthlyReports, previousMonth } = require("../services/reportService");
    let { year, month } = req.body;
    if (year === undefined || month === undefined) {
      ({ year, month } = previousMonth());
    }
    const result = await sendAllMonthlyReports(Number(year), Number(month));
    res.json({ ok: true, ...result });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
