const express = require("express");
const router  = express.Router();
const jwt     = require("jsonwebtoken");
const User    = require("../models/User");
const auth    = require("../middleware/auth");
const { clearShopCache } = require("../services/botService");

function signToken(id) {
  return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "30d" });
}

// ── Normalisation du numéro de téléphone ──────────────────────────────────────
// Entrée : "701234567" | "+221701234567" | "00221701234567" | "221701234567"
// Sortie : "221701234567"
function normalizePhone(raw) {
  if (!raw) return null;
  let d = String(raw).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  // Sénégal : 9 chiffres commençant par 7 ou 3 → ajouter 221
  if (d.length === 9 && /^[37]/.test(d)) d = "221" + d;
  return d;
}

// ── Stockage OTP en mémoire (10 min TTL) ─────────────────────────────────────
const _otpStore = new Map();

function storeOTP(key, code) {
  _otpStore.set(key, { code, expiry: Date.now() + 10 * 60 * 1000 });
}

function verifyOTP(key, input) {
  const entry = _otpStore.get(key);
  if (!entry) return false;
  if (Date.now() > entry.expiry) { _otpStore.delete(key); return false; }
  if (entry.code !== String(input).trim()) return false;
  _otpStore.delete(key);
  return true;
}

function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// ── Payload utilisateur renvoyé au client ─────────────────────────────────────
function userPayload(user) {
  return {
    id:               user._id,
    shopName:         user.shopName,
    ownerName:        user.ownerName,
    email:            user.email,
    phone:            user.phone,
    role:             user.role,
    plan:             user.plan,
    isActive:         user.isActive,
    msgUsedThisMonth: user.msgUsedThisMonth,
    msgLimit:         user.msgLimit(),
    whatsappNumber:   user.whatsappNumber,
    whatsappMode:     user.whatsappMode,
  };
}

// POST /api/auth/send-otp — vérifie le numéro + email et envoie le code par email
router.post("/send-otp", async (req, res) => {
  try {
    const { phone, email } = req.body;
    if (!phone || !email) return res.status(400).json({ error: "Numéro et email requis" });

    const normPhone = normalizePhone(phone);
    if (!normPhone || normPhone.length < 9)
      return res.status(400).json({ error: "Numéro invalide" });

    const emailLc = email.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLc))
      return res.status(400).json({ error: "Email invalide" });

    const [phoneTaken, emailTaken] = await Promise.all([
      User.findOne({ phone: normPhone }),
      User.findOne({ email: emailLc }),
    ]);
    if (phoneTaken) return res.status(409).json({ error: "Ce numéro est déjà utilisé" });
    if (emailTaken) return res.status(409).json({ error: "Cet email est déjà utilisé" });

    const code = generateOTP();
    storeOTP(normPhone, code);

    const { sendOTPEmail } = require("../services/emailService");
    await sendOTPEmail(emailLc, code, "verify");

    const devCode = process.env.NODE_ENV !== "production" ? code : undefined;
    res.json({ ok: true, maskedEmail: emailLc.replace(/^(.{2}).*@/, "$1***@"), ...(devCode && { devCode }) });
  } catch (err) {
    console.error("[send-otp] Erreur:", err.message);
    res.status(500).json({ error: "Impossible d'envoyer l'email de vérification" });
  }
});

// POST /api/auth/register — crée le compte après vérification OTP email
router.post("/register", async (req, res) => {
  try {
    const { shopName, ownerName, city, phone, email, password, otp } = req.body;
    if (!shopName || !ownerName || !phone || !email || !password || !otp)
      return res.status(400).json({ error: "Tous les champs sont requis" });

    const normPhone = normalizePhone(phone);
    const emailLc   = email.toLowerCase().trim();

    if (!verifyOTP(normPhone, otp))
      return res.status(400).json({ error: "Code invalide ou expiré" });

    const [phoneTaken, emailTaken] = await Promise.all([
      User.findOne({ phone: normPhone }),
      User.findOne({ email: emailLc }),
    ]);
    if (phoneTaken) return res.status(409).json({ error: "Ce numéro est déjà utilisé" });
    if (emailTaken) return res.status(409).json({ error: "Cet email est déjà utilisé" });

    const user = await User.create({
      shopName, ownerName, city: city || "Dakar",
      phone: normPhone, email: emailLc, password, phoneVerified: true,
    });
    const token = signToken(user._id);
    res.status(201).json({ token, user: userPayload(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/login — connexion par téléphone ou email (email = fallback superadmin)
router.post("/login", async (req, res) => {
  try {
    const { phone, email, password } = req.body;
    if (!password || (!phone && !email))
      return res.status(400).json({ error: "Numéro et mot de passe requis" });

    let user;
    if (phone) {
      const normPhone = normalizePhone(phone);
      user = await User.findOne({ phone: normPhone });
    } else {
      user = await User.findOne({ email: email.toLowerCase() });
    }

    if (!user || !(await user.comparePassword(password)))
      return res.status(401).json({ error: "Identifiants incorrects" });

    const token = signToken(user._id);
    res.json({ token, user: userPayload(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/forgot-password — envoie un code de réinitialisation par email
router.post("/forgot-password", async (req, res) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ error: "Numéro requis" });

    const normPhone = normalizePhone(phone);
    const user = await User.findOne({ phone: normPhone });
    // Réponse générique pour ne pas révéler si le compte existe
    if (!user || !user.email) return res.json({ ok: true, maskedEmail: null });

    const code = generateOTP();
    storeOTP(`reset_${normPhone}`, code);

    const { sendOTPEmail, maskEmail } = require("../services/emailService");
    await sendOTPEmail(user.email, code, "reset");

    const devCode = process.env.NODE_ENV !== "production" ? code : undefined;
    res.json({ ok: true, maskedEmail: maskEmail(user.email), ...(devCode && { devCode }) });
  } catch (err) {
    console.error("[forgot-password] Erreur:", err.message);
    res.status(500).json({ error: "Impossible d'envoyer l'email" });
  }
});

// POST /api/auth/reset-password — réinitialise le mot de passe avec le code OTP
router.post("/reset-password", async (req, res) => {
  try {
    const { phone, otp, newPassword } = req.body;
    if (!phone || !otp || !newPassword)
      return res.status(400).json({ error: "Tous les champs sont requis" });
    if (newPassword.length < 6)
      return res.status(400).json({ error: "Le mot de passe doit contenir au moins 6 caractères" });

    const normPhone = normalizePhone(phone);
    if (!verifyOTP(`reset_${normPhone}`, otp))
      return res.status(400).json({ error: "Code invalide ou expiré" });

    const user = await User.findOne({ phone: normPhone });
    if (!user) return res.status(404).json({ error: "Compte introuvable" });

    user.password = newPassword;
    await user.save();

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/auth/me — profil courant (metaAccessToken jamais exposé)
router.get("/me", auth, async (req, res) => {
  const obj = req.user.toObject();
  delete obj.metaAccessToken; // credential sensible, jamais renvoyé au frontend
  res.json({
    ...obj,
    msgLimit:     req.user.msgLimit(),
    hasMetaConfig: !!(req.user.metaPhoneNumberId && req.user.metaAccessToken),
  });
});

// GET /api/auth/shop-link — lien WhatsApp deep link de la boutique
router.get("/shop-link", auth, async (req, res) => {
  try {
    const { user } = req;

    // Générer le shopCode si absent (vendeurs créés avant cette fonctionnalité)
    if (!user.shopCode && user.role !== "superadmin") {
      user.shopCode = Math.random().toString(36).slice(2, 8).toUpperCase();
      await user.save();
    }

    const { shopCode } = user;
    // Priorité : numéro WhatsApp propre du vendeur > variable d'env globale
    const ownPhone = user.whatsappNumber ? user.whatsappNumber.replace(/[^0-9]/g, "") : null;
    const waPhone  = ownPhone
      || process.env.WHATSAPP_DISPLAY_NUMBER
      || "";

    const phoneClean = waPhone.replace(/[^0-9]/g, "");
    const startText  = encodeURIComponent(`START_${shopCode}`);
    const waLink     = phoneClean
      ? `https://wa.me/${phoneClean}?text=${startText}`
      : null;

    res.json({
      shopCode,
      waLink,
      startMessage: `START_${shopCode}`,
      instructions: waLink
        ? `Partagez ce lien avec vos clients. En cliquant dessus, WhatsApp s'ouvre directement avec votre code boutique prêt à envoyer.`
        : `Configurez WHATSAPP_DISPLAY_NUMBER dans votre .env pour générer le lien automatiquement.`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/auth/me — mise à jour profil
router.patch("/me", auth, async (req, res) => {
  try {
    const allowed = [
      "shopName","ownerName","phone","city",
      "whatsappNumber","whatsappMode","wavePhone","orangeMoneyPhone",
      // Credentials Meta par boutique (Pro/Starter)
      "metaPhoneNumberId","metaAccessToken",
    ];
    const updates = {};
    allowed.forEach((k) => { if (req.body[k] !== undefined) updates[k] = req.body[k]; });
    const user = await User.findByIdAndUpdate(req.user._id, updates, { new: true }).select("-password -metaAccessToken");
    // Invalider le cache boutique si les credentials Meta ont changé
    if (updates.metaPhoneNumberId !== undefined || updates.metaAccessToken !== undefined) {
      clearShopCache(req.user._id);
    }
    // hasMetaConfig : phone_number_id présent + token présent (nouveau ou ancien)
    const tokenPresent = updates.metaAccessToken !== undefined
      ? !!updates.metaAccessToken
      : !!req.user.metaAccessToken;
    res.json({ ...user.toObject(), hasMetaConfig: !!(user.metaPhoneNumberId && tokenPresent) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/auth/ai-settings — lire les paramètres IA (Pro)
router.get("/ai-settings", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("plan aiSettings").lean();
    if (!user) return res.status(404).json({ error: "Utilisateur introuvable" });
    if (user.plan !== "pro") return res.status(403).json({ error: "Réservé au plan Pro" });
    res.json(user.aiSettings || {});
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PUT /api/auth/ai-settings — sauvegarder les paramètres IA (Pro)
router.put("/ai-settings", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("plan").lean();
    if (!user) return res.status(404).json({ error: "Utilisateur introuvable" });
    if (user.plan !== "pro") return res.status(403).json({ error: "Réservé au plan Pro" });

    const { model, temperature, tone } = req.body;
    const MODELS = ["auto", "qwen", "llama"];
    const TONES  = ["chaleureux", "professionnel", "decontracte", "formel"];

    const updates = {};
    if (model       && MODELS.includes(model))                                        updates["aiSettings.model"]       = model;
    if (tone        && TONES.includes(tone))                                           updates["aiSettings.tone"]        = tone;
    if (temperature !== undefined && temperature >= 0.1 && temperature <= 1.0)         updates["aiSettings.temperature"] = Number(temperature);

    const updated = await User.findByIdAndUpdate(req.user._id, { $set: updates }, { new: true }).select("aiSettings");
    clearShopCache(req.user._id);
    res.json(updated.aiSettings);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

const LIVREUR_LIMITS = { free: 0, starter: 1, pro: 3 };

// POST /api/auth/livreurs — ajouter un livreur
router.post("/livreurs", auth, async (req, res) => {
  try {
    const { name, phone, pin } = req.body;
    if (!name?.trim() || !pin?.trim()) return res.status(400).json({ error: "Nom et PIN requis" });
    if (!/^\d{4}$/.test(pin.trim()))    return res.status(400).json({ error: "Le PIN doit contenir 4 chiffres" });

    const user  = await User.findById(req.user._id);
    const limit = LIVREUR_LIMITS[user.plan] ?? 0;
    if (limit === 0)                    return res.status(403).json({ error: "Fonctionnalité réservée aux plans Starter et Pro" });
    if (user.livreurs.length >= limit)  return res.status(400).json({ error: `Limite atteinte (${limit} livreur${limit > 1 ? "s" : ""} max sur votre plan)` });

    const pinUsed = user.livreurs.some((l) => l.pin === pin.trim());
    if (pinUsed) return res.status(400).json({ error: "Ce PIN est déjà utilisé par un autre livreur" });

    user.livreurs.push({ name: name.trim(), phone: (phone || "").trim(), pin: pin.trim() });
    await user.save();
    clearShopCache(user._id);
    res.json({ livreurs: user.livreurs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/auth/livreurs/:livreurId — modifier un livreur
router.patch("/livreurs/:livreurId", auth, async (req, res) => {
  try {
    const { name, phone, pin } = req.body;
    const user    = await User.findById(req.user._id);
    const livreur = user.livreurs.id(req.params.livreurId);
    if (!livreur) return res.status(404).json({ error: "Livreur introuvable" });

    if (pin !== undefined) {
      if (!/^\d{4}$/.test(pin.trim())) return res.status(400).json({ error: "Le PIN doit contenir 4 chiffres" });
      const pinUsed = user.livreurs.some((l) => l._id.toString() !== req.params.livreurId && l.pin === pin.trim());
      if (pinUsed) return res.status(400).json({ error: "Ce PIN est déjà utilisé" });
      livreur.pin = pin.trim();
    }
    if (name  !== undefined) livreur.name  = name.trim();
    if (phone !== undefined) livreur.phone = phone.trim();

    await user.save();
    clearShopCache(user._id);
    res.json({ livreurs: user.livreurs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/auth/livreurs/:livreurId — supprimer un livreur
router.delete("/livreurs/:livreurId", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    user.livreurs = user.livreurs.filter((l) => l._id.toString() !== req.params.livreurId);
    await user.save();
    clearShopCache(user._id);
    res.json({ livreurs: user.livreurs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
