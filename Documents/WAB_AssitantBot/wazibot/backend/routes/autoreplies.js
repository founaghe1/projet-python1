const express   = require("express");
const router    = express.Router();
const auth      = require("../middleware/auth");
const AutoReply = require("../models/AutoReply");

router.use(auth);

router.get("/", async (req, res) => {
  try {
    res.json(await AutoReply.find({ owner: req.user._id }).sort({ priority: -1 }));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post("/", async (req, res) => {
  try {
    const { name, keywords, response, priority } = req.body;
    const rule = await AutoReply.create({ owner: req.user._id, name, keywords, response, priority });
    res.status(201).json(rule);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch("/:id", async (req, res) => {
  try {
    const rule = await AutoReply.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      req.body,
      { new: true }
    );
    if (!rule) return res.status(404).json({ error: "Règle introuvable" });
    res.json(rule);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete("/:id", async (req, res) => {
  try {
    const rule = await AutoReply.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
    if (!rule) return res.status(404).json({ error: "Règle introuvable" });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/autoreplies/seed — règles par défaut pour le vendeur connecté
router.post("/seed", async (req, res) => {
  try {
    // Supprimer uniquement les règles génériques de CE vendeur (pas celles liées à des produits)
    await AutoReply.deleteMany({ owner: req.user._id, name: { $not: /^Produit :/ } });

    const shopName = req.user.shopName || process.env.SHOP_NAME || "Notre boutique";

    const owner = req.user._id;
    const defaults = [
      // ── Priorité 1 : Bonjour / accueil ──────────────────────────────────
      {
        owner,
        name: "Bonjour",
        priority: 1,
        keywords: ["bonjour","salut","bonsoir","hello","coucou","salam","hi"],
        response:
          `Bonjour! 😊 Bienvenue chez ${shopName}.\n\n` +
          `Je peux vous aider avec :\n` +
          `• 💰 Les prix et produits\n` +
          `• 📦 Passer une commande\n` +
          `• 🚚 Infos livraison\n` +
          `• 🕐 Nos horaires\n\n` +
          `Que puis-je faire pour vous ?`,
      },

      // ── Priorité 7 : Livraison (ne pas modifier) ────────────────────────
      {
        owner,
        name: "Livraison",
        priority: 7,
        keywords: ["livraison","livrez","livrer","zone","frais livraison","délai","pikine","plateau","parcelles"],
        response:
          `Oui, nous livrons ! 🛵\n\n` +
          `• Plateau / Médina : GRATUIT\n` +
          `• Pikine / Guédiawaye : 500 CFA\n` +
          `• Thiès / Mbour : 1 500 CFA\n\n` +
          `Délai : 2 à 4h dans Dakar 🕐`,
      },

      // ── Priorité 6 : Horaires (ne pas modifier) ─────────────────────────
      {
        owner,
        name: "Horaires",
        priority: 6,
        keywords: ["horaire","ouvert","fermé","disponible","quand","dimanche","heure","fermeture","ouverture"],
        response:
          `🕐 Nos horaires :\n\n` +
          `• Lundi – Samedi : 9h à 19h\n` +
          `• Dimanche : Fermé\n\n` +
          `Livraison disponible de 10h à 18h.\n` +
          `Pour les urgences, WhatsApp reste actif ! 😊`,
      },
    ];

    const rules = await AutoReply.insertMany(defaults);
    res.json({
      message: `${rules.length} règles de base créées (produits conservés)`,
      rules,
      note: "Les règles Prix et Commande sont gérées directement par le bot via le Catalogue — elles n'ont plus besoin d'être des règles statiques.",
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
