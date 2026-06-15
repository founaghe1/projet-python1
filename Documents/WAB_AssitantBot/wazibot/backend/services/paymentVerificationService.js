const axios = require("axios");

const META_URL = "https://graph.facebook.com/v19.0";

// Modèle Groq vision (Llama 4 Scout — supporte les images)
const GROQ_VISION_MODEL = process.env.GROQ_VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct";

// ─── Télécharge l'image en base64 selon l'origine ────────────────────────────
async function fetchImageBase64(screenshotUrl) {
  let buffer;
  let contentType = "image/jpeg";

  if (screenshotUrl.startsWith("meta_image:")) {
    const mediaId = screenshotUrl.replace("meta_image:", "");
    const token   = process.env.WHATSAPP_TOKEN;
    const { data: meta } = await axios.get(`${META_URL}/${mediaId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const resp = await axios.get(meta.url, {
      headers:      { Authorization: `Bearer ${token}`, "User-Agent": "WaziBot/1.0" },
      responseType: "arraybuffer",
      timeout:      15000,
    });
    buffer      = resp.data;
    contentType = resp.headers["content-type"] || "image/jpeg";

  } else if (screenshotUrl.includes("fbsbx.com") || screenshotUrl.includes("facebook.com") || screenshotUrl.includes("whatsapp")) {
    // URL Meta CDN (lookaside.fbsbx.com) — nécessite le token WhatsApp
    const token = process.env.WHATSAPP_TOKEN;
    const resp  = await axios.get(screenshotUrl, {
      headers:      token ? { Authorization: `Bearer ${token}`, "User-Agent": "WaziBot/1.0" } : {},
      responseType: "arraybuffer",
      timeout:      15000,
    });
    buffer      = resp.data;
    contentType = resp.headers["content-type"] || "image/jpeg";

  } else {
    const resp = await axios.get(screenshotUrl, { responseType: "arraybuffer", timeout: 15000 });
    buffer      = resp.data;
    contentType = resp.headers["content-type"] || "image/jpeg";
  }

  return { base64: Buffer.from(buffer).toString("base64"), contentType };
}

const VISION_PROMPT =
  `Analyse cette capture d'écran de paiement mobile (Wave, Orange Money ou autre service).\n` +
  `Extrais UNIQUEMENT ces informations en JSON strict, sans texte autour :\n` +
  `{\n` +
  `  "amount":    <montant payé en nombre entier CFA, ex: 25000>,\n` +
  `  "date":      <date au format YYYY-MM-DD, ex: "2026-02-12">,\n` +
  `  "time":      <heure locale au format HH:MM, ex: "15:45">,\n` +
  `  "status":    <"success" si paiement réussi/confirmé/envoyé, "failed" si échoué/annulé/refusé>,\n` +
  `  "method":    <"wave" ou "orange_money" ou "autre">,\n` +
  `  "recipient": <numéro de téléphone du destinataire tel qu'affiché sur la capture, ex: "77 123 45 67", ou null si absent>,\n` +
  `  "ref":       <identifiant ou référence unique de la transaction si visible, ex: "TXN-ABC123", ou null si absent>\n` +
  `}\n` +
  `Si un champ est illisible ou absent, mets null. Réponds UNIQUEMENT avec le JSON.`;

// Normalise un numéro vers ses 9 derniers chiffres pour comparaison
function normalizePhoneDigits(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : null;
}

// ─── Extraction via Groq vision (Llama 4 Scout) — prioritaire ────────────────
async function extractWithGroq(base64, contentType) {
  const { getGroq } = require("./aiService");
  const groq = getGroq();
  if (!groq) throw new Error("Groq non configuré");

  const resp = await groq.chat.completions.create({
    model:       GROQ_VISION_MODEL,
    temperature: 0,
    max_tokens:  200,
    messages:    [{
      role:    "user",
      content: [
        { type: "text",      text: VISION_PROMPT },
        { type: "image_url", image_url: { url: `data:${contentType};base64,${base64}` } },
      ],
    }],
  });

  const raw = (resp.choices[0]?.message?.content || "").trim().replace(/```json|```/g, "");
  return JSON.parse(raw);
}

// ─── Extraction via OpenAI GPT-4o — fallback ─────────────────────────────────
async function extractWithOpenAI(base64, contentType) {
  const { getOpenAI } = require("./aiService");
  const openai = getOpenAI();
  if (!openai) throw new Error("OpenAI non configuré");

  const resp = await openai.chat.completions.create({
    model:       process.env.OPENAI_MODEL || "gpt-4o",
    temperature: 0,
    max_tokens:  200,
    messages:    [{
      role:    "user",
      content: [
        { type: "text",      text: VISION_PROMPT },
        { type: "image_url", image_url: { url: `data:${contentType};base64,${base64}`, detail: "high" } },
      ],
    }],
  });

  const raw = (resp.choices[0]?.message?.content || "").trim().replace(/```json|```/g, "");
  return JSON.parse(raw);
}

// ─── Point d'entrée principal ─────────────────────────────────────────────────
// Retourne { valid: true|false|null, reason, extracted }
//   null  → impossible à déterminer (image illisible, pas d'IA dispo)
//   true  → paiement validé
//   false → paiement rejeté (raison précisée)
// vendorPhones = { wave: "77XXXXXXX", orangeMoney: "77XXXXXXX" }
async function verifyPaymentScreenshot(screenshotUrl, order, vendorPhones = {}) {
  let imageData;
  try {
    imageData = await fetchImageBase64(screenshotUrl);
  } catch (err) {
    console.error("❌ Vision fetch image:", err.message);
    return { valid: null, reason: "image_fetch_failed", extracted: null };
  }

  const { base64, contentType } = imageData;

  let extracted;
  try {
    extracted = await extractWithGroq(base64, contentType);
    console.log(`🔍 Vision Groq OK:`, JSON.stringify(extracted));
  } catch (groqErr) {
    console.warn(`⚠️ Groq vision échoué (${groqErr.message}), essai OpenAI...`);
    try {
      extracted = await extractWithOpenAI(base64, contentType);
      console.log(`🔍 Vision OpenAI OK:`, JSON.stringify(extracted));
    } catch (oaiErr) {
      console.error(`❌ Vision extraction échouée:`, oaiErr.message);
      return { valid: null, reason: "extraction_failed", extracted: null };
    }
  }

  if (!extracted) return { valid: null, reason: "parse_error", extracted: null };

  return _validate(extracted, order, vendorPhones);
}

// ─── Logique de validation commune ───────────────────────────────────────────
function _validate(extracted, order, vendorPhones = {}) {
  const orderTotal = order.totalAmount || 0;
  const orderDate  = new Date(order.createdAt);

  // 1. Statut
  if (extracted.status !== "success") {
    return { valid: false, reason: "payment_failed", extracted };
  }

  // 2. Montant (tolérance 5 CFA)
  if (extracted.amount === null || extracted.amount === undefined ||
      Math.abs(extracted.amount - orderTotal) > 5) {
    return { valid: false, reason: `amount_mismatch:${extracted.amount}:${orderTotal}`, extracted };
  }

  // 3. Date (paiement postérieur à la commande et dans les 48h)
  let paymentDate = null;
  if (extracted.date) {
    paymentDate = new Date(`${extracted.date}T${extracted.time || "00:00"}:00`);
  }
  if (!paymentDate || paymentDate < orderDate || (paymentDate - orderDate) >= 48 * 3600 * 1000) {
    return { valid: false, reason: "date_invalid", extracted };
  }

  // 4. Destinataire — vérifie que l'argent est allé au bon numéro vendeur
  const { method } = extracted; // "wave" | "orange_money" | "autre"
  const vendorPhone = method === "wave"         ? vendorPhones.wave
                    : method === "orange_money" ? vendorPhones.orangeMoney
                    : null;

  if (vendorPhone) {
    const vendorNorm    = normalizePhoneDigits(vendorPhone);
    const recipientNorm = normalizePhoneDigits(extracted.recipient);

    if (recipientNorm === null) {
      // Destinataire illisible alors que le vendeur a un numéro configuré → non vérifiable
      return { valid: null, reason: "recipient_unreadable", extracted };
    }
    if (vendorNorm && recipientNorm !== vendorNorm) {
      // L'argent est allé à quelqu'un d'autre → fraude détectée
      console.warn(`🚨 Fraude détectée : destinataire ${extracted.recipient} ≠ vendeur ${vendorPhone}`);
      return { valid: false, reason: `wrong_recipient:${extracted.recipient}`, extracted };
    }
  }

  return { valid: true, reason: null, extracted };
}

// ─── Vérifie un buffer image (upload direct) ─────────────────────────────────
async function verifyPaymentBuffer(buffer, contentType, order, vendorPhones = {}) {
  const base64 = Buffer.from(buffer).toString("base64");
  const ct     = contentType || "image/jpeg";

  let extracted;
  try {
    extracted = await extractWithGroq(base64, ct);
    console.log(`🔍 Vision Groq (buffer) OK:`, JSON.stringify(extracted));
  } catch (groqErr) {
    console.warn(`⚠️ Groq vision (buffer) échoué (${groqErr.message}), essai OpenAI...`);
    try {
      extracted = await extractWithOpenAI(base64, ct);
      console.log(`🔍 Vision OpenAI (buffer) OK:`, JSON.stringify(extracted));
    } catch (oaiErr) {
      console.error(`❌ Vision extraction (buffer) échouée:`, oaiErr.message);
      return { valid: null, reason: "extraction_failed", extracted: null };
    }
  }

  if (!extracted) return { valid: null, reason: "parse_error", extracted: null };
  return _validate(extracted, order, vendorPhones);
}

module.exports = { verifyPaymentScreenshot, verifyPaymentBuffer };
