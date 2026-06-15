const express      = require("express");
const router       = express.Router();
const jwt          = require("jsonwebtoken");
const User         = require("../models/User");
const Order        = require("../models/Order");
const socket       = require("../services/socketService");
const { sendWhatsApp, setPendingReview } = require("../services/botService");

// Middleware — vérifie le token livreur
function deliveryAuth(req, res, next) {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ error: "Token manquant" });
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== "delivery") return res.status(403).json({ error: "Accès refusé" });
    req.shopId       = decoded.shopId;
    req.livreurId    = String(decoded.livreurId);
    req.livreurName  = decoded.livreurName  || null;
    req.livreurPhone = decoded.livreurPhone || null;
    next();
  } catch {
    res.status(401).json({ error: "Token invalide ou expiré" });
  }
}

// GET /api/delivery/shop-info/:shopCode — public
router.get("/shop-info/:shopCode", async (req, res) => {
  try {
    const shop = await User.findOne({ shopCode: req.params.shopCode.toUpperCase().trim() });
    if (!shop) return res.status(404).json({ error: "Boutique introuvable" });
    res.json({ shopName: shop.shopName });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/delivery/verify-pin
router.post("/verify-pin", async (req, res) => {
  try {
    const { shopCode, pin } = req.body;
    if (!shopCode || !pin) return res.status(400).json({ error: "shopCode et pin requis" });

    const shop = await User.findOne({ shopCode: shopCode.toUpperCase().trim() });
    if (!shop) return res.status(404).json({ error: "Boutique introuvable" });

    const livreur = (shop.livreurs || []).find((l) => l.pin === pin.trim());
    if (!livreur) return res.status(401).json({ error: "PIN incorrect" });

    const token = jwt.sign(
      {
        shopId:       shop._id,
        role:         "delivery",
        livreurId:    livreur._id,
        livreurName:  livreur.name,
        livreurPhone: livreur.phone,
      },
      process.env.JWT_SECRET,
      { expiresIn: "12h" }
    );
    res.json({ token, shopName: shop.shopName, livreurName: livreur.name });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/delivery/orders — commandes assignées à ce livreur (non livrées)
router.get("/orders", deliveryAuth, async (req, res) => {
  try {
    const orders = await Order.find({
      shopId: req.shopId,
      status: { $in: ["new", "paid", "processing"] },
      "assignedLivreur.livreurId": req.livreurId,
    }).sort({ createdAt: -1 }).limit(50);
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/delivery/orders/claim — livreur prend en charge une commande par sa ref
router.post("/orders/claim", deliveryAuth, async (req, res) => {
  try {
    const ref = (req.body.ref || "").replace(/[^a-zA-Z0-9]/g, "").trim().toUpperCase();
    if (ref.length !== 5) return res.status(400).json({ error: "Référence invalide (5 caractères)" });

    // Recherche par les 5 derniers caractères de l'ObjectId
    const order = await Order.findOne({
      shopId: req.shopId,
      status: { $in: ["new", "paid", "processing"] },
      $expr: {
        $regexMatch: {
          input:   { $substr: [{ $toString: "$_id" }, 19, 5] },
          regex:   `^${ref}$`,
          options: "i",
        },
      },
    });

    if (!order) return res.status(404).json({ error: "Commande introuvable ou déjà livrée" });

    // Déjà pris en charge par un AUTRE livreur
    if (order.assignedLivreur?.livreurId && order.assignedLivreur.livreurId !== req.livreurId) {
      return res.status(409).json({ error: "Cette commande est déjà prise en charge par un autre livreur" });
    }

    order.assignedLivreur = {
      livreurId: req.livreurId,
      name:      req.livreurName,
      phone:     req.livreurPhone,
    };
    await order.save();

    socket.emitToShop(req.shopId.toString(), "orderAssigned", {
      orderId:     order._id,
      livreurName: req.livreurName,
    });

    res.json({ order });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/delivery/orders/:id/deliver — marquer livré
router.patch("/orders/:id/deliver", deliveryAuth, async (req, res) => {
  try {
    const [order, shop] = await Promise.all([
      Order.findOne({ _id: req.params.id, shopId: req.shopId }),
      User.findById(req.shopId).select("shopName plan").lean(),
    ]);
    if (!order) return res.status(404).json({ error: "Commande introuvable" });

    order.status      = "delivered";
    order.deliveredAt = new Date();
    order.livreur     = { name: req.livreurName, phone: req.livreurPhone };
    await order.save();

    socket.emitToShop(req.shopId.toString(), "orderStatusUpdated", {
      orderId:      order._id,
      status:       "delivered",
      livreurName:  req.livreurName,
      livreurPhone: req.livreurPhone,
    });

    // Notification WhatsApp au client
    if (order.clientPhone) {
      const ref5        = order._id.toString().slice(-5).toUpperCase();
      const sig         = shop?.shopName || "";
      const isAdvanced  = shop?.plan === "starter" || shop?.plan === "pro";
      const msg =
        `🎉 *Votre commande #${ref5} a été livrée !*\n\n` +
        `Montant : *${(order.totalAmount || 0).toLocaleString("fr-FR")} CFA*\n\n` +
        `Merci pour votre confiance 🙏 À bientôt !\n\n_${sig}_`;
      sendWhatsApp(order.clientPhone, msg, req.shopId).catch(err =>
        console.error(`⚠️ Notif livraison livreur (#${ref5}):`, err.message)
      );

      // Demande d'avis 3 secondes après (Starter + Pro)
      if (isAdvanced) {
        const reviewMsg =
          `⭐ *Donnez-nous votre avis !*\n\n` +
          `Comment s'est passée votre commande #${ref5} ?\n\n` +
          `Répondez simplement avec un chiffre :\n` +
          `1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣\n\n` +
          `_(1 = Mauvais · 5 = Excellent)_\n\n_${sig}_`;
        setTimeout(async () => {
          try {
            await sendWhatsApp(order.clientPhone, reviewMsg, req.shopId);
            setPendingReview(order.clientPhone, req.shopId, order._id);
          } catch (err) {
            console.error(`⚠️ Avis non envoyé livreur (#${ref5}):`, err.message);
          }
        }, 3000);
      }
    }

    res.json({ order });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
