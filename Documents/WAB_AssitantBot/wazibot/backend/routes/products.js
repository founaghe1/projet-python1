const express  = require("express");
const router   = express.Router();
const multer   = require("multer");
const path     = require("path");
const fs       = require("fs");
const Product  = require("../models/Product");
const Order    = require("../models/Order");
const auth     = require("../middleware/auth");
const {
  createAutoReplyForProduct,
  updateAutoReplyForProduct,
  deleteAutoReplyForProduct,
  syncAllProducts,
} = require("../services/productSyncService");
const { sendWhatsApp } = require("../services/botService");

// Notifie les clients ayant déjà commandé dans cette boutique (non-bloquant)
async function notifyPromoClients(product, shopId, shopName) {
  try {
    const orders = await Order.find({ shopId }).distinct("clientPhone");
    const discount = Math.round((1 - product.promoPrice / product.price) * 100);
    const endStr = product.promoEndDate
      ? `\n📅 Offre valable jusqu'au : *${new Date(product.promoEndDate).toLocaleDateString("fr-FR")}*`
      : "";
    const msg =
      `🔥 *Promotion spéciale — ${shopName}!*\n\n` +
      `*${product.name}* est en PROMO 🎉\n\n` +
      `Prix habituel : ~${product.price.toLocaleString("fr-FR")} CFA~\n` +
      `Prix promo : *${product.promoPrice.toLocaleString("fr-FR")} CFA* (-${discount}%) ✅${endStr}\n\n` +
      `Pour commander, écrivez :\n*Je veux ${product.name}* 🛍️\n\n` +
      `_Offre limitée — ${shopName}_`;
    for (const phone of orders) {
      await sendWhatsApp(phone, msg, shopId).catch(() => {});
    }
    console.log(`📢 Promo notifiée à ${orders.length} client(s) — ${product.name}`);
  } catch (err) {
    console.error("⚠️ notifyPromoClients:", err.message);
  }
}

// ─── Multer config ────────────────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination(req, file, cb) {
    const dir = path.join(__dirname, "../uploads/products");
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    if (file.mimetype.startsWith("image/")) cb(null, true);
    else cb(new Error("Seules les images sont autorisées"));
  },
});

// GET /api/products — tous les produits avec info règle liée
router.get("/", auth, async (req, res) => {
  try {
    const products = await Product.find({ owner: req.user._id })
      .populate("autoReplyId", "name isActive triggerCount keywords")
      .sort({ createdAt: -1 });
    res.json(products);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/products — créer un produit ET sa règle automatiquement
router.post("/", auth, upload.array("images", 4), async (req, res) => {
  try {
    const { name, description, price, stock, category, hasWholesale, wholesaleMinQty, wholesalePrice, wholesaleUnit } = req.body;
    if (!name || !price) return res.status(400).json({ error: "name et price requis" });

    const plan = req.user.plan || "free";
    const canWholesale = ["starter", "pro"].includes(plan);
    const wantWholesale = hasWholesale === "true" || hasWholesale === true;
    if (wantWholesale && !canWholesale)
      return res.status(403).json({ error: "La vente en gros est disponible à partir du plan Starter." });

    const imageUrls = (req.files || []).map(f => `/uploads/products/${f.filename}`);
    const imageUrl  = imageUrls[0] || null;

    // 1. Créer le produit
    const product = await Product.create({
      owner: req.user._id,
      name,
      description,
      price: Number(price),
      stock: stock ? Number(stock) : null,
      category: category || "Général",
      imageUrl,
      images: imageUrls,
      hasWholesale:    canWholesale && wantWholesale,
      wholesaleMinQty: canWholesale && wantWholesale ? Number(wholesaleMinQty) || null : null,
      wholesalePrice:  canWholesale && wantWholesale ? Number(wholesalePrice) || null : null,
      wholesaleUnit:   canWholesale && wantWholesale ? wholesaleUnit || "" : "",
    });

    // 2. Créer automatiquement la règle AutoReply
    const rule = await createAutoReplyForProduct(product);
    if (rule) {
      product.autoReplyId = rule._id;
      await product.save();
    }

    // Recharger avec populate pour la réponse
    const populated = await Product.findById(product._id)
      .populate("autoReplyId", "name isActive triggerCount keywords");

    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/products/:id — modifier produit ET mettre à jour la règle
router.patch("/:id", auth, upload.array("images", 4), async (req, res) => {
  try {
    const product = await Product.findOne({ _id: req.params.id, owner: req.user._id });
    if (!product) return res.status(404).json({ error: "Produit introuvable" });

    const plan = req.user.plan || "free";
    const canPromo     = plan === "pro";
    const canWholesale = ["starter", "pro"].includes(plan);

    const wantPromo     = req.body.isPromo      === "true" || req.body.isPromo      === true;
    const wantWholesale = req.body.hasWholesale === "true" || req.body.hasWholesale === true;
    if (wantPromo     && !canPromo)     return res.status(403).json({ error: "La promotion est disponible avec le plan Pro uniquement." });
    if (wantWholesale && !canWholesale) return res.status(403).json({ error: "La vente en gros est disponible à partir du plan Starter." });

    const wasPromo = product.isPromo;

    const fields = ["name", "description", "price", "stock", "category", "isAvailable", "isPromo", "promoPrice", "hasWholesale", "wholesaleMinQty", "wholesaleUnit"];
    fields.forEach((f) => { if (req.body[f] !== undefined) product[f] = req.body[f]; });

    // Gestion images multiples
    let removeImages = [];
    try { removeImages = JSON.parse(req.body.removeImages || "[]"); } catch {}
    for (const imgUrl of removeImages) {
      const fp = path.join(__dirname, "..", imgUrl);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    }
    const existing  = product.images?.length ? product.images : (product.imageUrl ? [product.imageUrl] : []);
    const kept      = existing.filter(img => !removeImages.includes(img));
    const added     = (req.files || []).map(f => `/uploads/products/${f.filename}`);
    const allImages = [...kept, ...added].slice(0, 4);
    product.images  = allImages;
    product.imageUrl = allImages[0] || null;

    // String → bool (FormData envoie tout en string)
    if (typeof product.isPromo      === "string") product.isPromo      = product.isPromo      === "true";
    if (typeof product.hasWholesale === "string") product.hasWholesale = product.hasWholesale === "true";

    if (product.promoPrice !== null && product.promoPrice !== undefined) {
      product.promoPrice = Number(product.promoPrice) || null;
    }

    // wholesaleMinQty / wholesalePrice : string → number
    if (req.body.wholesaleMinQty !== undefined) {
      product.wholesaleMinQty = req.body.wholesaleMinQty ? Number(req.body.wholesaleMinQty) || null : null;
    }
    if (req.body.wholesalePrice !== undefined) {
      product.wholesalePrice = req.body.wholesalePrice ? Number(req.body.wholesalePrice) || null : null;
    }

    // promoEndDate : chaîne ISO → Date, chaîne vide → null
    if (req.body.promoEndDate !== undefined) {
      product.promoEndDate = req.body.promoEndDate ? new Date(req.body.promoEndDate) : null;
    }

    await product.save();

    // Notifier les clients fidèles si le produit vient de passer en promo
    if (!wasPromo && product.isPromo && product.promoPrice) {
      notifyPromoClients(product, req.user._id, req.user.shopName || "La boutique").catch(() => {});
    }

    // Mettre à jour la règle AutoReply automatiquement
    const rule = await updateAutoReplyForProduct(product);

    // Si une nouvelle règle a été créée (produit qui n'en avait pas)
    if (rule && !product.autoReplyId) {
      product.autoReplyId = rule._id;
      await product.save();
    }

    const populated = await Product.findById(product._id)
      .populate("autoReplyId", "name isActive triggerCount keywords");

    res.json(populated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/products/:id — supprimer produit ET sa règle
router.delete("/:id", auth, async (req, res) => {
  try {
    const product = await Product.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
    if (!product) return res.status(404).json({ error: "Produit introuvable" });

    // Supprimer toutes les images
    const allImgs = product.images?.length ? product.images : (product.imageUrl ? [product.imageUrl] : []);
    for (const imgUrl of allImgs) {
      const fp = path.join(__dirname, "..", imgUrl);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    }

    // Supprimer la règle AutoReply liée
    await deleteAutoReplyForProduct(product.autoReplyId);

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/products/catalog/:userId — catalogue public pour le bot
router.get("/catalog/:userId", async (req, res) => {
  try {
    const products = await Product.find({ owner: req.params.userId, isAvailable: true })
      .select("name price stock category imageUrl images description isPromo promoPrice promoEndDate hasWholesale wholesaleMinQty wholesalePrice wholesaleUnit");
    res.json(products);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/products/shop/:shopCode — catalogue public pour la page client (sans auth)
router.get("/shop/:shopCode", async (req, res) => {
  try {
    const User = require("../models/User");
    const shop = await User.findOne({
      shopCode: req.params.shopCode.toUpperCase(),
      isActive: true,
      role: { $ne: "superadmin" },
    }).select("shopName city whatsappNumber plan wavePhone orangeMoneyPhone").lean();

    if (!shop) return res.status(404).json({ error: "Boutique introuvable" });

    const products = await Product.find({ owner: shop._id, isAvailable: true })
      .select("name price stock category imageUrl images description isPromo promoPrice promoEndDate hasWholesale wholesaleMinQty wholesalePrice wholesaleUnit")
      .sort({ category: 1, price: 1 })
      .lean();

    // Nettoyer le numéro WhatsApp pour les liens wa.me (chiffres uniquement)
    const rawPhone = (shop.whatsappNumber || "")
      .replace(/^whatsapp:/, "")
      .replace(/\+/, "")
      .replace(/\D/g, "");

    res.json({
      shop: {
        name: shop.shopName, city: shop.city, whatsappPhone: rawPhone, plan: shop.plan,
        wavePhone: shop.wavePhone || null, orangeMoneyPhone: shop.orangeMoneyPhone || null,
      },
      products,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/products/sync — re-synchroniser tous les produits avec leurs règles
router.post("/sync", auth, async (req, res) => {
  try {
    const count = await syncAllProducts();
    res.json({ success: true, message: `${count} règles synchronisées` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
