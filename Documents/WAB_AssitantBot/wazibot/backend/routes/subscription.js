const express = require("express");
const router  = express.Router();
const axios   = require("axios");
const multer  = require("multer");
const auth    = require("../middleware/auth");
const User    = require("../models/User");
const socket  = require("../services/socketService");
const { clearShopCache } = require("../services/botService");
const { verifyPaymentBuffer } = require("../services/paymentVerificationService");
const SubPaymentLog = require("../models/SubPaymentLog");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) cb(null, true);
    else cb(new Error("Seules les images sont acceptées"));
  },
});

const PLANS = {
  starter: { name:"Starter", price:14500, messages:2000,   months:1 },
  pro:     { name:"Pro",     price:24500, messages:999999, months:1 },
};

// POST /api/subscription/checkout — créer une session PayDunya
router.post("/checkout", auth, async (req, res) => {
  try {
    const { plan, months: rawMonths } = req.body;
    if (!PLANS[plan]) return res.status(400).json({ error:"Plan invalide" });
    const p      = PLANS[plan];
    const months = rawMonths === 10 ? 10 : 1;           // 1 mois ou 10 mois (annuel)
    const total  = p.price * months;
    const label  = months === 10 ? `${p.name} Annuel (-2 mois offerts)` : `WaziBot ${p.name}`;
    const mode   = process.env.PAYDUNYA_MODE || "test";
    const base   = mode === "live"
      ? "https://app.paydunya.com/api/v1"
      : "https://app.paydunya.com/sandbox-api/v1";
    const backendUrl = process.env.BACKEND_URL || "http://localhost:4000";
    const ref = `SUB-${req.user._id.toString().slice(-6).toUpperCase()}-${plan.toUpperCase()}`;

    const resp = await axios.post(`${base}/checkout-invoice/create`, {
      invoice: { total_amount: total, description: label },
      store:   { name:"WaziBot SaaS", tagline:"Gestion WhatsApp", postal_address:"Dakar" },
      actions: {
        cancel_url:   `${backendUrl}/api/subscription/cancel`,
        return_url:   `${backendUrl}/api/subscription/success?ref=${ref}`,
        callback_url: `${backendUrl}/api/subscription/callback`,
      },
      custom_data: { ref, userId: req.user._id.toString(), plan, months },
    }, {
      headers: {
        "Content-Type":"application/json",
        "PAYDUNYA-MASTER-KEY":  process.env.PAYDUNYA_MASTER_KEY,
        "PAYDUNYA-PRIVATE-KEY": process.env.PAYDUNYA_PRIVATE_KEY,
        "PAYDUNYA-TOKEN":       process.env.PAYDUNYA_TOKEN,
        "PAYDUNYA-PUBLIC-KEY":  process.env.PAYDUNYA_PUBLIC_KEY,
      },
    });

    if (resp.data.response_code !== "00")
      return res.status(500).json({ error: resp.data.response_text });

    const { token, response_text: responseText } = resp.data;
    const cbBase = mode === "live"
      ? "https://app.paydunya.com/checkout/invoice"
      : "https://app.paydunya.com/sandbox-checkout/invoice";
    const paymentUrl = responseText?.startsWith("http")
      ? responseText : `${cbBase}/${token}`;

    res.json({ paymentUrl, ref, plan: p, mode });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/subscription/callback — PayDunya confirme → upgrade automatique
router.post("/callback", async (req, res) => {
  try {
    res.status(200).json({ ok: true });

    console.log("[SUB CALLBACK] Payload brut:", JSON.stringify(req.body));

    // PayDunya envoie les données en form-encoded avec bracket notation :
    // "data[custom_data][userId]", "data[status]", etc.
    // On lit d'abord le format imbriqué (si extended:true), sinon les clés plates.
    const b = req.body;
    const userId   = b.data?.custom_data?.userId   ?? b["data[custom_data][userId]"];
    const plan     = b.data?.custom_data?.plan      ?? b["data[custom_data][plan]"];
    const months   = b.data?.custom_data?.months    ?? b["data[custom_data][months]"];
    const status   = (b.data?.status               ?? b["data[status]"] ?? "").toLowerCase();
    const respCode = b.data?.response_code          ?? b["data[response_code]"];

    if (!userId || !plan) {
      console.log("[SUB CALLBACK] userId ou plan manquant:", { userId, plan });
      return;
    }

    const p = PLANS[plan];
    if (!p) {
      console.log("[SUB CALLBACK] Plan inconnu:", plan);
      return;
    }

    const isConfirmed = status === "completed" || respCode === "00";
    if (!isConfirmed) {
      console.log(`[SUB CALLBACK] Non confirmé — status: "${status}", response_code: "${respCode}"`);
      return;
    }

    const now = new Date();
    const expires = new Date(now);
    expires.setMonth(expires.getMonth() + parseInt(months || 1));

    const u = await User.findByIdAndUpdate(
      userId,
      { plan, planStartedAt: now, planExpiresAt: expires, isActive: true, trialEndsAt: null },
      { new: true }
    );

    if (u) {
      clearShopCache(userId);
      console.log(`✅ [SUB] Plan upgradé: ${u.shopName} → ${plan} (expire: ${expires.toISOString()})`);
      socket.emit("admin:plan_updated", { userId, shopName: u.shopName, plan, expires, paidAt: now });
    } else {
      console.log(`[SUB CALLBACK] Aucun utilisateur trouvé pour userId: "${userId}"`);
    }
  } catch (e) {
    console.error("[SUB CALLBACK] Erreur:", e.message, e.stack);
  }
});

// GET succès
router.get("/success", (req, res) => {
  res.send(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Confirmé</title>
<style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f0faf5}
.c{background:#fff;border-radius:16px;padding:48px 40px;text-align:center;max-width:400px;box-shadow:0 4px 24px rgba(0,0,0,.08)}
h1{color:#0a4d30;margin:0 0 12px}p{color:#555;font-size:14px;margin:0 0 24px}
a{display:inline-block;padding:12px 28px;background:#25D366;color:#fff;text-decoration:none;border-radius:9px;font-weight:600}</style>
</head><body><div class="c"><div style="font-size:52px;margin-bottom:16px">🎉</div>
<h1>Abonnement activé !</h1>
<p>Votre plan a été mis à jour automatiquement.<br>Retournez sur le dashboard pour en profiter.</p>
<a href="http://localhost:3000/overview">Retour au dashboard →</a></div></body></html>`);
});

// GET annulation
router.get("/cancel", (req, res) => {
  res.send(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Annulé</title>
<style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#fff5f5}
.c{background:#fff;border-radius:16px;padding:48px 40px;text-align:center;max-width:400px;box-shadow:0 4px 24px rgba(0,0,0,.08)}
h1{color:#c0392b;margin:0 0 12px}p{color:#555;font-size:14px;margin:0 0 24px}
a{display:inline-block;padding:12px 28px;background:#0a4d30;color:#fff;text-decoration:none;border-radius:9px;font-weight:600}</style>
</head><body><div class="c"><div style="font-size:52px;margin-bottom:16px">😕</div>
<h1>Paiement annulé</h1>
<p>Votre plan n'a pas été modifié.</p>
<a href="http://localhost:3000/subscription">Retour aux plans</a></div></body></html>`);
});

router.get("/plans", (req, res) => {
  res.json(Object.entries(PLANS).map(([k,v]) => ({ key:k, ...v })));
});

// POST /api/subscription/trial — essai Pro 7 jours (une seule fois par compte)
router.post("/trial", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ error: "Utilisateur introuvable" });

    if (user.trialUsed) {
      return res.status(403).json({ error: "Vous avez déjà utilisé votre essai gratuit." });
    }
    if (user.plan === "pro" && !user.isTrialActive()) {
      return res.status(400).json({ error: "Vous êtes déjà sur le plan Pro." });
    }

    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + 7);

    const updated = await User.findByIdAndUpdate(
      user._id,
      { plan: "pro", trialEndsAt, trialUsed: true },
      { new: true }
    ).select("-password");

    clearShopCache(user._id.toString());
    socket.emit("admin:plan_updated", {
      userId: user._id,
      shopName: user.shopName,
      plan: "pro",
      trialEndsAt,
      isTrial: true,
    });

    res.json({ success: true, trialEndsAt, user: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/subscription/features — public, pour la page Abonnement vendeur
router.get("/features", async (req, res) => {
  try {
    const Settings = require("../models/Settings");
    const doc = await Settings.findOne({ key: "plan_features" });
    res.json(doc?.value || null);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/subscription/payment-info — numéros Wave/OM admin pour paiement abonnement
router.get("/payment-info", auth, async (req, res) => {
  try {
    const Settings = require("../models/Settings");
    const doc = await Settings.findOne({ key: "payment_numbers" });
    const v   = doc?.value || {};
    res.json({
      wave:        v.wave        || null,
      orangeMoney: v.orangeMoney || null,
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/subscription/pay-screenshot — activation plan via capture Wave/OM
router.post("/pay-screenshot", auth, upload.single("screenshot"), async (req, res) => {
  try {
    const { plan, months: rawMonths } = req.body;
    if (!PLANS[plan]) return res.status(400).json({ error: "Plan invalide" });
    if (!req.file)    return res.status(400).json({ error: "Capture d'écran manquante" });

    const p      = PLANS[plan];
    const months = rawMonths === "10" ? 10 : 1;
    const total  = p.price * months;

    // Fenêtre de 24h : tout paiement dans les dernières 24h est accepté
    const mockOrder = {
      totalAmount: total,
      createdAt:   new Date(Date.now() - 24 * 60 * 60 * 1000),
    };

    // Numéros Wave/OM admin pour la vérification du destinataire
    const Settings = require("../models/Settings");
    const payDoc = await Settings.findOne({ key: "payment_numbers" }).lean();
    const vendorPhones = {
      wave:        payDoc?.value?.wave        || null,
      orangeMoney: payDoc?.value?.orangeMoney || null,
    };

    const result = await verifyPaymentBuffer(req.file.buffer, req.file.mimetype, mockOrder, vendorPhones);

    const vendor = await User.findById(req.user._id).select("shopName email").lean();
    const logBase = {
      vendorId:    req.user._id,
      shopName:    vendor?.shopName || "—",
      email:       vendor?.email    || "—",
      plan,
      months,
      totalAmount: total,
      reason:      result.reason || null,
      extracted:   result.extracted || null,
    };

    // ── Cas : IA incapable de lire l'image ──────────────────────────────────
    if (result.valid === null) {
      let msg = "Impossible de vérifier la capture. Vérifiez la qualité de l'image.";
      if (result.reason === "recipient_unreadable") {
        msg = "Le numéro du destinataire est illisible sur la capture. Assurez-vous que le numéro de réception est bien visible et renvoyez une capture plus nette.";
      }
      const log = await SubPaymentLog.create({ ...logBase, status: "unverifiable" });
      socket.emit("admin:sub_screenshot", { ...logBase, _id: log._id, status: "unverifiable" });
      return res.status(422).json({ error: msg, reason: result.reason });
    }

    // ── Cas : capture invalide ────────────────────────────────────────────
    if (!result.valid) {
      let msg = "Capture de paiement invalide.";
      if (result.reason?.startsWith("amount_mismatch")) {
        const [, captured, expected] = result.reason.split(":");
        msg = `Montant incorrect : ${Number(captured).toLocaleString("fr-FR")} CFA capturé, ${Number(expected).toLocaleString("fr-FR")} CFA attendu.`;
      } else if (result.reason === "payment_failed") {
        msg = "Le paiement semble avoir échoué ou été annulé.";
      } else if (result.reason === "date_invalid") {
        msg = "La date du paiement est trop ancienne (plus de 24h).";
      } else if (result.reason?.startsWith("wrong_recipient")) {
        const dest = result.reason.split(":")[1] || "inconnu";
        msg = `Le paiement a été envoyé au numéro ${dest} et non à notre numéro de paiement WaziBot. Assurez-vous d'envoyer au bon numéro et renvoyez la capture.`;
      }
      const log = await SubPaymentLog.create({ ...logBase, status: "rejected" });
      socket.emit("admin:sub_screenshot", { ...logBase, _id: log._id, status: "rejected" });
      return res.status(400).json({ error: msg, reason: result.reason, extracted: result.extracted });
    }

    // ── Cas : capture valide → activer le plan ────────────────────────────
    const now     = new Date();
    const expires = new Date(now);
    expires.setMonth(expires.getMonth() + months);

    const u = await User.findByIdAndUpdate(
      req.user._id,
      { plan, planStartedAt: now, planExpiresAt: expires, isActive: true, trialEndsAt: null },
      { new: true }
    );

    clearShopCache(req.user._id.toString());

    const log = await SubPaymentLog.create({ ...logBase, status: "approved", activatedBy: "auto", activatedAt: now });
    socket.emit("admin:sub_screenshot", { ...logBase, _id: log._id, status: "approved", activatedAt: now });
    socket.emit("admin:plan_updated", {
      userId: req.user._id, shopName: u.shopName, plan, expires, paidAt: now,
      paymentMethod: result.extracted?.method || "wave_om",
    });

    console.log(`✅ [SUB-CAPTURE] Plan activé: ${u.shopName} → ${plan} via capture (${result.extracted?.amount} CFA)`);

    res.json({ success: true, plan, planLabel: p.name, expires, extracted: result.extracted });
  } catch (err) {
    console.error("[SUB-CAPTURE] Erreur:", err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
