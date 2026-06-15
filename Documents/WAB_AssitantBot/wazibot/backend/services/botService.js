const AutoReply = require("../models/AutoReply");
const Message   = require("../models/Message");
const Client    = require("../models/Client");
const Order     = require("../models/Order");
const Product   = require("../models/Product");
const User                   = require("../models/User");
const { PLAN_LIMITS }        = require("../models/User");
const socket    = require("./socketService");
const { generateBotResponse, addToHistory, classifyImageIntent } = require("./aiService");

// ─────────────────────────────────────────────────────────────────────────────
// ÉTAT DES CONVERSATIONS
// Stocké en mémoire (redémarrage = reset, suffisant pour MVP)
// Structure : { [phone]: { step, data... } }
//
// Steps possibles :
//   "awaiting_product_quantity"   → bot attend "quel produit + qté ?"
//   "awaiting_order_details"      → bot attend nom / adresse / paiement
//   "awaiting_order_info"         → (legacy) bot attend infos commande
//   "awaiting_cancel_confirm"     → bot attend OUI/NON pour annulation
// ─────────────────────────────────────────────────────────────────────────────
const convState = {};

// ─── Anti-doublon : ignore les messages identiques dans une fenêtre de 15s ───
const _processedMsgs = new Map();
function isDuplicate(from, body) {
  const key = `${from}:${body.trim().slice(0, 80)}`;
  const now = Date.now();
  for (const [k, t] of _processedMsgs) { if (now - t > 15000) _processedMsgs.delete(k); }
  if (_processedMsgs.has(key)) return true;
  _processedMsgs.set(key, now);
  return false;
}

// ─── Anti-spam : rate-limit par numéro + détection flood ─────────────────────
// • Max 5 messages en 10 s → mute 30 s
// • Max 50 messages en 1 h → mute 1 h
// • Verrou de traitement : empêche l'IA de s'appeler en boucle pour le même numéro
const _phoneTimestamps = new Map(); // phone → [timestamps]
const _mutedPhones     = new Map(); // phone → timestamp fin de mute
const _processing      = new Set(); // phones en cours de traitement

function isRateLimited(phone) {
  const now = Date.now();

  const muteUntil = _mutedPhones.get(phone);
  if (muteUntil) {
    if (now < muteUntil) {
      console.log(`🚫 Anti-spam : ${phone} muté encore ${Math.ceil((muteUntil - now) / 1000)}s`);
      return true;
    }
    _mutedPhones.delete(phone);
  }

  const ts = _phoneTimestamps.get(phone) || [];
  const freshTs = ts.filter(t => t > now - 3_600_000);
  freshTs.push(now);
  _phoneTimestamps.set(phone, freshTs);

  if (freshTs.filter(t => t > now - 10_000).length > 5) {
    _mutedPhones.set(phone, now + 30_000);
    console.log(`⚠️ Anti-spam : ${phone} — flood (>5 msgs/10 s) → muté 30 s`);
    return true;
  }

  if (freshTs.length > 50) {
    _mutedPhones.set(phone, now + 3_600_000);
    console.log(`⚠️ Anti-spam : ${phone} — quota horaire (>50/h) → muté 1 h`);
    return true;
  }

  return false;
}

// Détecte les messages abusifs : 10+ caractères identiques consécutifs (aaaa…, 🔥🔥🔥…)
function isFloodMessage(body) {
  if (!body?.trim()) return false;
  return /^(.)\1{9,}$/u.test(body.trim());
}

// Normalise le numéro entrant en format canonique whatsapp:+{digits}
// Meta envoie "221705199672", Twilio envoie "whatsapp:+221705199672"
// Les commandes catalogue sont stockées via normalizePhone() → "whatsapp:+221..."
// Cette normalisation garantit que toutes les requêtes clientPhone: from matchent
function normalizeFrom(raw) {
  if (!raw) return raw;
  const digits = raw.replace(/^whatsapp:/i, "").replace(/^\+/, "").replace(/\D/g, "");
  return `whatsapp:+${digits}`;
}

// Vérifie si la promo est toujours active (isPromo + promoPrice + non expirée)
function isPromoActive(p) {
  if (!p.isPromo || !p.promoPrice) return false;
  if (p.promoEndDate && new Date(p.promoEndDate) < new Date()) return false;
  return true;
}

// Prix effectif selon quantité : gros si qty >= seuil (ou seuil absent), sinon promo, sinon détail
function effectivePrice(p, qty = 1) {
  if (p.hasWholesale && p.wholesalePrice) {
    const minQty = p.wholesaleMinQty || 1;
    if (qty >= minQty) return p.wholesalePrice;
  }
  return isPromoActive(p) ? p.promoPrice : p.price;
}

// Délai aléatoire humain (700 ms – 2 s) avant chaque envoi : anti-ban WhatsApp
function humanDelay() {
  const ms = 700 + Math.floor(Math.random() * 1300);
  return new Promise(r => setTimeout(r, ms));
}

// ─── Cache des infos boutique (5 min TTL) ────────────────────────────────────
const _shopCache = {};
async function getShopInfo(shopId) {
  const now = Date.now();
  const c = _shopCache[shopId];
  if (c && c.exp > now) return c.data;
  const shop = await User.findById(shopId)
    .select("shopName city plan wavePhone orangeMoneyPhone shopCode metaPhoneNumberId metaAccessToken trialEndsAt livreurs aiSettings")
    .lean();
  const data = {
    shopName:          shop?.shopName          || "WaziBot",
    city:              shop?.city              || "Dakar",
    plan:              shop?.plan              || "free",
    wavePhone:         shop?.wavePhone         || null,
    orangeMoneyPhone:  shop?.orangeMoneyPhone  || null,
    shopCode:          shop?.shopCode          || null,
    metaPhoneNumberId: shop?.metaPhoneNumberId || null,
    metaAccessToken:   shop?.metaAccessToken   || null,
    isTrialActive:     shop?.trialEndsAt ? Date.now() < new Date(shop.trialEndsAt).getTime() : false,
    livreurs:          (shop?.livreurs || []).filter((l) => l.phone).map((l) => ({ name: l.name, phone: l.phone })),
    aiSettings:        shop?.aiSettings        || {},
  };
  _shopCache[shopId] = { data, exp: now + 300000 };
  return data;
}

// ─── Envoi WhatsApp ───────────────────────────────────────────────────────────
// Connecte silencieusement un client à une boutique après un envoi sortant.
// Préserve l'état de conversation existant (step, review, etc.).
function _linkClientToShop(phone, shopId) {
  if (!shopId || !phone) return;
  const key = phone.startsWith("whatsapp:") ? phone : `whatsapp:${phone}`;
  convState[key] = { ...(convState[key] || {}), shopId: String(shopId) };
}

async function sendWhatsApp(to, body, shopId = null) {
  const { sendMetaMessage } = require("./metaService");

  let metaCreds = {};
  if (shopId) {
    const cached = _shopCache[String(shopId)];
    const d = cached?.data;
    if (d) {
      const canUseOwnMeta = (d.plan === "starter" || d.plan === "pro") && !d.isTrialActive;
      if (canUseOwnMeta && d.metaPhoneNumberId && d.metaAccessToken) {
        metaCreds = { phoneId: d.metaPhoneNumberId, token: d.metaAccessToken };
      }
    } else {
      const s = await User.findById(shopId).select("plan trialEndsAt metaPhoneNumberId metaAccessToken").lean();
      const trialActive = s?.trialEndsAt ? Date.now() < new Date(s.trialEndsAt).getTime() : false;
      const canUseOwnMeta = s && (s.plan === "starter" || s.plan === "pro") && !trialActive;
      if (canUseOwnMeta && s?.metaPhoneNumberId && s?.metaAccessToken) {
        metaCreds = { phoneId: s.metaPhoneNumberId, token: s.metaAccessToken };
      }
    }
  }

  const usedPhoneId = metaCreds.phoneId || process.env.WHATSAPP_PHONE_ID;
  const result = await sendMetaMessage(to, body, metaCreds);
  await Message.create({ from: usedPhoneId, to, body, direction:"outbound", source:"bot", shopId });
  _linkClientToShop(to, shopId);
  return result;
}

// Envoie un template Meta approuvé — fonctionne même hors fenêtre 24h
async function sendWhatsAppTemplate(to, templateName, params, shopId = null) {
  const { sendMetaTemplate } = require("./metaService");

  let creds = {};
  if (shopId) {
    const cached = _shopCache[String(shopId)];
    const d = cached?.data;
    if (d) {
      const canUseOwn = (d.plan === "starter" || d.plan === "pro") && !d.isTrialActive;
      if (canUseOwn && d.metaPhoneNumberId && d.metaAccessToken) {
        creds = { phoneId: d.metaPhoneNumberId, token: d.metaAccessToken };
      }
    } else {
      const s = await User.findById(shopId).select("plan trialEndsAt metaPhoneNumberId metaAccessToken").lean();
      const trialActive = s?.trialEndsAt ? Date.now() < new Date(s.trialEndsAt).getTime() : false;
      if (s && (s.plan === "starter" || s.plan === "pro") && !trialActive && s.metaPhoneNumberId && s.metaAccessToken) {
        creds = { phoneId: s.metaPhoneNumberId, token: s.metaAccessToken };
      }
    }
  }

  const toF         = to.startsWith("whatsapp:") ? to : `whatsapp:${to}`;
  const usedPhoneId = creds.phoneId || process.env.WHATSAPP_PHONE_ID;

  const result = await sendMetaTemplate(toF, templateName, params, creds);

  await Message.create({
    from:      usedPhoneId,
    to:        toF,
    body:      `[${templateName}] ${params.join(" | ")}`,
    direction: "outbound",
    source:    "template",
    shopId,
  });

  _linkClientToShop(toF, shopId);
  return result;
}

// ─── Fenêtre 24h : vérifie si le client a interagi récemment ─────────────────
async function isWithin24h(phone, shopId = null) {
  const norm  = String(phone).replace(/\D/g, "").slice(-9);
  const since = new Date(Date.now() - 24 * 3600 * 1000);
  const query = { from: { $regex: norm + "$" }, direction: "inbound", createdAt: { $gte: since } };
  if (shopId) query.shopId = shopId;
  const last = await Message.findOne(query).select("_id").lean();
  return !!last;
}

// Envoie un message riche si client dans la fenêtre 24h, sinon un template approuvé
async function sendWhatsAppAuto(to, richBody, templateName, templateParams, shopId = null) {
  const within = await isWithin24h(to, shopId);
  if (within) return sendWhatsApp(to, richBody, shopId);
  return sendWhatsAppTemplate(to, templateName, templateParams, shopId);
}

// ─── Détecteurs de l'intention du message ────────────────────────────────────
function isOrderIntent(body) {
  const t = body.toLowerCase();
  return [
    // Français
    "je prends","commander","je veux commander","je veux acheter",
    "passer une commande","je commande","je voudrais commander","je veux",
    // Wolof : "je veux acheter"
    "dama bougone jend","dama bugone jend","bougone jend","bugone jend",
    "damay jend","dama def jend","bégué naa jënd","beug nah jend","bégué naa",
  ].some(k => t.includes(k));
}

// Intention de commande FORTE (sans "je veux" seul qui est trop ambigu).
// Utilisée pour décider si le bot doit afficher le catalogue ou laisser l'IA répondre.
function isStrongOrderIntent(body) {
  const t = body.toLowerCase();
  return [
    "je prends","commander","je veux commander","je veux acheter",
    "passer une commande","je commande","je voudrais commander",
    "dama bougone jend","dama bugone jend","bougone jend","bugone jend",
    "damay jend","dama def jend","bégué naa jënd","beug nah jend","bégué naa",
  ].some(k => t.includes(k));
}

function isCancelIntent(body) {
  const t = body.toLowerCase();
  return ["annuler","annule","annulation","cancel","je veux pas","plus envie",
          "changer d'avis","ne veux plus","rembours","stop commande"].some(k => t.includes(k));
}

function isDeliveryConfirm(body) {
  const t = body.toLowerCase();
  return ["recu","reçu","livré","livre","bien recu","bien reçu","j'ai recu",
          "jai recu","c bon","c'est bon","arrivé","arrive","je confirme"].some(k => t.includes(k));
}

function isYesReply(body) {
  const t = body.toLowerCase().trim();
  return ["oui","yes","ok","ouais","d'accord","confirme","c bon","valide","yep","bien sûr","avec plaisir","parfait","exactement","allez","go"].some(k => t.includes(k));
}

function isNoReply(body) {
  const t = body.toLowerCase().trim();
  return ["non","no","nope","garde","garder","finalement","annuler pas","laisse tomber","laisse ça","pas la peine","pas besoin","oublie","abandonne"].some(k => t.includes(k));
}

function isReorderIntent(body) {
  const t = body.toLowerCase();
  return ["relancer","relance ma commande","reprendre ma commande","reprends ma commande",
          "réactiver","reactiver","recommander","re-commander","passer à nouveau","passer de nouveau"].some(k => t.includes(k));
}

function isModifyOrderIntent(body) {
  const t = body.toLowerCase();
  // Correspondance par liste de phrases
  const byPhrase = [
    "modifier ma commande","modifier la commande","changer ma commande","changer la commande",
    "modifier mon article","changer mon article","modifier mes articles","changer mes articles",
    "ajouter à ma commande","ajouter à la commande","retirer de ma commande","enlever de ma commande",
    "modifier commande","changer commande",
    "je veux modifier","je voudrais modifier","je voulais modifier","voulais modifier",
    "je veux changer ma commande","je voudrais changer","je voulais changer",
    "je souhaite modifier","je souhaiterais modifier","pour modifier",
    "ajouter un article","retirer un article",
    // Ajout/retrait explicite avec référence ou "ma commande"
    "je veux rajouter","je voudrais rajouter","je voulais rajouter",
    "je veux ajouter","je voudrais ajouter","je voulais ajouter",
    "rajouter dans ma commande","ajouter dans ma commande",
    "rajouter sur ma commande","ajouter sur ma commande",
    "rajouter à ma commande","retirer de ma commande",
    "enlever de la commande","supprimer de ma commande",
  ].some(k => t.includes(k));
  if (byPhrase) return true;
  // (r?)ajouter + référence commande dans le même message
  const hasAddKw = /\b(r?ajouter?|r?ajout)\b/i.test(body);
  const hasRef   = /#[A-Z0-9]{4,8}/i.test(body);
  return hasAddKw && hasRef;
}

function isPaymentScreenshotIntent(body) {
  const t = body.toLowerCase().trim();
  return ["1","paiement","payment","oui paiement","capture paiement","pour paiement",
          "c'est un paiement","c un paiement","oui c'est","oui c est","oui","yes","ok"].some(k => t === k || t.startsWith(k + " ") || t.endsWith(" " + k));
}

function isJustImageIntent(body) {
  const t = body.toLowerCase().trim();
  return ["2","non","autre","photo","image","pas paiement","non c'est","non c est",
          "juste une image","partage","envoyer","nope"].some(k => t === k || t.includes(k));
}

// Sélectionne un message aléatoire parmi plusieurs variantes (réponses naturelles)
const rnd = (arr) => arr[Math.floor(Math.random() * arr.length)];

function isAcknowledgement(body) {
  const t = body.toLowerCase().trim();
  const acks = [
    "okay","ok","oké","d'accord","dacc","dacord","dacore","d'acc","daccord",
    "merci","merci beaucoup","merci bien","grand merci","thank you","thanks","thnx",
    "super","parfait","nickel","cool","top","génial","excellent","impeccable",
    "c bon","c'est bon","très bien","bien reçu","bien noté",
    "👍","🙏","😊","👌","🙌","😄",
    "bonne journée","bonne soirée","à bientôt","à plus","au revoir","bonne nuit",
    "ça marche","ca marche","ça roule","ca roule","d'ac",
    "compris","entendu","noté","reçu 5/5","vu","yep","yup",
    // Attente / écoute
    "à l'écoute","a l'ecoute","en attente","je suis là","je suis ici",
    "je t'écoute","je vous écoute","suis là","suis ici",
    "j'attends","j'attend","j'attends ici","je patienterai","je patiente",
    "suis en attente","je suis en attente","suis à l'écoute","je suis à l'écoute",
  ];
  // Correspondance exacte
  if (acks.some(k => t === k)) return true;

  // Message ≤ 70 chars contenant un mot d'accusé SANS intention de commande ni question
  const hasOrderKw = ["commander","je veux","acheter","passer commande","catalogue","prix","combien"].some(k => t.includes(k));
  const hasQuestion = t.includes("?") || ["comment","pourquoi","quand","combien","où","quoi","est-ce que"].some(k => t.includes(k));
  if (!hasOrderKw && !hasQuestion && t.length <= 70 && acks.some(k => t.includes(k))) return true;

  return false;
}

function isPaymentClaimMessage(body) {
  const t = body.toLowerCase();
  return [
    "j'ai payé","jai payé","j'ai paye","jai paye",
    "j'ai envoyé","jai envoyé","j'ai fait le virement","virement effectué","virement fait",
    "paiement effectué","paiement fait","j'ai transféré","j'ai transfere","j'ai fait le transfert",
    "j'ai réglé","jai réglé","payé par wave","paye par wave","payé par orange","paye par orange",
    "j'ai fait le paiement","jai fait le paiement","paiement envoyé","transfert effectué",
    "dafa fey","fey naa","manko fey","dama fey",
    // Intention d'envoyer une capture de paiement
    "capture de paiement","capture d'écran de paiement","capture d ecran de paiement",
    "envoyer une capture","envoyer la capture","vais envoyer une capture","je vais envoyer une capture",
    "j'envoie une capture","j'envoie la capture","vous envoyer une capture",
    "j'ai effectué le paiement","jai effectué le paiement","j'ai effectué un paiement",
    "j'ai effectué par wave","j'ai effectué par orange",
  ].some(k => t.includes(k));
}

function isNoRefAvailable(body) {
  const t = body.toLowerCase();
  return [
    "pas reçu","pas eu","je n'ai pas","j'ai pas","aucune référence","aucune reference",
    "pas de référence","pas de reference","n'ai pas reçu","n'ai pas eu","je n'ai rien reçu",
    "pas de ref","sans référence","jamais reçu","pas encore reçu","n'ai pas eu de",
  ].some(k => t.includes(k));
}

function isPaymentLinkRequest(body) {
  const t = body.toLowerCase();
  return [
    "lien de paiement","lien paydunya","lien wave","lien orange",
    "envoie moi le lien","envoyez-moi le lien","envoyer le lien",
    "je veux payer","je veux faire le paiement","comment payer",
    "send payment","payment link","link pay","payer ma commande",
    "payer en ligne","paiement en ligne","paiement wave","paiement orange",
  ].some(k => t.includes(k));
}

function isDirectPaymentNumberRequest(body) {
  const t = body.toLowerCase();
  return [
    "numéro wave","numero wave","wave numéro","wave numero",
    "numéro orange","numero orange","orange numéro","orange numero",
    "numéro mobile money","numero mobile money","mobile money",
    "payer par wave","payer en wave","payer avec wave",
    "payer par orange","payer en orange","payer avec orange",
    "faire un wave","faire un virement wave","envoyer wave","envoyer orange",
    "virement wave","virement orange","transfert wave","transfert orange",
    "numéro de paiement","numero de paiement",
  ].some(k => t.includes(k));
}

function isOrderStatusQuery(body) {
  const t = body.toLowerCase();
  return [
    // Français
    "statut","état de ma commande","etat de ma commande",
    "où en est ma commande","ou en est ma commande",
    "suivi de ma commande","suivi commande","ma commande est",
    "commande confirmée","commande confirmee","commande livré","commande livree",
    "commande en cours","commande annulée","commande annulee",
    "quand livraison","quand ma commande","ma commande #","ref commande",
    "numéro commande","numero commande","voir ma commande",
    // Wolof
    "sama commande","commande bi","fan la tollou","fan la tollu",
    "tollou na","tollu na","dafa tollou","dafa tollu",
    "commande bi ana","ana commande","commande dafa",
  ].some(k => t.includes(k));
}

// Extrait une référence commande du type "#ABC12" dans le message
function extractOrderRef(body) {
  const m = body.toUpperCase().match(/#([A-Z0-9]{4,8})\b/);
  return m ? m[1] : null;
}

// Extrait une note (1-5) d'un message en langage naturel, quel que soit le contexte
// Ex: "note de 4", "4/5", "4 sur 5", "je donne 4", "⭐⭐⭐⭐", "4"
function extractRatingFromNaturalText(body) {
  const t = body.trim();

  // Compter les étoiles (⭐⭐⭐⭐ = 4)
  const starCount = (t.match(/[⭐★]/g) || []).length;
  if (starCount >= 1 && starCount <= 5) return starCount;

  const patterns = [
    /\b([1-5])\s*\/\s*5\b/,                                        // "4/5"
    /\b([1-5])\s+sur\s+5\b/i,                                       // "4 sur 5"
    /\bnote\s+(?:de\s+)?([1-5])\b/i,                                // "note de 4", "note 4"
    /\bdonne(?:r)?\s+(?:une\s+note\s+(?:de\s+)?)?([1-5])\b/i,      // "donne 4", "donner une note de 4"
    /\bmet[sz]?\s+([1-5])\b/i,                                      // "mets 4", "met 4"
    /\bavis\s+(?:de\s+)?([1-5])\b/i,                                // "avis de 4"
    /([1-5])\s*[⭐★]/,                                              // "4⭐"
    /[⭐★]\s*([1-5])\b/,                                            // "⭐4"
    /^([1-5])$/,                                                     // "4" seul
    /^([1-5])\s*[⭐★\n]?\s*$/,                                      // "4 " ou "4\n"
  ];

  for (const p of patterns) {
    const m = t.match(p);
    if (m) return parseInt(m[1], 10);
  }
  return null;
}

// Extrait et normalise un numéro de téléphone sénégalais (→ format "221XXXXXXXXX")
function extractPhoneNumber(body) {
  // Supprimer espaces, tirets, points pour normaliser
  const flat = body.replace(/[\s\-\.]/g, '');
  // Avec ou sans préfixe pays (221 / +221)
  const m = flat.match(/(?:\+?221)?([73]\d{8})/);
  if (!m) return null;
  return '221' + m[1];
}

// Retourne true si le message semble demander N produits mais seulement foundCount ont été trouvés
function hasPartialMatch(body, foundCount) {
  const parts = body.toLowerCase()
    .split(/\s+(?:et|,|\+|aussi\b|avec\b|puis\b|plus\b)\s+/gi)
    .map(f => f.trim()).filter(Boolean);
  return parts.length > 1 && foundCount < parts.length;
}

// Helper : fetch catalog + autoReplies en parallèle pour les appels AI dans le flux commande
async function getOrderFlowAIContext(shopId, shopInfo, isAdvancedPlan) {
  const [catalog, autoReplies] = await Promise.all([
    Product.find({ owner: shopId, isAvailable: true }).lean(),
    AutoReply.find({ owner: shopId, isActive: true }).sort({ priority: -1 }),
  ]);
  return {
    catalog,
    shopName:         shopInfo.shopName,
    shopCity:         shopInfo.city,
    autoReplies,
    plan:             shopInfo.plan,
    shopId:           String(shopId),   // propagé à generateBotResponse pour l'historique
    wavePhone:        isAdvancedPlan ? shopInfo.wavePhone        : null,
    orangeMoneyPhone: isAdvancedPlan ? shopInfo.orangeMoneyPhone : null,
    livreurs:         isAdvancedPlan ? (shopInfo.livreurs || [])  : [],
  };
}

// ─── Nombres en lettres → chiffres ──────────────────────────────────────────
const WORD_NUMS = {
  "un":1,"une":1,"deux":2,"trois":3,"quatre":4,"cinq":5,
  "six":6,"sept":7,"huit":8,"neuf":9,"dix":10,
  "onze":11,"douze":12,"quinze":15,"vingt":20,"trente":30,
};

function wordToNum(word) {
  return WORD_NUMS[word.toLowerCase()] || null;
}

// ─── Scorer un produit contre un fragment de texte ───────────────────────────
function scoreProduct(product, fragment) {
  const text = fragment.toLowerCase();
  const name = product.name.toLowerCase();
  const cat  = (product.category || "").toLowerCase();
  let score  = 0;

  if (text.includes(name)) score += 20;                              // nom complet exact
  name.split(/\s+/).forEach(w => {                                   // mots du nom
    if (w.length > 2 && text.includes(w)) score += 4;
  });
  cat.split(/\s+/).forEach(w => {                                    // mots de la catégorie
    if (w.length > 2 && text.includes(w)) score += 4;
  });
  return score;
}

// ─── Chercher UN produit dans le catalogue d'une boutique ─────────────────────
async function findProductInCatalog(text, shopId) {
  const products = await Product.find({ owner: shopId, isAvailable: true });
  if (!products.length) return null;
  let best = null, bestScore = 0;
  for (const p of products) {
    const s = scoreProduct(p, text);
    if (s > bestScore) { bestScore = s; best = p; }
  }
  return bestScore >= 4 ? best : null;
}

// ─── Extraire la quantité précédant ou suivant un fragment ───────────────────
function extractQuantity(text) {
  const lower = text.toLowerCase();
  // Chiffre arabe
  const m = lower.match(/\b(\d+)\b/);
  if (m) return parseInt(m[1]);
  // Mot-nombre
  for (const [word, val] of Object.entries(WORD_NUMS)) {
    if (lower.includes(word)) return val;
  }
  return 1;
}

// Retire chaque mot du nom de produit du fragment avant d'extraire la quantité
// Évite de confondre les chiffres du nom ("iPhone 15") avec la quantité
function extractQuantityExcluding(fragment, productName) {
  let clean = fragment;
  productName.split(/\s+/).forEach(word => {
    if (word.length > 0) {
      const rx = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
      clean = clean.replace(rx, '');
    }
  });
  return extractQuantity(clean.trim()) || 1;
}

// ─── Extraire PLUSIEURS produits + quantités d'un message ────────────────────
async function extractMultipleProducts(text, shopId) {
  const products = await Product.find({ owner: shopId, isAvailable: true });
  if (!products.length) return [];

  const lower = text.toLowerCase();

  // Découper par séparateurs naturels
  const separators = /\s+(?:et|,|\+|aussi|avec|puis|plus)\s+/gi;
  const fragments  = lower.split(separators).map(f => f.trim()).filter(Boolean);

  // Si un seul fragment, tenter quand même (ex: "2 macbook 3 asus" sans séparateur)
  // → on découpe aussi autour des nombres
  const allFragments = new Set(fragments);
  if (fragments.length === 1) {
    // Découper autour des chiffres : "2 macbook 3 asus" → ["2 macbook", "3 asus"]
    const numSplit = lower.split(/(?<=\d)\s+(?=\d)/g);
    numSplit.forEach(f => allFragments.add(f.trim()));

    // Découper au niveau de chaque produit connu
    products.forEach(p => {
      const name = p.name.toLowerCase();
      const idx  = lower.indexOf(name);
      if (idx >= 0) {
        // Fragment AVANT le nom (peut contenir la quantité)
        const before = lower.slice(Math.max(0, idx - 10), idx + name.length);
        allFragments.add(before.trim());
        // Fragment APRÈS (peut être le prochain produit)
        const after = lower.slice(idx + name.length);
        if (after.trim()) allFragments.add(after.trim());
      }
    });
  }

  const results   = [];
  const usedIds   = new Set();

  for (const fragment of allFragments) {
    if (!fragment || fragment.length < 2) continue;

    // Scorer chaque produit sur ce fragment
    let best = null, bestScore = 0;
    for (const p of products) {
      if (usedIds.has(p._id.toString())) continue; // déjà trouvé
      const s = scoreProduct(p, fragment);
      if (s > bestScore) { bestScore = s; best = p; }
    }

    if (best && bestScore >= 4) {
      const qty = extractQuantityExcluding(fragment, best.name);
      // Vérifier que ce n'est pas un doublon
      const existing = results.find(r => r.product._id.toString() === best._id.toString());
      if (existing) {
        existing.quantity += qty;
      } else {
        results.push({ product: best, quantity: qty });
        usedIds.add(best._id.toString());
      }
    }
  }

  // Fallback : si aucun produit trouvé par fragments, essayer sur le texte complet
  if (results.length === 0) {
    let best = null, bestScore = 0;
    for (const p of products) {
      const s = scoreProduct(p, lower);
      if (s > bestScore) { bestScore = s; best = p; }
    }
    if (best && bestScore >= 4) {
      results.push({ product: best, quantity: extractQuantityExcluding(lower, best.name) });
    }
  }

  return results;
}

// ─── Construire le catalogue pour le bot ─────────────────────────────────────
async function buildCatalogMessage(shopId) {
  const products = await Product.find({ owner: shopId, isAvailable: true }).sort({ category:1, price:1 });
  if (!products.length) return null;

  const byCategory = {};
  products.forEach(p => {
    const cat = p.category || "Nos produits";
    if (!byCategory[cat]) byCategory[cat] = [];
    byCategory[cat].push(p);
  });

  let msg = "🛍️ *Voici ce que nous proposons :*\n\n";
  for (const [cat, items] of Object.entries(byCategory)) {
    msg += `*${cat}*\n`;
    items.forEach(p => {
      const stock = p.stock === 0 ? " ❌ Épuisé" : p.stock !== null ? ` (${p.stock} dispo)` : "";
      const ep = effectivePrice(p);
      const promoTag = isPromoActive(p) ? ` 🔥 _(promo, prix normal: ${p.price.toLocaleString("fr-FR")} CFA)_` : "";
      msg += `• ${p.name} — *${ep.toLocaleString("fr-FR")} CFA*${stock}${promoTag}\n`;
    });
    msg += "\n";
  }
  msg += "Pour commander un produit, écrivez son nom 👇";
  return msg;
}

// ─── Vérification du stock pour une liste d'articles ─────────────────────────
async function checkStock(items) {
  const errors = [];
  for (const { product, quantity } of items) {
    if (product && product.stock !== null) {
      const fresh = await Product.findById(product._id).select("stock name").lean();
      const available = fresh?.stock ?? 0;
      if (quantity > available) {
        errors.push({ name: product.name, requested: quantity, available });
      }
    }
  }
  return errors;
}

function buildStockErrorMsg(errors) {
  const lines = errors.map(e =>
    e.available === 0
      ? `❌ *${e.name}* — épuisé (0 en stock)`
      : `⚠️ *${e.name}* — vous en demandez ${e.requested} mais il n'en reste que *${e.available}*`
  ).join("\n");
  return `🚫 *Commande non validée*\n\n${lines}\n\nSouhaitez-vous ajuster la quantité ou choisir un autre produit ?`;
}

// ─── Réponse à une question de prix d'un produit précis ──────────────────────
async function buildPriceResponse(body, shopId) {
  const product = await findProductInCatalog(body, shopId);
  if (!product) return null;

  const dispo = product.stock === 0 ? "❌ Épuisé" : "✅ Disponible";
  let msg = `📦 *${product.name}*\n\n`;
  const _ep = effectivePrice(product);
  if (isPromoActive(product)) {
    msg += `💰 Prix détail promo : *${_ep.toLocaleString("fr-FR")} CFA* 🔥 _(prix habituel: ~${product.price.toLocaleString("fr-FR")} CFA~)_\n`;
  } else {
    msg += `💰 Prix détail : *${_ep.toLocaleString("fr-FR")} CFA*\n`;
  }
  if (product.hasWholesale && product.wholesalePrice && product.wholesaleMinQty) {
    const unit = product.wholesaleUnit || "lot";
    msg += `📦 Prix en gros : *${product.wholesalePrice.toLocaleString("fr-FR")} CFA* par ${unit} _(à partir de ${product.wholesaleMinQty} unités)_\n`;
  }
  msg += `${dispo}\n`;
  if (product.description) msg += `\n_${product.description}_\n`;
  msg += `\nPour commander, répondez *"Je veux ${product.name}"* 🛍️`;
  return msg;
}

// ─── Variantes commande : demander si qty > 1 ou plusieurs articles ──────────
function shouldAskVariants(items) {
  return items.length > 1 || (items.length === 1 && items[0].quantity > 1);
}

function buildVariantsQuestion(items, total, recap) {
  const examples = items
    .filter(i => i.quantity > 1)
    .slice(0, 2)
    .map(i => `• ${i.product.name} → _ex: 1 ${i.product.name} bleu + ${i.quantity - 1} ${i.product.name} rouge_`)
    .join("\n");
  return (
    `✅ *Récapitulatif :*\n\n${recap}\n\n💰 *Total : ${total.toLocaleString("fr-FR")} CFA*\n\n` +
    `📝 *Souhaitez-vous préciser les variantes/couleurs ?*\n` +
    (examples ? `${examples}\n\n` : "") +
    `Répondez avec les détails _(ex: 1 jeans + 1 kaki)_ ou tapez *ignorer* pour continuer`
  );
}

// ─── Upsert client ────────────────────────────────────────────────────────────
async function upsertClient(phone) {
  let cl = await Client.findOne({ phone });
  if (!cl) {
    cl = await Client.create({ phone, lastActivity: new Date() });
    socket.emit("client:new", { phone, _id: cl._id });
  } else {
    cl.lastActivity = new Date();
    await cl.save();
  }
  return cl;
}

// ─── Créer la commande avec un ou plusieurs produits ─────────────────────────
// items = [{ product, quantity }]  (tableau venant de extractMultipleProducts)
async function createOrder(clientPhone, clientId, items, details, shopId = null) {
  // Construire la liste des articles
  const orderItems = items.map(({ product, quantity, detail }) => ({
    product:   product ? product.name  : "Commande WhatsApp",
    quantity,
    unitPrice: product ? effectivePrice(product, quantity) : 0,
    detail:    detail || null,
  }));

  const totalAmount = orderItems.reduce((s, i) => s + i.unitPrice * i.quantity, 0);

  const pm = (details || "").toLowerCase();
  const paymentMethod =
    pm.includes("wave")                               ? "wave"
    : pm.includes("orange")                           ? "orange_money"
    : pm.includes("espèce")||pm.includes("espece")||pm.includes("cash") ? "cash"
    : "unknown";

  const order = await Order.create({
    shopId,
    client: clientId,
    clientPhone,
    items:  orderItems,
    totalAmount,
    status: "new",
    notes:  details || null,
    paymentMethod,
  });

  // Mettre à jour stock et soldCount — stock ne peut pas descendre en dessous de 0
  for (const { product, quantity } of items) {
    if (product && product.stock !== null) {
      await Product.findByIdAndUpdate(product._id, [
        {
          $set: {
            stock:     { $max: [0, { $subtract: ["$stock", quantity] }] },
            soldCount: { $add: ["$soldCount", quantity] },
          },
        },
      ]);
    }
  }

  await Client.findByIdAndUpdate(clientId, { $inc: { totalOrders: 1 } });
  socket.emit("order:new", order);

  const summary = orderItems.map(i => `${i.product} x${i.quantity}`).join(", ");
  console.log(`✅ Commande créée : ${summary} — ${totalAmount.toLocaleString("fr-FR")} CFA`);
  return order;
}

// ─── Auto-finalisation pour clients fidèles ──────────────────────────────────
// Cherche les notes de livraison de la commande précédente.
// Si trouvées → crée la commande directement sans demander les infos au client.
// Retourne la commande créée, ou null si c'est la première fois.
async function tryAutoFinalizeOrder(from, cl, shopId, items) {
  const prev = await Order.findOne({
    clientPhone: from, shopId,
    notes: { $exists: true, $ne: null },
  }).sort({ createdAt: -1 }).lean();
  if (!prev?.notes) return null;
  convState[from] = { shopId };
  return await createOrder(from, cl._id, items, prev.notes, shopId);
}

// ─── Marquer commande livrée par le client ────────────────────────────────────
async function markOrderDelivered(clientPhone, clientId, shopId) {
  const order = await Order.findOne({ shopId, clientPhone, status: { $in: ["processing","new"] } }).sort({ createdAt:-1 });
  if (!order) return null;
  order.status = "delivered";
  await order.save();
  if (order.totalAmount > 0) {
    await Client.findByIdAndUpdate(clientId, { $inc: { totalSpent: order.totalAmount } });
  }
  socket.emit("order:updated", { id: order._id, status:"delivered", confirmedByClient: true });
  return order;
}

// ─── Annuler commande par le client ──────────────────────────────────────────
async function cancelOrderByClient(clientPhone, clientId, reason, shopId, orderId = null) {
  const order = orderId
    ? await Order.findOne({ _id: orderId, shopId, clientPhone, status: { $in: ["new","processing"] } })
    : await Order.findOne({ shopId, clientPhone, status: { $in: ["new","processing"] } }).sort({ createdAt:-1 });
  if (!order) return null;
  order.status = "cancelled";
  order.notes  = (order.notes ? order.notes + " | " : "") + "Annulé par client : " + reason;
  await order.save();

  // Restaurer le stock de chaque article annulé
  for (const item of order.items) {
    const prod = await Product.findOne({ owner: shopId, name: item.product });
    if (prod && prod.stock !== null) {
      await Product.findByIdAndUpdate(prod._id, {
        $inc: { stock: item.quantity, soldCount: -item.quantity },
      });
    }
  }

  // Décrémenter le compteur de commandes du client
  await Client.findByIdAndUpdate(clientId, { $inc: { totalOrders: -1 } });

  socket.emit("order:updated", { id: order._id, status:"cancelled", cancelledByClient: true });
  return order;
}

// ─────────────────────────────────────────────────────────────────────────────
// VÉRIFICATION AUTOMATIQUE PAIEMENT PAR IA VISION
// Appelé en arrière-plan après qu'une capture est liée à une commande.
// Envoie directement le résultat (validé / rejeté) au client via WhatsApp.
// ─────────────────────────────────────────────────────────────────────────────
async function _autoVerifyPayment(order, screenshotUrl, clientPhone, shopId, shopName) {
  const { verifyPaymentScreenshot } = require("./paymentVerificationService");
  const ref5 = order._id.toString().slice(-5).toUpperCase();

  // Récupérer les numéros de paiement du vendeur pour vérifier le destinataire
  const shop = await User.findById(shopId).select("wavePhone orangeMoneyPhone").lean();
  const vendorPhones = {
    wave:        shop?.wavePhone        || null,
    orangeMoney: shop?.orangeMoneyPhone || null,
  };

  let result;
  try {
    result = await verifyPaymentScreenshot(screenshotUrl, order, vendorPhones);
  } catch (err) {
    console.error(`❌ Vérif auto #${ref5}:`, err.message);
    return; // Image illisible → vendeur vérifie manuellement
  }

  if (result.valid === null) {
    // Impossible à déterminer → laisser le vendeur vérifier manuellement
    console.warn(`⚠️ Vérif impossible #${ref5}: ${result.reason}`);
    return;
  }

  if (result.valid) {
    // ── Paiement validé — on garde la capture pour que le vendeur puisse la voir ─
    await Order.findByIdAndUpdate(order._id, {
      isPaid:  true,
      paidAt:  new Date(),
      status:  "processing",
      // paymentScreenshotUrl conservé intentionnellement → vendeur peut la consulter
    });
    socket.emit("order:updated", { id: order._id, status: "processing", isPaid: true });

    const recap = (order.items || [])
      .map(i => `• ${i.product} × ${i.quantity} — ${(i.unitPrice * i.quantity).toLocaleString("fr-FR")} CFA`)
      .join("\n");

    await sendWhatsApp(
      clientPhone,
      `✅ *Paiement confirmé !*\n\n` +
      `💰 *${(order.totalAmount || 0).toLocaleString("fr-FR")} CFA* bien reçus.\n\n` +
      (recap ? `${recap}\n\n` : "") +
      `📦 Votre commande *#${ref5}* est en cours de préparation.\n` +
      `Nous vous contacterons très bientôt pour la livraison 🚚\n\n` +
      `Merci pour votre confiance 🙏\n\n_${shopName}_`,
      shopId
    );

  } else {
    // ── Paiement rejeté — on efface la capture et on notifie le client ───────
    await Order.findByIdAndUpdate(order._id, {
      paymentScreenshotUrl: null,
      screenshotReceivedAt: null,
    });
    socket.emit("order:updated", { id: order._id, screenshotRejected: true });

    let detail = "";
    const { reason } = result;

    if (reason === "payment_failed") {
      detail = `La capture indique que le paiement a *échoué ou a été annulé*.`;
    } else if (reason?.startsWith("amount_mismatch")) {
      const [, captured, expected] = reason.split(":");
      const capFmt = Number(captured).toLocaleString("fr-FR");
      const expFmt = Number(expected).toLocaleString("fr-FR");
      detail = `Le montant capturé (*${capFmt} CFA*) ne correspond pas au montant de la commande (*${expFmt} CFA*).`;
    } else if (reason === "date_invalid") {
      detail = `La date du paiement sur la capture ne correspond pas à la période de votre commande.`;
    } else if (reason?.startsWith("wrong_recipient")) {
      const dest = reason.split(":")[1] || "inconnu";
      detail = `Le paiement sur la capture a été envoyé au *${dest}*, et non à notre numéro de paiement. Assurez-vous d'envoyer au bon numéro et renvoyez la capture.`;
    } else {
      detail = `Nous n'avons pas pu valider ce paiement.`;
    }

    await sendWhatsApp(
      clientPhone,
      `❌ *Paiement non validé — commande #${ref5}*\n\n` +
      `${detail}\n\n` +
      `Vérifiez votre capture et renvoyez-la, ou contactez la boutique directement.\n\n_${shopName}_`,
      shopId
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// HANDLER PRINCIPAL
// ─────────────────────────────────────────────────────────────────────────────
async function handleInbound(from, body, opts = {}) {
  // Normalise le numéro vers whatsapp:+{digits} dès l'entrée
  // → toutes les requêtes clientPhone: from matchent les commandes catalogue
  from = normalizeFrom(from);

  const { mediaUrl, mediaType, metaImageId, metaMediaId } = opts;

  // Anti-doublon : webhook parfois livré deux fois par Twilio/Meta
  // Pour les images on utilise l'URL (ou l'id Meta) comme clé
  const dedupKey = body || mediaUrl || metaImageId || "";
  if (isDuplicate(from, dedupKey)) {
    console.log(`⚠️ Message dupliqué ignoré : ${from}`);
    return { replied: false, source: "duplicate" };
  }

  // Anti-spam : rate-limit (trop de messages en peu de temps)
  if (isRateLimited(from)) {
    return { replied: false, source: "rate_limited" };
  }

  // Anti-flood : messages abusifs (aaaaaaa, 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥…)
  if (isFloodMessage(body)) {
    console.log(`🧹 Anti-flood : message ignoré — "${(body || "").slice(0, 40)}"`);
    return { replied: false, source: "flood_ignored" };
  }

  // Verrou de traitement : empêche deux appels IA simultanés pour le même numéro
  if (_processing.has(from)) {
    console.log(`⏳ Anti-spam : ${from} — traitement en cours, message ignoré`);
    return { replied: false, source: "processing_lock" };
  }
  _processing.add(from);

  try {
    return await _handleInboundCore(from, body, opts);
  } finally {
    _processing.delete(from);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// HANDLER INTERNE (appelé depuis handleInbound après les checks anti-spam)
// ─────────────────────────────────────────────────────────────────────────────
async function _handleInboundCore(from, body, opts = {}) {
  const { mediaUrl, mediaType, metaImageId, metaMediaId } = opts;

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 0 — Détection du code boutique (deep link WhatsApp)
  // Format simple : "START_ABC123"
  // Format catalogue : "START_ABC123\nJe veux Produit" (lien "Je veux" du catalogue)
  // ══════════════════════════════════════════════════════════════════════════
  const shopCodeMatch = body.trim().match(/^START[_\-\s]?([A-Z0-9]{4,8})\s*(?:\n([\s\S]+))?$/i);
  if (shopCodeMatch) {
    const code         = shopCodeMatch[1].toUpperCase();
    const pendingOrder = shopCodeMatch[2]?.trim() || null;
    const shop = await User.findOne({ shopCode: code, isActive: true, role: { $ne: "superadmin" } });

    if (shop) {
      const resolvedShopId = shop._id.toString();
      convState[from] = { ...(convState[from] || {}), shopId: resolvedShopId };

      if (pendingOrder) {
        // Lien catalogue : lier la boutique silencieusement + traiter la commande immédiatement
        return await _handleInboundCore(from, pendingOrder, opts);
      }

      await sendWhatsApp(
        from,
        `✅ *Bienvenue chez ${shop.shopName} !*\n\n` +
        `Je suis votre assistant WhatsApp. Je peux vous aider avec :\n` +
        `• 🛍️ Notre catalogue et nos prix\n` +
        `• 📦 Passer une commande\n` +
        `• 🚚 Livraison et horaires\n\n` +
        `Comment puis-je vous aider ?\n\n_${shop.shopName}_`,
        resolvedShopId
      );
    } else {
      await sendWhatsApp(
        from,
        `❌ Code boutique invalide ou boutique inactive.\n\n` +
        `Vérifiez le lien reçu ou contactez la boutique directement.`,
        null
      );
    }
    return { replied: true, source: "shop_linked" };
  }

  // ── Résoudre la boutique de cette session ────────────────────────────────
  const shopId = convState[from]?.shopId || null;

  if (!shopId) {
    await sendWhatsApp(
      from,
      `👋 Bonjour !\n\n` +
      `Pour démarrer, veuillez utiliser le lien WhatsApp fourni par votre boutique.\n\n` +
      `Ce lien ouvrira automatiquement cette conversation avec votre boutique.`,
      null
    );
    return { replied: true, source: "no_shop_linked" };
  }

  // Nom de la boutique (utilisé dans les signatures et réponses)
  const shopInfo       = await getShopInfo(shopId);
  const { shopName, plan } = shopInfo;
  const isAdvancedPlan = plan === "starter" || plan === "pro";
  // Signature : "WaziBot" pour les comptes free, nom de la boutique pour les autres
  const sig = plan === "free" ? "WaziBot" : shopName;

  const cl = await upsertClient(from);

  await Message.create({
    from,
    to:          process.env.WHATSAPP_PHONE_ID,
    body:        body || (mediaUrl || metaImageId || metaMediaId ? "[Image reçue 📸]" : ""),
    mediaUrl:    mediaUrl    || null,
    mediaType:   mediaType   || null,
    metaMediaId: metaMediaId || null,
    direction:   "inbound",
    client:      cl._id,
    shopId,
  });

  // ── Vérification du quota de messages + réinitialisation mensuelle automatique ─
  const msgQuota = PLAN_LIMITS[plan]?.messages ?? 50;
  {
    const now = new Date();
    const shopUser = await User.findById(shopId).select("msgUsedThisMonth msgCounterResetAt").lean();
    const lastReset = shopUser?.msgCounterResetAt ? new Date(shopUser.msgCounterResetAt) : null;
    const isNewMonth = !lastReset
      || lastReset.getMonth()     !== now.getMonth()
      || lastReset.getFullYear()  !== now.getFullYear();

    if (isNewMonth) {
      // Nouveau mois : réinitialiser le compteur et compter ce message comme le 1er
      await User.findByIdAndUpdate(shopId, {
        msgUsedThisMonth: 1,
        $inc: { msgUsedTotal: 1 },
        msgCounterResetAt: now,
        lastActivityAt: now,
      });
      console.log(`🔄 Compteur mensuel réinitialisé — shop ${shopId} (${plan})`);
    } else {
      const msgUsed = shopUser?.msgUsedThisMonth ?? 0;
      if (msgQuota !== Infinity && msgUsed >= msgQuota) {
        console.log(`⚠️ Quota épuisé — shop ${shopId}: ${msgUsed}/${msgQuota} (${plan})`);
        return { replied: false, source: "quota_exhausted" };
      }
      await User.findByIdAndUpdate(shopId, {
        $inc: { msgUsedThisMonth: 1, msgUsedTotal: 1 },
        lastActivityAt: now,
      });
    }
  }

  // Enregistrer le message client dans l'historique IA (avant tout traitement)
  addToHistory(from, shopId, "user", body || "[Image reçue 📸]");

  // Helper local : envoie un message avec la bonne signature selon le plan
  // Enregistre automatiquement la réponse dans l'historique IA pour la cohérence
  const wa = async (text) => {
    const stripped = text.trimEnd()
      .replace(/\n\n_[^\n]+_\s*$/, "")  // signature finale (_sig_)
      .replace(/^_[^\n]+_\n+/, "")       // signature initiale parasite
      .replace(/^Assistant:\s*/i, "")     // préfixe "Assistant:" parasite
      .trim();
    await humanDelay(); // délai naturel anti-ban WhatsApp (700 ms – 2 s)
    await sendWhatsApp(from, `${stripped}\n\n_${sig}_`, shopId);
    addToHistory(from, shopId, "assistant", stripped);
  };

  const state = convState[from];

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 0b — Confirmation de commande catalogue
  // Déclenché quand le client tape "#XXXXX" depuis le bouton WhatsApp du site.
  // Fonctionne tous plans — aucune session WhatsApp préalable requise.
  // ══════════════════════════════════════════════════════════════════════════
  const _catRefMatch = body.trim().match(/^#([A-Z0-9]{5})$/i);
  if (_catRefMatch) {
    const _ref5 = _catRefMatch[1].toUpperCase();
    // from est déjà normalisé en whatsapp:+{digits} par normalizeFrom() → match direct
    const _recent = await Order.find({ shopId, clientPhone: from })
      .sort({ createdAt: -1 }).limit(30).lean();
    const _catOrder = _recent.find(o => o._id.toString().slice(-5).toUpperCase() === _ref5);
    if (_catOrder) {
      const _itemLines = (_catOrder.items || [])
        .map(i => `• *${i.product}* × ${i.quantity} — ${(i.unitPrice * i.quantity).toLocaleString("fr-FR")} CFA`)
        .join("\n");
      let _payLine = "";
      if (_catOrder.paymentMethod === "wave") {
        _payLine = shopInfo.wavePhone
          ? `💚 *Paiement Wave*\nEnvoyez *${_catOrder.totalAmount.toLocaleString("fr-FR")} CFA* au *${shopInfo.wavePhone}*\nMentionnez la réf *#${_ref5}*`
          : `💚 *Paiement Wave* — notre numéro vous sera communiqué sous peu.`;
      } else if (_catOrder.paymentMethod === "orange_money") {
        _payLine = shopInfo.orangeMoneyPhone
          ? `🟠 *Paiement Orange Money*\nEnvoyez *${_catOrder.totalAmount.toLocaleString("fr-FR")} CFA* au *${shopInfo.orangeMoneyPhone}*\nMentionnez la réf *#${_ref5}*`
          : `🟠 *Paiement Orange Money* — notre numéro vous sera communiqué sous peu.`;
      } else {
        _payLine = `💵 *Paiement à la livraison*\nPréparez *${_catOrder.totalAmount.toLocaleString("fr-FR")} CFA* en espèces.`;
      }
      await wa(
        `✅ *Commande confirmée — #${_ref5}*\n\n` +
        `${_itemLines}\n\n` +
        `💰 Total : *${_catOrder.totalAmount.toLocaleString("fr-FR")} CFA*\n\n` +
        `${_payLine}\n\n` +
        `Merci pour votre confiance 🙏`
      );
      return { replied: true, source: "catalog_order_confirmed" };
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // IMAGE — Capture de paiement (Pro uniquement)
  // ══════════════════════════════════════════════════════════════════════════
  if (mediaUrl) {
    if (plan === "pro") {
      convState[from] = { shopId, step: "awaiting_screenshot_purpose", pendingScreenshotUrl: mediaUrl };
      await wa(rnd([
        `Ah, j'ai bien reçu votre image 👀 Dites-moi, c'est une capture de paiement pour une commande ou vous vouliez juste partager quelque chose ?\n\n1️⃣ C'est pour un paiement\n2️⃣ Autre chose`,
        `Image reçue ! 🙌 C'est pour confirmer un paiement ou c'est une autre image ?\n\n1️⃣ Oui, c'est mon paiement\n2️⃣ Non, c'est autre chose`,
        `Je vois votre image 📸 Vous me l'envoyez pour confirmer un paiement ?\n\n1️⃣ Oui, c'est un paiement\n2️⃣ Non, c'est autre chose`,
        `Votre image est bien arrivée ! Dites-moi juste — c'est une capture de virement pour une commande ?\n\n1️⃣ Oui, c'est pour payer\n2️⃣ Non, autre raison`,
      ]));
      return { replied: true, source: "screenshot_purpose_asked" };
    }
    // Plan non-Pro : informer le client que les images ne sont pas prises en charge
    await wa(rnd([
      `Merci pour votre image 😊 Cette boutique ne gère pas encore les captures de paiement par ici. Pour valider votre paiement, contactez-les directement.`,
      `Oh je vois votre image ! Malheureusement la boutique ne peut pas traiter les captures de paiement via ce canal pour l'instant. Contactez-les directement pour confirmer 🙏`,
      `Image bien reçue ! Mais cette boutique ne prend pas encore en charge la vérification de captures ici. Pour confirmer votre paiement, rapprochez-vous directement d'eux 😊`,
    ]));
    return { replied: true, source: "screenshot_ignored_plan" };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE REVIEW — Avis client après livraison (1 à 5)
  // ══════════════════════════════════════════════════════════════════════════
  if (state?.step === "awaiting_review") {
    if (state.reviewExpiry && Date.now() > state.reviewExpiry) {
      convState[from] = { shopId };
    } else {
      const rating = extractRatingFromNaturalText(body);
      if (rating !== null) {
        convState[from] = { shopId };
        const stars = "⭐".repeat(rating);
        if (state.reviewOrderId) {
          await Order.findByIdAndUpdate(state.reviewOrderId, { rating });
          socket.emit("order:rated", { orderId: state.reviewOrderId, rating, shopId });
        }
        await wa(
          `${stars} Merci pour votre note *(${rating}/5)* !\n\n` +
          `Votre avis nous aide à mieux vous servir 🙏\n\n_${shopName}_`
        );
        return { replied: true, source: "review_captured" };
      }
      // Réponse non reconnue → traitement normal mais on garde l'état review
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SAUVEGARDE SILENCIEUSE D'UNE NOTE — hors état awaiting_review
  // Si le client donne sa note en langage naturel après plusieurs messages,
  // on la sauvegarde sans interrompre le fil de conversation.
  // L'IA répond naturellement, le rating est persisté en base.
  // ══════════════════════════════════════════════════════════════════════════
  if (state?.step !== "awaiting_review") {
    const silentRating = extractRatingFromNaturalText(body);
    if (silentRating !== null) {
      let targetOrderId = null;

      const ref5 = extractOrderRef(body);
      if (ref5) {
        const recent = await Order.find({ shopId, clientPhone: from })
          .sort({ createdAt: -1 }).limit(30).lean();
        const matched = recent.find(o => o._id.toString().slice(-5).toUpperCase() === ref5);
        if (matched && matched.rating == null) targetOrderId = matched._id;
      }

      if (!targetOrderId) {
        const lastDelivered = await Order.findOne({ shopId, clientPhone: from, status: "delivered", rating: null })
          .sort({ createdAt: -1 }).lean();
        if (lastDelivered) targetOrderId = lastDelivered._id;
      }

      if (targetOrderId) {
        await Order.findByIdAndUpdate(targetOrderId, { rating: silentRating });
        socket.emit("order:rated", { orderId: targetOrderId, rating: silentRating, shopId });
        console.log(`⭐ Note sauvegardée (langue naturelle) : ${silentRating}/5 → commande ${targetOrderId}`);
      }
      // Pas de return → l'IA continue et répond naturellement
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE SCREENSHOT A — Attente : paiement ou autre ?
  // ══════════════════════════════════════════════════════════════════════════
  if (state?.step === "awaiting_screenshot_purpose") {
    const pendingUrl = state.pendingScreenshotUrl;

    if (isPaymentScreenshotIntent(body)) {
      convState[from] = { shopId, step: "awaiting_screenshot_ref", pendingScreenshotUrl: pendingUrl, refAttempts: 0 };
      await wa(rnd([
        `Super ! Vous pouvez me donner la référence de votre commande ? C'est les 5 derniers caractères qu'on vous a envoyé lors de la confirmation — quelque chose comme *A3B2C* 😊\n\n_(Tapez *0* si vous ne l'avez pas sous la main)_`,
        `Parfait 👍 Quel est le numéro de référence de votre commande ? (les 5 lettres/chiffres dans votre message de confirmation, ex: *A3B2C*)\n\n_(Tapez *0* si vous ne retrouvez pas)_`,
        `D'accord ! Pour associer la capture à la bonne commande, donnez-moi juste les 5 caractères de votre confirmation — ex: *A3B2C* 🔑\n\n_(Tapez *0* si vous ne l'avez pas)_`,
        `Bien noté ! Quelle est la référence de la commande ? (les 5 derniers caractères, exemple *A3B2C*)\n\n_(Si vous ne retrouvez pas, tapez *0*)_`,
      ]));
      return { replied: true, source: "screenshot_ref_asked" };

    } else if (isJustImageIntent(body)) {
      convState[from] = { shopId };
      socket.emit("screenshot:unlinked", { clientPhone: from, shopId, screenshotUrl: pendingUrl, reason: "not_payment" });
      await wa(rnd([
        `Compris 😊 Votre image a bien été transmise à la boutique. Ils vous reviennent dès que possible !`,
        `D'accord, pas de souci ! On a bien reçu votre image, la boutique va y jeter un œil 👀`,
        `OK parfait ! Votre image est transmise. N'hésitez pas si vous avez autre chose 😊`,
        `Bien reçu ! La boutique a votre image, ils vous contacteront si besoin 🙏`,
      ]));
      return { replied: true, source: "screenshot_for_vendor" };

    } else {
      // Toujours ambigu après keywords → fallback IA
      const aiIntent = await classifyImageIntent(body);
      if (aiIntent === "payment") {
        convState[from] = { shopId, step: "awaiting_screenshot_ref", pendingScreenshotUrl: pendingUrl, refAttempts: 0 };
        await wa(rnd([
          `Super ! Vous pouvez me donner la référence de votre commande ? C'est les 5 derniers caractères qu'on vous a envoyé lors de la confirmation — quelque chose comme *A3B2C* 😊\n\n_(Tapez *je n'ai pas mon code* si vous ne l'avez pas sous la main)_`,
          `Parfait 👍 Quel est le numéro de référence de votre commande ? (les 5 lettres/chiffres dans votre message de confirmation, ex: *A3B2C*)\n\n_(Tapez *je n'ai pas de code* si vous ne retrouvez pas)_`,
          `D'accord ! Pour associer la capture à la bonne commande, donnez-moi juste les 5 caractères de votre confirmation — ex: *A3B2C* 🔑\n\n_(Tapez *pas de code* si vous ne l'avez pas)_`,
        ]));
        return { replied: true, source: "screenshot_ref_asked" };
      }
      if (aiIntent === "not_payment") {
        convState[from] = { shopId };
        socket.emit("screenshot:unlinked", { clientPhone: from, shopId, screenshotUrl: pendingUrl, reason: "not_payment" });
        await wa(rnd([
          `Compris 😊 Votre image a bien été transmise à la boutique. Ils vous reviennent dès que possible !`,
          `D'accord, pas de souci ! On a bien reçu votre image, la boutique va y jeter un œil 👀`,
          `OK parfait ! Votre image est transmise. N'hésitez pas si vous avez autre chose 😊`,
        ]));
        return { replied: true, source: "screenshot_for_vendor" };
      }
      // Vraiment ambigu → redemander une dernière fois, sobrement
      await wa(rnd([
        `Hmm, je veux juste m'assurer — c'est une capture de *paiement* pour une commande, ou une autre image ? 😊`,
        `Dites-moi juste : c'est pour confirmer un *paiement*, ou c'est autre chose ?`,
        `Pour bien vous aider — cette image est pour régler une commande, ou c'est autre chose ?`,
      ]));
      return { replied: true, source: "screenshot_purpose_unclear" };
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE SCREENSHOT B — Attente : référence de la commande
  // ══════════════════════════════════════════════════════════════════════════
  if (state?.step === "awaiting_screenshot_ref") {
    const pendingUrl  = state.pendingScreenshotUrl;
    const attempts    = state.refAttempts ?? 0;
    const input       = body.trim().toUpperCase();

    // Client tape 0 → transmettre sans lien
    if (input === "0") {
      convState[from] = { shopId };
      socket.emit("screenshot:unlinked", { clientPhone: from, shopId, screenshotUrl: pendingUrl, reason: "no_ref_given" });
      await wa(rnd([
        `Pas de problème ! On a bien reçu votre capture, la boutique va vérifier et revenir vers vous 🙏`,
        `C'est noté ! Votre image est transmise à la boutique, ils s'en occupent 👌`,
        `OK, votre capture est bien arrivée ! Un conseiller va regarder ça et vous contactera si besoin 😊`,
        `Reçu 5/5 ! La boutique a votre capture, on revient vers vous très bientôt 🙏`,
      ]));
      return { replied: true, source: "screenshot_unlinked_no_ref" };
    }

    // Client dit explicitement qu'il n'a pas reçu de référence
    if (isNoRefAvailable(body)) {
      // Chercher automatiquement la dernière commande non payée de ce client
      const latestOrder = await Order.findOne({
        shopId,
        clientPhone: from,
        status: { $nin: ["cancelled", "delivered"] },
        isPaid: { $ne: true },
      }).sort({ createdAt: -1 }).lean();

      if (latestOrder) {
        await Order.findByIdAndUpdate(latestOrder._id, {
          paymentScreenshotUrl: pendingUrl,
          screenshotReceivedAt: new Date(),
        });
        const ref5auto = latestOrder._id.toString().slice(-5).toUpperCase();
        socket.emit("order:screenshot", {
          orderId:      latestOrder._id,
          clientPhone:  from,
          screenshotUrl: pendingUrl,
          totalAmount:  latestOrder.totalAmount,
        });
        convState[from] = { shopId };
        const amt = (latestOrder.totalAmount || 0).toLocaleString("fr-FR");
        await wa(rnd([
          `Pas de souci ! On a retrouvé votre commande *#${ref5auto}* (*${amt} CFA*) 🎉 Vérification du paiement en cours, on vous répond dans quelques secondes ⏳`,
          `C'est bon, capture bien liée à la commande *#${ref5auto}* 📸 On vérifie votre paiement automatiquement, réponse dans quelques secondes 😊`,
          `Votre capture est rattachée à la commande *#${ref5auto}* (*${amt} CFA*). Vérification en cours ⏳`,
        ]));
        // Vérification automatique en arrière-plan
        _autoVerifyPayment(latestOrder, pendingUrl, from, shopId, shopName).catch(err =>
          console.error(`❌ Auto-vérif #${ref5auto}:`, err.message)
        );
        return { replied: true, source: "screenshot_linked_auto" };
      }

      // Aucune commande → flow non-lié
      convState[from] = { shopId };
      socket.emit("screenshot:unlinked", { clientPhone: from, shopId, screenshotUrl: pendingUrl, reason: "no_ref_given" });
      await wa(rnd([
        `Pas de problème ! On a bien reçu votre capture, la boutique va vérifier et revenir vers vous 🙏`,
        `C'est noté ! Votre image est transmise à la boutique, ils s'en occupent 👌`,
        `Reçu 5/5 ! La boutique a votre capture, on revient vers vous très bientôt 🙏`,
      ]));
      return { replied: true, source: "screenshot_unlinked_no_ref" };
    }

    // Extraire une séquence alphanumérique de 5 caractères
    const refMatch = input.match(/\b([A-Z0-9]{5})\b/);
    if (refMatch) {
      const ref5 = refMatch[1];
      const allOrders = await Order.find({
        shopId,
        clientPhone: from,
        status: { $nin: ["cancelled", "delivered"] },
        isPaid: { $ne: true },
      }).sort({ createdAt: -1 }).lean();

      const matched = allOrders.find(o => o._id.toString().slice(-5).toUpperCase() === ref5);

      if (matched) {
        await Order.findByIdAndUpdate(matched._id, {
          paymentScreenshotUrl: pendingUrl,
          screenshotReceivedAt: new Date(),
        });
        socket.emit("order:screenshot", {
          orderId:      matched._id,
          clientPhone:  from,
          screenshotUrl: pendingUrl,
          totalAmount:  matched.totalAmount,
        });
        convState[from] = { shopId };
        const amt = (matched.totalAmount || 0).toLocaleString("fr-FR");
        await wa(rnd([
          `Capture reçue pour la commande *#${ref5}* (*${amt} CFA*) 🎉 Vérification automatique en cours, réponse dans quelques secondes ⏳`,
          `Parfait ! Capture liée à la commande *#${ref5}* — *${amt} CFA* 🙌 On vérifie votre paiement, réponse imminente 😊`,
          `Reçu ! Vérification du paiement *#${ref5}* en cours ⏳ On vous confirme ou on vous explique sous quelques secondes.`,
        ]));
        // Vérification automatique en arrière-plan
        _autoVerifyPayment(matched, pendingUrl, from, shopId, shopName).catch(err =>
          console.error(`❌ Auto-vérif #${ref5}:`, err.message)
        );
        return { replied: true, source: "screenshot_linked" };
      }
    }

    // Référence introuvable
    if (attempts >= 1) {
      // Après 2 essais → fallback unlinked
      convState[from] = { shopId };
      socket.emit("screenshot:unlinked", { clientPhone: from, shopId, screenshotUrl: pendingUrl, reason: "ref_not_found" });
      await wa(rnd([
        `On n'a pas trouvé la commande correspondante, mais votre capture est quand même transmise à la boutique 📸 Ils reviendront vers vous 🙏`,
        `La référence ne correspond à aucune commande de notre côté, pas de panique ! Votre image est bien arrivée, on va vérifier 👌`,
        `Pas de correspondance trouvée, mais votre capture est entre les mains de la boutique. Un conseiller vous contactera 😊`,
      ]));
      return { replied: true, source: "screenshot_unlinked_fallback" };
    }

    // Premier échec → laisser réessayer
    convState[from] = { shopId, step: "awaiting_screenshot_ref", pendingScreenshotUrl: pendingUrl, refAttempts: attempts + 1 };
    await wa(rnd([
      `Hmm, cette référence ne correspond à aucune commande chez nous 🤔 Vérifiez les 5 derniers caractères dans votre message de confirmation et réessayez !\n\n_(Tapez *0* si vous préférez qu'on gère de notre côté)_`,
      `Je ne trouve pas de commande avec cette référence 😅 Vous pouvez revérifier les 5 caractères ? (exemple: *A3B2C*)\n\n_(Tapez *0* pour transmettre sans référence)_`,
      `Oups, référence pas reconnue ! Vérifiez les 5 caractères dans votre confirmation et réessayez.\n\n_(Tapez *0* si vous n'avez pas la référence)_`,
    ]));
    return { replied: true, source: "screenshot_ref_retry" };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 1 — Client confirme la réception de sa commande
  // ══════════════════════════════════════════════════════════════════════════
  if (isDeliveryConfirm(body) && !state) {
    const order = await markOrderDelivered(from, cl._id, shopId);
    if (order) {
      await wa(
        `🎉 *Parfait, merci pour la confirmation !*\n\n` +
        `Votre commande est bien enregistrée comme livrée.\n` +
        `À très bientôt ! 😊\n\n_${shopName}_`
      );
      // Demande d'avis 3 secondes après (Starter + Pro)
      if (isAdvancedPlan) {
        const ref5 = order._id.toString().slice(-5).toUpperCase();
        const reviewMsg =
          `⭐ *Donnez-nous votre avis !*\n\n` +
          `Comment s'est passée votre commande #${ref5} ?\n\n` +
          `Répondez simplement avec un chiffre :\n` +
          `1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣\n\n` +
          `_(1 = Mauvais · 5 = Excellent)_\n\n_${shopName}_`;
        setTimeout(async () => {
          try {
            await sendWhatsApp(from, reviewMsg, shopId);
            setPendingReview(from, shopId, order._id);
          } catch (err) {
            console.error(`⚠️ Avis non envoyé client (#${ref5}):`, err.message);
          }
        }, 3000);
      }
      return { replied:true, source:"delivery_confirmed" };
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 2 — Annulation en cours (attente OUI/NON)
  // ══════════════════════════════════════════════════════════════════════════
  if (state?.step === "awaiting_cancel_confirm") {
    if (isOrderIntent(body) && !isCancelIntent(body)) {
      // Le client veut commander plutôt qu'annuler → sortir du flux d'annulation
      convState[from] = { shopId };
      // fall through vers le flux de commande ci-dessous
    } else if (isYesReply(body)) {
      convState[from] = { shopId };
      const order = await cancelOrderByClient(from, cl._id, "Annulation confirmée par WhatsApp", shopId, state.orderId);
      if (order) {
        await wa(
          `✅ *Votre commande a été annulée.*\n\n` +
          `Commande *#${order._id.toString().slice(-5).toUpperCase()}*\n\n` +
          `Si vous changez d'avis, nous sommes là 😊`
        );
      } else {
        await wa(
          `Aucune commande active à annuler. 😊\n\n` +
          `Pour passer une commande, écrivez *Je veux [produit]* 🛍️`
        );
      }
      return { replied:true, source:"cancel_flow" };
    } else if (isNoReply(body)) {
      convState[from] = { shopId };
      await wa(`Parfait ! 🎉 Votre commande est maintenue. Elle sera livrée très bientôt 🚚`);
      return { replied:true, source:"cancel_flow" };
    } else {
      // Message ambigu → l'IA répond de façon contextuelle (fall through vers étape 6e)
      convState[from] = { shopId }; // on sort du flux annulation pour ne pas boucler
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 2b — Relance commande annulée (attente OUI/NON)
  // ══════════════════════════════════════════════════════════════════════════
  if (state?.step === "awaiting_reorder_confirm") {
    if (isYesReply(body)) {
      const { cancelledOrderId } = state;
      // Réactiver la même commande (même référence, même items)
      const reactivated = cancelledOrderId
        ? await Order.findByIdAndUpdate(
            cancelledOrderId,
            { status: "new", isPaid: false, reminder1hSentAt: null, reminder2hSentAt: null },
            { new: true }
          )
        : null;
      convState[from] = { shopId };
      if (!reactivated) {
        await wa(`Désolé, impossible de retrouver cette commande 😕\n\nPassez une nouvelle commande en écrivant *Je veux [produit]* 🛍️\n\n_${shopName}_`);
        return { replied: true, source: "reorder_not_found" };
      }
      const ref5 = reactivated._id.toString().slice(-5).toUpperCase();
      const itemSummary = (reactivated.items || []).map(i => `${i.product} × ${i.quantity}`).join(", ");
      await wa(
        `✅ *Commande #${ref5} réactivée !*\n\n` +
        `📦 ${itemSummary}\n` +
        `💰 *${(reactivated.totalAmount || 0).toLocaleString("fr-FR")} CFA*\n\n` +
        `Pour payer, écrivez *Je veux payer ma commande* 🔗\n\n_${shopName}_`
      );
      socket.emit("order:updated", { id: reactivated._id, status: "new" });
      return { replied: true, source: "reorder_reactivated", orderCreated: reactivated };
    } else if (isNoReply(body)) {
      convState[from] = { shopId };
      await wa(`Pas de souci, c'est noté ! On reste disponible si vous changez d'avis 😊\n\n_${shopName}_`);
      return { replied: true, source: "reorder_declined" };
    }
    // Ambigu → sortir du flux, laisser l'IA répondre
    convState[from] = { shopId };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 2c — Variantes commande (couleurs / tailles / modèles)
  // ══════════════════════════════════════════════════════════════════════════
  if (state?.step === "awaiting_item_variants") {
    const items = state.items || [];
    const isSkip = /^(0|ignorer?|skip|non|no|passer?|sans|rien|aucun|-)$/i.test(body.trim());

    if (!isSkip) {
      // Parser "produit: detail" ou ligne unique si 1 seul article
      const lines = body.split(/[;\n]+/).map(l => l.trim()).filter(Boolean);
      for (const item of items) {
        const pName = (item.product?.name || "").toLowerCase();
        const matchLine = lines.find(l => l.toLowerCase().includes(pName));
        if (matchLine) {
          const colonIdx = matchLine.indexOf(":");
          item.detail = colonIdx !== -1
            ? matchLine.slice(colonIdx + 1).trim()
            : matchLine.replace(new RegExp(pName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "").trim() || matchLine.trim();
        } else if (items.length === 1) {
          item.detail = body.trim();
        }
      }
    }

    convState[from] = { shopId, step: "awaiting_order_details", items };
    const total  = items.reduce((s, { product, quantity }) => s + effectivePrice(product, quantity) * quantity, 0);
    const recap  = items.map(({ product, quantity, detail }) =>
      `• *${product.name}* × ${quantity}${detail ? ` _(${detail})_` : ""} — ${(effectivePrice(product, quantity) * quantity).toLocaleString("fr-FR")} CFA`
    ).join("\n");
    await wa(
      `✅ *Récapitulatif de votre commande :*\n\n${recap}\n\n` +
      `💰 *Total : ${total.toLocaleString("fr-FR")} CFA*\n\n` +
      `Pour finaliser :\n1️⃣ Votre nom complet\n2️⃣ Votre adresse de livraison\n3️⃣ Paiement : Wave / Orange Money / Espèces\n\nNous confirmons sous 30 minutes ✅`
    );
    return { replied: true, source: "item_variants_saved" };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 3 — Commande en cours : attente "produit(s) + quantité(s)"
  // ══════════════════════════════════════════════════════════════════════════
  if (state?.step === "awaiting_product_quantity") {
    // ── Cas spécial : produit pré-sélectionné + client répond juste une quantité ──
    if (state.hintProduct) {
      const trimmed = body.trim();
      const directQty = /^\d+$/.test(trimmed)
        ? parseInt(trimmed, 10)
        : wordToNum(trimmed);
      if (directQty && directQty > 0) {
        const found = [{ product: state.hintProduct, quantity: directQty }];
        const stockErrors = await checkStock(found);
        if (stockErrors.length > 0) {
          convState[from] = { shopId, step: "awaiting_product_quantity", hintProduct: state.hintProduct };
          await wa(buildStockErrorMsg(stockErrors));
          return { replied: true, source: "order_stock_error" };
        }
        const total = found.reduce((s, { product, quantity }) => s + effectivePrice(product, quantity) * quantity, 0);
        const recap = found.map(({ product, quantity }) =>
          `• *${product.name}* × ${quantity} — ${(effectivePrice(product, quantity) * quantity).toLocaleString("fr-FR")} CFA`
        ).join("\n");
        const _autoOrder1 = await tryAutoFinalizeOrder(from, cl, shopId, found);
        if (_autoOrder1) {
          const _ref1 = _autoOrder1._id.toString().slice(-5).toUpperCase();
          await wa(`✅ *Commande #${_ref1} enregistrée !*\n\n${recap}\n\n💰 *Total : ${total.toLocaleString("fr-FR")} CFA*\n\nMême adresse de livraison qu'habituellement 😊\nPour payer : *Je veux payer ma commande* 🔗\n\n_${shopName}_`);
          return { replied: true, source: "order_created_auto", orderCreated: _autoOrder1 };
        }
        if (shouldAskVariants(found)) {
          convState[from] = { shopId, step: "awaiting_item_variants", items: found };
          await wa(buildVariantsQuestion(found, total, recap));
          return { replied: true, source: "order_variants_asked" };
        }
        convState[from] = { shopId, step: "awaiting_order_details", items: found };
        const _aiCtx1 = await getOrderFlowAIContext(shopId, shopInfo, isAdvancedPlan);
        const _ai1 = await generateBotResponse(from, body, {
          ..._aiCtx1,
          orderFlowContext: {
            stage: "product_selected",
            foundItems: found.map(f => ({ name: f.product.name, qty: f.quantity, price: effectivePrice(f.product, f.quantity), subtotal: effectivePrice(f.product, f.quantity) * f.quantity })),
            totalAmount: total,
            partialMatch: false,
          },
        });
        await wa(_ai1 ||
          `✅ *Récapitulatif de votre commande :*\n\n${recap}\n\n` +
          `💰 *Total : ${total.toLocaleString("fr-FR")} CFA*\n\n` +
          `Pour finaliser :\nVotre nom complet, adresse de livraison et mode de paiement (Wave / Orange Money / Espèces)\n\nNous confirmons sous 30 minutes ✅`
        );
        return { replied: true, source: "order_product_step" };
      }
    }

    // ── Comportement normal : extraire UN OU PLUSIEURS produits du message ──
    const found = await extractMultipleProducts(body, shopId);

    if (found.length > 0) {
      // Vérification du stock immédiate
      const stockErrors = await checkStock(found);
      if (stockErrors.length > 0) {
        convState[from] = { shopId, step: "awaiting_product_quantity" };
        await wa(buildStockErrorMsg(stockErrors));
        return { replied: true, source: "order_stock_error" };
      }

      // Merge avec des articles déjà trouvés (cas de partial match précédent)
      let allItems = found;
      if (state.items?.length > 0) {
        const existingNames = new Set((state.items).map(i => (i.product?.name || "").toLowerCase()));
        const newItems = found.filter(f => !existingNames.has(f.product.name.toLowerCase()));
        allItems = [...state.items, ...newItems];
      }

      // Détecter si le message mentionne plus de produits que ce qui a été trouvé
      const partial = hasPartialMatch(body, found.length);

      const total = allItems.reduce((s, { product, quantity }) => s + effectivePrice(product, quantity) * quantity, 0);
      const recap = allItems.map(({ product, quantity }) =>
        `• *${product.name}* × ${quantity} — ${(effectivePrice(product, quantity) * quantity).toLocaleString("fr-FR")} CFA`
      ).join("\n");

      if (!partial) {
        const _autoOrder3 = await tryAutoFinalizeOrder(from, cl, shopId, allItems);
        if (_autoOrder3) {
          const _ref3 = _autoOrder3._id.toString().slice(-5).toUpperCase();
          await wa(`✅ *Commande #${_ref3} enregistrée !*\n\n${recap}\n\n💰 *Total : ${total.toLocaleString("fr-FR")} CFA*\n\nMême adresse de livraison qu'habituellement 😊\nPour payer : *Je veux payer ma commande* 🔗\n\n_${shopName}_`);
          return { replied: true, source: "order_created_auto", orderCreated: _autoOrder3 };
        }
      }

      if (partial) {
        convState[from] = { shopId, step: "awaiting_product_quantity", items: allItems };
      } else if (shouldAskVariants(allItems)) {
        convState[from] = { shopId, step: "awaiting_item_variants", items: allItems };
        await wa(buildVariantsQuestion(allItems, total, recap));
        return { replied: true, source: "order_variants_asked" };
      } else {
        convState[from] = { shopId, step: "awaiting_order_details", items: allItems };
      }

      const _aiCtx3 = await getOrderFlowAIContext(shopId, shopInfo, isAdvancedPlan);
      const _ai3 = await generateBotResponse(from, body, {
        ..._aiCtx3,
        orderFlowContext: {
          stage: "product_selected",
          foundItems: allItems.map(f => ({ name: f.product.name, qty: f.quantity, price: effectivePrice(f.product, f.quantity), subtotal: effectivePrice(f.product, f.quantity) * f.quantity })),
          totalAmount: total,
          partialMatch: partial,
        },
      });
      const _fallback3 = partial
        ? `J'ai trouvé :\n\n${recap}\n\nPouvez-vous préciser les autres produits souhaités ?`
        : `✅ *Récapitulatif de votre commande :*\n\n${recap}\n\n💰 *Total : ${total.toLocaleString("fr-FR")} CFA*\n\nPour finaliser :\nVotre nom complet, adresse de livraison et mode de paiement (Wave / Orange Money / Espèces)\n\nNous confirmons sous 30 minutes ✅`;
      await wa(_ai3 || _fallback3);
      return { replied: true, source: "order_product_step" };
    } else {
      if (isStrongOrderIntent(body)) {
        // Intention forte : envoyer le lien catalogue si dispo, sinon texte
        convState[from] = { shopId, step: "awaiting_product_quantity" };
        if (shopInfo.shopCode) {
          const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
          const catalogLink = `${frontendUrl}/catalogue/${shopInfo.shopCode}`;
          await wa(rnd([
            `Avec plaisir ! 😊 Voici notre catalogue :\n\n🛍️ ${catalogLink}\n\nCliquez sur *Je veux* pour commander directement !`,
            `Bien sûr ! Retrouvez tous nos produits ici :\n\n🛍️ ${catalogLink}\n\nSélectionnez ce qui vous intéresse 🛒`,
          ]));
          return { replied: true, source: "order_started_catalog_link" };
        }
        const catalog = await buildCatalogMessage(shopId);
        await wa(
          `Avec plaisir ! 🛍️\n\n` +
          (catalog || "Voici nos produits :") +
          `\n\nQuel(s) produit(s) souhaitez-vous commander et en quelle quantité ?\n` +
          `_Exemple : "2 MacBook et 3 Asus"_`
        );
        return { replied: true, source: "order_product_step" };
      }
      // Signal ambigu ou question → sortir de l'état et laisser l'IA répondre
      convState[from] = { shopId };
      // fall through vers l'IA (pas de return)
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 4 — Commande en cours : attente "nom + adresse + paiement"
  // ══════════════════════════════════════════════════════════════════════════
  if (state?.step === "awaiting_order_details") {
    // ── Mise à jour de quantité uniquement (ex : "je veux deux", "2", "trois") ─
    const _bq = body.toLowerCase().replace(/\bje veux\b/g, '').replace(/\bje voudrais\b/g, '').trim();
    const _isQtyOnly = state.items?.length > 0 &&
      (/^\d+$/.test(_bq) || Object.keys(WORD_NUMS).some(w => _bq === w));
    if (_isQtyOnly) {
      const _qty   = parseInt(_bq, 10) || wordToNum(_bq) || 1;
      const _items = state.items.map((it, i) => i === 0 ? { ...it, quantity: _qty } : it);
      convState[from] = { shopId, step: "awaiting_order_details", items: _items };
      const _tot   = _items.reduce((s, { product, quantity }) => s + effectivePrice(product, quantity) * quantity, 0);
      const _recap = _items.map(({ product, quantity }) =>
        `• *${product.name}* × ${quantity} — ${(effectivePrice(product, quantity) * quantity).toLocaleString("fr-FR")} CFA`
      ).join("\n");
      const _aiCtxQ = await getOrderFlowAIContext(shopId, shopInfo, isAdvancedPlan);
      const _aiQ = await generateBotResponse(from, body, {
        ..._aiCtxQ,
        orderFlowContext: { stage: "qty_updated", updatedItems: _items, totalAmount: _tot },
      });
      await wa(_aiQ ||
        `✅ *Commande mise à jour :*\n\n${_recap}\n\n` +
        `💰 *Total : ${_tot.toLocaleString("fr-FR")} CFA*\n\n` +
        `Pour finaliser :\n1️⃣ Votre nom complet\n2️⃣ Votre adresse de livraison\n3️⃣ Paiement : Wave / Orange Money / Espèces\n\nNous confirmons sous 30 minutes ✅`
      );
      return { replied: true, source: "order_qty_updated" };
    }

    // ── Correction / changement de commande ──────────────────────────────────
    let correctionHandled = false;
    const isCorrection =
      /\b(non|pas|plutôt|plutot|erreur|correction|en fait|je voulais|modifier|changer|changé|finalement|d'avis|différent|autre chose|plutôt|maintenant)\b/i.test(body) ||
      isOrderIntent(body);
    if (isCorrection) {
      const found = await extractMultipleProducts(body, shopId);
      if (found.length > 0) {
        const stockErrors = await checkStock(found);
        if (stockErrors.length > 0) {
          convState[from] = { shopId, step: "awaiting_product_quantity" };
          await wa(buildStockErrorMsg(stockErrors));
          return { replied: true, source: "order_stock_error" };
        }

        // Détecter si c'est une négation (retirer un produit) ou un remplacement/ajout
        const isNegation = /\b(pas|non|enlève|enleve|retire|supprimer|sans|ne veux pas|ne prends pas|ne veux plus|je ne prends|je ne veux)\b/i.test(body);
        let newItems;
        if (isNegation && state.items?.length > 0) {
          // Retirer les produits mentionnés de la commande existante
          const foundNames = new Set(found.map(f => f.product.name.toLowerCase()));
          newItems = state.items.filter(it => !foundNames.has((it.product?.name || "").toLowerCase()));
          if (newItems.length === 0) {
            convState[from] = { shopId, step: "awaiting_product_quantity" };
            await wa(`D'accord, j'ai retiré tous les produits de votre commande.\n\nQue souhaitez-vous commander ? 🛍️`);
            return { replied: true, source: "order_emptied" };
          }
        } else {
          // Remplacement ou ajout : remplacer par les nouveaux produits trouvés
          newItems = found;
        }

        const total = newItems.reduce((s, { product, quantity }) => s + effectivePrice(product, quantity) * quantity, 0);
        const recap = newItems.map(({ product, quantity }) =>
          `• *${product.name}* × ${quantity} — ${(effectivePrice(product, quantity) * quantity).toLocaleString("fr-FR")} CFA`
        ).join("\n");
        const _autoOrderC = await tryAutoFinalizeOrder(from, cl, shopId, newItems);
        if (_autoOrderC) {
          const _refC = _autoOrderC._id.toString().slice(-5).toUpperCase();
          await wa(`✅ *Commande #${_refC} mise à jour !*\n\n${recap}\n\n💰 *Total : ${total.toLocaleString("fr-FR")} CFA*\n\nMême adresse de livraison qu'habituellement 😊\nPour payer : *Je veux payer ma commande* 🔗\n\n_${shopName}_`);
          return { replied: true, source: "order_created_auto", orderCreated: _autoOrderC };
        }
        convState[from] = { shopId, step: "awaiting_order_details", items: newItems };
        const _aiCtxC = await getOrderFlowAIContext(shopId, shopInfo, isAdvancedPlan);
        const _aiC = await generateBotResponse(from, body, {
          ..._aiCtxC,
          orderFlowContext: {
            stage: "product_selected",
            foundItems: newItems.map(f => ({ name: f.product.name, qty: f.quantity, price: effectivePrice(f.product, f.quantity), subtotal: effectivePrice(f.product, f.quantity) * f.quantity })),
            totalAmount: total,
            partialMatch: false,
          },
        });
        await wa(_aiC ||
          `✅ *Commande mise à jour :*\n\n${recap}\n\n💰 *Total : ${total.toLocaleString("fr-FR")} CFA*\n\nPour finaliser :\nVotre nom complet, adresse de livraison et mode de paiement (Wave / Orange Money / Espèces)\n\nNous confirmons sous 30 minutes ✅`
        );
        return { replied: true, source: "order_corrected" };
      } else if (isStrongOrderIntent(body)) {
        convState[from] = { shopId, step: "awaiting_product_quantity" };
        await wa(`D'accord, quel produit souhaitez-vous ?\n\n_Exemple : "1 iPhone 15 Pro"_`);
        return { replied: true, source: "order_corrected" };
      } else {
        // Message ambigu → sortir de l'état, laisser l'IA répondre
        convState[from] = { shopId };
        correctionHandled = true;
      }
    }

    if (!correctionHandled) {
      const items = state.items || [];
      const words = body.trim().split(/\s+/);

      // Bloquer "Je confirme ma commande" (et similaires) sans infos de livraison réelles
      const _hasPaymentKw = /\b(wave|orange|espèce|espece|especes|cash)\b/i.test(body);
      const _isConfirmOnly = !_hasPaymentKw && body.trim().length < 50 &&
        /\b(confirme|valide|j'accepte|je valide|je confirme|je veux confirmer)\b/i.test(body);
      if (_isConfirmOnly) {
        await wa(
          `Pour finaliser votre commande, veuillez nous donner :\n` +
          `1️⃣ Votre nom complet\n` +
          `2️⃣ Votre adresse de livraison\n` +
          `3️⃣ Mode de paiement : Wave / Orange Money / Espèces à la livraison`
        );
        return { replied: true, source: "order_details_retry" };
      }

      const hasEnoughInfo = body.length > 15 && words.length >= 3;

      if (!hasEnoughInfo) {
        await wa(
          `Merci ! Pourriez-vous préciser :\n` +
          `1️⃣ Votre nom complet\n` +
          `2️⃣ Votre adresse de livraison\n` +
          `3️⃣ Paiement : Wave / Orange Money / Espèces`
        );
        return { replied: true, source: "order_details_retry" };
      }

      // ── Vérification du stock avant de créer la commande ────────────────────
      const stockErrors = [];
      for (const { product, quantity } of items) {
        if (product && product.stock !== null) {
          const fresh = await Product.findById(product._id).select("stock name").lean();
          const available = fresh?.stock ?? 0;
          if (quantity > available) {
            stockErrors.push({ name: product.name, requested: quantity, available });
          }
        }
      }

      if (stockErrors.length > 0) {
        const lines = stockErrors.map(e =>
          e.available === 0
            ? `❌ *${e.name}* — épuisé (0 en stock)`
            : `⚠️ *${e.name}* — vous en demandez ${e.requested} mais il n'en reste que *${e.available}*`
        ).join("\n");
        await wa(
          `🚫 *Commande non validée*\n\n${lines}\n\n` +
          `Souhaitez-vous ajuster la quantité ou choisir un autre produit ?`
        );
        convState[from] = { shopId, step: "awaiting_product_quantity" };
        return { replied: true, source: "order_stock_error" };
      }

      // ✅ Stock OK → créer la commande
      convState[from] = { shopId };
      const order = await createOrder(from, cl._id, items, body, shopId);

      const ref5        = order._id.toString().slice(-5).toUpperCase();
      const _pm         = order.paymentMethod;
      const _isWO       = _pm === "wave" || _pm === "orange_money";
      const _methodLabel= _pm === "wave" ? "🌊 Wave" : _pm === "orange_money" ? "🟠 Orange Money" : null;

      // ── Préparer le lien ou le numéro de paiement ──────────────────────────
      let _paymentLink   = null;
      let _paymentNumber = null;

      if (_isWO && isAdvancedPlan) {
        try {
          const { createPayDunyaInvoice } = require("./paymentService");
          const result = await createPayDunyaInvoice({
            order, amount: order.totalAmount, clientPhone: from,
            paymentMethod: _pm, shopId, shopName, shopCity: shopInfo.city,
          });
          _paymentLink = result.paymentLink;
        } catch (_linkErr) {
          console.error("❌ PayDunya auto-link:", _linkErr.message);
          _paymentNumber = _pm === "wave" ? shopInfo.wavePhone : shopInfo.orangeMoneyPhone;
        }
      } else if (_isWO) {
        _paymentNumber = _pm === "wave" ? shopInfo.wavePhone : shopInfo.orangeMoneyPhone;
      }

      // ── L'IA génère la confirmation + instructions de paiement ─────────────
      const _aiCtxO = await getOrderFlowAIContext(shopId, shopInfo, isAdvancedPlan);
      const _aiO = await generateBotResponse(from, body, {
        ..._aiCtxO,
        orderFlowContext: {
          stage: "order_confirmed",
          ref: ref5,
          items: order.items,
          totalAmount: order.totalAmount,
          paymentMethod: _pm,
          paymentLink:   _paymentLink,
          paymentNumber: _paymentNumber,
        },
      });

      const recap = order.items.map(i =>
        `• ${i.product} × ${i.quantity} — ${(i.unitPrice * i.quantity).toLocaleString("fr-FR")} CFA`
      ).join("\n");

      if (_aiO) {
        // S'assurer que la référence est toujours présente dans la réponse IA
        const refTag = `#${ref5}`;
        const aiWithRef = _aiO.includes(refTag)
          ? _aiO
          : `${_aiO}\n\n📋 Référence de votre commande : *${refTag}*`;
        await wa(aiWithRef);
      } else {
        // Fallback : 2 messages hardcodés
        await wa(`✅ *Commande confirmée !*\n\n${recap}\n\n💰 *Total : ${order.totalAmount.toLocaleString("fr-FR")} CFA*\nRéf : *#${ref5}*`);
        if (_pm === "cash") {
          await wa(`💵 *Paiement à la livraison*\n\nVous réglez en espèces à la réception. Nous vous contactons sous 30 minutes 🚚`);
        } else if (_paymentLink) {
          await wa(`💳 Pour payer :\n${_paymentLink}`);
        } else if (_paymentNumber) {
          await wa(`💳 *Paiement ${_methodLabel}*\n\nEnvoyez *${order.totalAmount.toLocaleString("fr-FR")} CFA* au :\n*${_paymentNumber}*\n\nRéférence : *#${ref5}*`);
        } else {
          await wa(`Nous vous contacterons sous 30 minutes pour les modalités de paiement et la livraison 🚚`);
        }
      }

      return { replied: true, source: "order_created", orderCreated: order };
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 5 — Détection d'une intention d'annulation
  // ══════════════════════════════════════════════════════════════════════════
  if (isCancelIntent(body)) {
    // Vérifier si le message contient un verbe d'annulation EXPLICITE
    const hasExplicitCancel = ["annuler","annule","annulation","cancel"].some(k => body.toLowerCase().includes(k));

    // Si pas de verbe explicite ET intention de commande présente → le bot ne sait pas trancher,
    // on laisse tomber vers l'IA (étape 6e) pour une réponse contextuelle
    if (!hasExplicitCancel && isOrderIntent(body)) {
      // fall through vers l'IA
    } else {
      // 1. Référence explicite dans le message (ex: "annuler ma commande #706DA")
      let active = null;
      const refMatch = body.match(/#([A-Z0-9]{5})\b/i);
      if (refMatch) {
        const refSuffix = refMatch[1].toUpperCase();
        const candidates = await Order.find({ shopId, clientPhone: from, status: { $in:["new","processing"] } }).lean();
        active = candidates.find(o => o._id.toString().slice(-5).toUpperCase() === refSuffix) || null;
      }
      // 2. Contexte de relance stocké (rappel 1h ou 2h)
      if (!active && state?.pendingReminderId) {
        active = await Order.findOne({ _id: state.pendingReminderId, shopId, clientPhone: from, status: { $in:["new","processing"] } });
      }
      // 3. Fallback : commande active la plus récente
      if (!active) {
        active = await Order.findOne({ shopId, clientPhone: from, status: { $in:["new","processing"] } }).sort({ createdAt:-1 });
      }
      if (active) {
        convState[from] = { shopId, step: "awaiting_cancel_confirm", orderId: active._id };
        await wa(
          `Vous voulez vraiment annuler ?\n\n` +
          `📦 *#${active._id.toString().slice(-5).toUpperCase()}* — ${active.items?.[0]?.product || "votre commande"}\n` +
          `💰 *${(active.totalAmount||0).toLocaleString("fr-FR")} CFA*\n\n` +
          `Dites *oui* pour confirmer l'annulation, ou *non* pour garder la commande 😊`
        );
        return { replied:true, source:"cancel_asked" };
      }
      // Pas de commande active → l'IA répond de façon contextuelle (fall through vers étape 6e)
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 5a — Demande du numéro Wave / Orange Money de la boutique
  // ══════════════════════════════════════════════════════════════════════════
  if (isAdvancedPlan && isDirectPaymentNumberRequest(body)) {
    const t = body.toLowerCase();
    const wantsWave   = t.includes("wave");
    const wantsOrange = t.includes("orange");
    const showBoth    = !wantsWave && !wantsOrange; // "mobile money" / "numéro de paiement"

    const lines = [];
    if ((wantsWave   || showBoth) && shopInfo.wavePhone)        lines.push(`🌊 *Wave* : ${shopInfo.wavePhone}`);
    if ((wantsOrange || showBoth) && shopInfo.orangeMoneyPhone) lines.push(`🟠 *Orange Money* : ${shopInfo.orangeMoneyPhone}`);

    if (lines.length > 0) {
      // Inclure le montant si une commande non payée existe
      const activeOrder = await Order.findOne({
        shopId, clientPhone: from,
        isPaid: { $ne: true },
        status: { $nin: ["cancelled", "delivered"] },
      }).sort({ createdAt: -1 }).lean();

      let amountLine = "";
      if (activeOrder?.totalAmount > 0) {
        const ref5 = activeOrder._id.toString().slice(-5).toUpperCase();
        amountLine =
          `\n\nMontant à envoyer : *${activeOrder.totalAmount.toLocaleString("fr-FR")} CFA*\n` +
          `Référence commande : *#${ref5}*\n` +
          `_(Merci d'inclure la référence dans le commentaire de votre virement)_`;
      }

      await wa(
        `💰 *Coordonnées de paiement — ${shopName}*\n\n` +
        `${lines.join("\n")}` +
        `${amountLine}\n\n_${shopName}_`
      );
      return { replied: true, source: "payment_number_sent" };
    }
    // Aucun numéro configuré → laisser l'AI répondre (fall-through)
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 5b — Demande de lien de paiement PayDunya
  // ══════════════════════════════════════════════════════════════════════════
  if (isAdvancedPlan && isPaymentLinkRequest(body)) {
    // ── Supplément de modification en attente : générer le lien pour le bon montant ──
    if (state?.supplementOrderId && state?.supplementAmount > 0) {
      const suppOrder = await Order.findOne({ _id: state.supplementOrderId, shopId, clientPhone: from }).lean();
      if (suppOrder) {
        const suppAmt = state.supplementAmount;
        const ref5s   = suppOrder._id.toString().slice(-5).toUpperCase();
        try {
          const { createPayDunyaInvoice, buildPaymentMessage } = require("./paymentService");
          const t = body.toLowerCase();
          const paymentMethod = t.includes("orange") ? "orange_money" : "wave";
          const { paymentLink, ref: invRef, mode } = await createPayDunyaInvoice({
            order: suppOrder, amount: suppAmt, clientPhone: from,
            paymentMethod, shopId, shopName, shopCity: shopInfo.city,
          });
          convState[from] = { shopId };
          await wa(
            `📦 *Supplément commande #${ref5s}*\n` +
            `💰 *${suppAmt.toLocaleString("fr-FR")} CFA*\n\n` +
            buildPaymentMessage({ method: paymentMethod, paymentLink, amount: suppAmt, ref: invRef, mode })
          );
          return { replied: true, source: "supplement_link_sent" };
        } catch (_sErr) {
          console.error("❌ Erreur lien supplément:", _sErr.message);
        }
      }
    }

    // Priorité 1 : commande du rappel en cours (reminder 1h/2h)
    // Priorité 2 : ref explicite dans le message (#XXXXX)
    // Priorité 3 : commande non payée la plus récente
    const _reminderOrder = state?.pendingReminderId
      ? await Order.findOne({
          _id: state.pendingReminderId, shopId, clientPhone: from,
          isPaid: { $ne: true }, status: { $nin: ["cancelled", "delivered"] },
        }).lean()
      : null;

    const _payRef = extractOrderRef(body);
    let unpaidOrder = _reminderOrder;
    if (!unpaidOrder) {
      const _unpaidCandidates = await Order.find({
        shopId,
        clientPhone: from,
        isPaid: { $ne: true },
        status: { $nin: ["cancelled", "delivered"] },
      }).sort({ createdAt: -1 });
      unpaidOrder = _payRef
        ? (_unpaidCandidates.find(o => o._id.toString().slice(-5).toUpperCase() === _payRef) || _unpaidCandidates[0])
        : _unpaidCandidates[0];
    }

    if (!unpaidOrder) {
      await wa(
        `Vous n'avez aucune commande active à régler 😊\n\n` +
        `Pour passer une commande, écrivez *Je veux [produit]* 🛍️\n\n_${shopName}_`
      );
      return { replied: true, source: "payment_link_none" };
    }

    if (!unpaidOrder.totalAmount || unpaidOrder.totalAmount < 200) {
      await wa(
        `⚠️ Votre commande *#${unpaidOrder._id.toString().slice(-5).toUpperCase()}* n'a pas encore de montant défini.\n\n` +
        `Contactez la boutique pour confirmer le total avant de payer.\n\n_${shopName}_`
      );
      return { replied: true, source: "payment_link_no_amount" };
    }

    try {
      // Require lazy pour éviter la dépendance circulaire (paymentService importe botService)
      const { createPayDunyaInvoice, buildPaymentMessage } = require("./paymentService");

      // Détecter la méthode souhaitée dans le message, sinon Wave par défaut
      const t = body.toLowerCase();
      const paymentMethod = t.includes("orange") ? "orange_money" : "wave";

      const { paymentLink, ref, mode } = await createPayDunyaInvoice({
        order:         unpaidOrder,
        amount:        unpaidOrder.totalAmount,
        clientPhone:   from,
        paymentMethod,
        shopId,
        shopName,
        shopCity:      shopInfo.city,
      });

      const ref5    = unpaidOrder._id.toString().slice(-5).toUpperCase();
      const itemSummary = (unpaidOrder.items || []).map(i => `${i.product} × ${i.quantity}`).join(", ");
      const header  =
        `📦 *Commande #${ref5}*\n` +
        `${itemSummary}\n` +
        `💰 *${unpaidOrder.totalAmount.toLocaleString("fr-FR")} CFA*\n\n`;

      const msg = header + buildPaymentMessage({ method: paymentMethod, paymentLink, amount: unpaidOrder.totalAmount, ref, mode });
      await wa(msg);
      return { replied: true, source: "payment_link_sent" };

    } catch (err) {
      console.error("❌ Erreur génération lien PayDunya:", err.message);
      await wa(
        `Désolé, une erreur s'est produite lors de la génération du lien de paiement 😕\n\n` +
        `Contactez-nous directement pour finaliser votre paiement.\n\n_${shopName}_`
      );
      return { replied: true, source: "payment_link_error" };
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 5d — Requête de commandes avec un numéro de téléphone fourni
  // Le client donne un numéro explicitement → lookup sur ce numéro précis
  // ══════════════════════════════════════════════════════════════════════════
  if (isAdvancedPlan) {
    const mentionedPhone = extractPhoneNumber(body);
    const orderQueryKws  = ["commande","livr","statut","achat","historique","non livr","attente","en cours"];
    const hasOrderKw     = orderQueryKws.some(k => body.toLowerCase().includes(k));

    if (mentionedPhone && hasOrderKw) {
      const STATUS_LABEL = {
        new: "En attente", paid: "Payée", processing: "En cours de préparation",
        delivered: "Livrée", cancelled: "Annulée",
      };
      const targetOrders = await Order.find({ shopId, clientPhone: mentionedPhone })
        .sort({ createdAt: -1 }).limit(20).lean();

      if (targetOrders.length > 0) {
        const orderList = targetOrders.map(o => ({
          ref:         "#" + o._id.toString().slice(-5).toUpperCase(),
          status:      STATUS_LABEL[o.status] || o.status,
          statusRaw:   o.status,
          isPaid:      o.isPaid === true,
          items:       (o.items || []).map(i => `${i.product} × ${i.quantity}`).join(", "),
          totalAmount: (o.totalAmount || 0).toLocaleString("fr-FR") + " CFA",
          date:        new Date(o.createdAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" }),
        }));

        const catalog = await Product.find({ owner: shopId, isAvailable: true }).lean();
        const rules   = await AutoReply.find({ owner: shopId, isActive: true }).sort({ priority: -1 });
        const aiReply = await generateBotResponse(from, body, {
          catalog, shopName, shopCity: shopInfo.city, autoReplies: rules,
          plan: shopInfo.plan, shopId: String(shopId),
          wavePhone:        shopInfo.wavePhone,
          orangeMoneyPhone: shopInfo.orangeMoneyPhone,
          livreurs:         isAdvancedPlan ? shopInfo.livreurs : [],
          orderList,
          queriedPhone: mentionedPhone,
        });

        if (aiReply) {
          await wa(aiReply);
          socket.emit("bot:replied", { from, body, reply: aiReply, source: "order_list_ai" });
          return { replied: true, source: "order_list_ai" };
        }
      }
      // Aucune commande trouvée ou AI muet → fall through vers AI général
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 5m-A — Modification commande : attente de la référence (Pro)
  // ══════════════════════════════════════════════════════════════════════════
  if (state?.step === "awaiting_modify_ref") {
    const isSkip = /^(0|ignorer?|skip|annuler?|stop)$/i.test(body.trim());
    if (isSkip) {
      convState[from] = { shopId };
      await wa(`D'accord, modification annulée 😊\n\nComment puis-je vous aider ?`);
      return { replied: true, source: "modify_cancelled" };
    }
    // Chercher la commande par référence ou dernière non-livrée
    const refM = extractOrderRef(body);
    const activeOrders = await Order.find({
      shopId, clientPhone: from,
      status: { $ne: "delivered" },
    }).sort({ createdAt: -1 }).lean();

    let targetOrder = refM
      ? (activeOrders.find(o => o._id.toString().slice(-5).toUpperCase() === refM.toUpperCase()) || activeOrders[0])
      : activeOrders[0];

    if (!targetOrder) {
      convState[from] = { shopId };
      await wa(`Je n'ai trouvé aucune commande active à modifier 😕\n\nPour passer une commande, écrivez *Je veux [produit]* 🛍️`);
      return { replied: true, source: "modify_not_found" };
    }
    const ref5M = targetOrder._id.toString().slice(-5).toUpperCase();
    const recapM = (targetOrder.items || []).map(i =>
      `• *${i.product}* × ${i.quantity}${i.detail ? ` _(${i.detail})_` : ""} — ${(i.unitPrice * i.quantity).toLocaleString("fr-FR")} CFA`
    ).join("\n");
    convState[from] = { shopId, step: "awaiting_modify_changes", orderId: targetOrder._id, originalItems: targetOrder.items, wasPaid: !!targetOrder.isPaid, origTotal: targetOrder.totalAmount };
    await wa(
      `📦 *Commande #${ref5M}*\n\n${recapM}\n\n💰 *Total actuel : ${(targetOrder.totalAmount || 0).toLocaleString("fr-FR")} CFA*\n\n` +
      `Que souhaitez-vous modifier ?\n` +
      `_Ex : "ajouter 2 chemises noires", "enlever les jeans", "2 robes au lieu de 3"_\n\n` +
      `Tapez *annuler* pour ne rien changer.`
    );
    return { replied: true, source: "modify_order_shown" };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 5m-B — Modification commande : appliquer les changements (Pro)
  // ══════════════════════════════════════════════════════════════════════════
  if (state?.step === "awaiting_modify_changes") {
    const isSkip = /^(0|annuler?|stop|ignorer?|skip|rien|non)$/i.test(body.trim());
    if (isSkip) {
      convState[from] = { shopId };
      await wa(`Modification annulée, votre commande reste inchangée 😊`);
      return { replied: true, source: "modify_cancelled" };
    }

    const { orderId, wasPaid, origTotal } = state;
    const existingOrder = await Order.findOne({ _id: orderId, shopId, clientPhone: from }).lean();
    if (!existingOrder) {
      convState[from] = { shopId };
      await wa(`La commande est introuvable ou a déjà été modifiée.`);
      return { replied: true, source: "modify_not_found" };
    }
    if (existingOrder.status === "delivered") {
      convState[from] = { shopId };
      await wa(`❌ La commande *#${orderId.toString().slice(-5).toUpperCase()}* a déjà été livrée et ne peut plus être modifiée.`);
      return { replied: true, source: "modify_delivered_locked" };
    }

    // Extraire les nouveaux produits du message
    const newFound = await extractMultipleProducts(body, shopId);

    // Détecter si c'est un ajout, retrait ou remplacement
    const isNeg   = /\b(enlève|enleve|retire|retirer|supprimer|sans|pas|non|ne veux pas)\b/i.test(body);
    const isAdd   = /\b(r?ajouter?|r?ajout|aussi|plus|en plus|supplémentaire)\b/i.test(body);

    let updatedItems = existingOrder.items.map(i => ({ ...i }));

    if (newFound.length > 0) {
      if (isNeg) {
        const toRemove = new Set(newFound.map(f => f.product.name.toLowerCase()));
        updatedItems = updatedItems.filter(i => !toRemove.has((i.product || "").toLowerCase()));
      } else if (isAdd) {
        for (const { product, quantity } of newFound) {
          const existing = updatedItems.find(i => i.product.toLowerCase() === product.name.toLowerCase());
          if (existing) existing.quantity += quantity;
          else updatedItems.push({ product: product.name, quantity, unitPrice: effectivePrice(product, quantity) });
        }
      } else {
        // Remplacement : remplacer les items matchés, garder les autres
        for (const { product, quantity } of newFound) {
          const idx = updatedItems.findIndex(i => i.product.toLowerCase() === product.name.toLowerCase());
          if (idx !== -1) updatedItems[idx] = { ...updatedItems[idx], quantity, unitPrice: effectivePrice(product, quantity) };
          else updatedItems.push({ product: product.name, quantity, unitPrice: effectivePrice(product, quantity) });
        }
      }
    }

    if (updatedItems.length === 0) {
      convState[from] = { shopId };
      await wa(`Si vous souhaitez annuler votre commande, écrivez *annuler ma commande*. Sinon, dites-moi ce que vous voulez changer 😊`);
      return { replied: true, source: "modify_empty" };
    }

    // Vérifier le stock pour les nouveaux articles
    const stockErrs = await checkStock(newFound.map(f => ({ product: f.product, quantity: f.quantity })));
    if (stockErrs.length > 0) {
      await wa(buildStockErrorMsg(stockErrs));
      return { replied: true, source: "modify_stock_error" };
    }

    // Mettre à jour la commande via la route PATCH items (appel direct au modèle)
    const newTotal = updatedItems.reduce((s, i) => s + i.quantity * (i.unitPrice || 0), 0);
    const diff     = newTotal - (origTotal || 0);

    // Si supplément → repasser isPaid à false pour que le client doive repayer
    const dbUpdate = { items: updatedItems, totalAmount: newTotal, wasModified: true };
    if (wasPaid && diff > 0) dbUpdate.isPaid = false;
    await Order.findByIdAndUpdate(orderId, dbUpdate);
    socket.emit("order:updated", { id: orderId, totalAmount: newTotal, items: updatedItems, ...(wasPaid && diff > 0 ? { isPaid: false } : {}) });

    const ref5m = orderId.toString().slice(-5).toUpperCase();
    const newRecap = updatedItems.map(i =>
      `• *${i.product}* × ${i.quantity}${i.detail ? ` _(${i.detail})_` : ""} — ${(i.unitPrice * i.quantity).toLocaleString("fr-FR")} CFA`
    ).join("\n");

    // ── Notification de paiement après modification ───────────────────────────
    // Helper local : génère un lien PayDunya ou retourne null en cas d'échec
    const _tryPayLink = async (amount, orderRef) => {
      if (!isAdvancedPlan || amount <= 0) return null;
      try {
        const { createPayDunyaInvoice, buildPaymentMessage } = require("./paymentService");
        const { paymentLink, ref: invRef, mode } = await createPayDunyaInvoice({
          order: { ...existingOrder, totalAmount: amount },
          amount, clientPhone: from,
          paymentMethod: "wave", shopId, shopName, shopCity: shopInfo.city,
        });
        return buildPaymentMessage({ method: "wave", paymentLink, amount, ref: invRef, mode });
      } catch (_e) {
        console.error("❌ Lien paiement modif:", _e.message);
        return null;
      }
    };

    const _fallbackNumber = () => {
      if (shopInfo.wavePhone || shopInfo.orangeMoneyPhone) {
        const num = shopInfo.wavePhone || shopInfo.orangeMoneyPhone;
        const method = shopInfo.wavePhone ? "Wave" : "Orange Money";
        return `\nEnvoyez via *${method}* au : *${num}*`;
      }
      return "";
    };

    let payNote = "";

    if (wasPaid && diff > 0) {
      // Commande déjà payée + articles ajoutés → supplément
      const suppLink = await _tryPayLink(diff);
      payNote = `\n\n💳 *Supplément à régler : ${diff.toLocaleString("fr-FR")} CFA*`;
      if (suppLink) {
        payNote += `\n${suppLink}`;
        convState[from] = { shopId };
      } else {
        payNote += _fallbackNumber();
        convState[from] = { shopId, supplementOrderId: String(orderId), supplementAmount: diff };
      }

    } else if (wasPaid && diff < 0) {
      // Commande payée + articles retirés → remboursement
      payNote = `\n\n🔄 *Remboursement : ${Math.abs(diff).toLocaleString("fr-FR")} CFA* — la boutique vous contactera pour le retour.`;
      convState[from] = { shopId };

    } else if (!wasPaid && newTotal > 0) {
      // Commande non encore payée → envoyer le lien pour le nouveau total
      const payLink = await _tryPayLink(newTotal);
      if (payLink) {
        payNote = `\n\n💳 *Total à régler : ${newTotal.toLocaleString("fr-FR")} CFA*\n${payLink}`;
        convState[from] = { shopId };
      } else {
        const num = _fallbackNumber();
        if (num) payNote = `\n\n💳 *Total à régler : ${newTotal.toLocaleString("fr-FR")} CFA*${num}`;
        convState[from] = { shopId };
      }

    } else {
      convState[from] = { shopId };
    }

    await wa(
      `✅ *Commande #${ref5m} modifiée !*\n\n${newRecap}\n\n` +
      `💰 *Nouveau total : ${newTotal.toLocaleString("fr-FR")} CFA*` +
      `${payNote}`
    );
    return { replied: true, source: "modify_applied" };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 5m — Détecter intention de modification (Pro uniquement)
  // ══════════════════════════════════════════════════════════════════════════
  if (plan === "pro" && isModifyOrderIntent(body) && !state?.step) {
    const activeOrders = await Order.find({
      shopId, clientPhone: from,
      status: { $ne: "delivered" },
    }).sort({ createdAt: -1 }).lean();

    if (activeOrders.length === 0) {
      await wa(`Vous n'avez aucune commande active à modifier 😊\n\nPour passer une commande, écrivez *Je veux [produit]* 🛍️`);
      return { replied: true, source: "modify_no_order" };
    }

    if (activeOrders.length === 1) {
      // Une seule commande : afficher directement
      const o = activeOrders[0];
      const ref5 = o._id.toString().slice(-5).toUpperCase();
      const recap = (o.items || []).map(i =>
        `• *${i.product}* × ${i.quantity}${i.detail ? ` _(${i.detail})_` : ""} — ${(i.unitPrice * i.quantity).toLocaleString("fr-FR")} CFA`
      ).join("\n");
      convState[from] = { shopId, step: "awaiting_modify_changes", orderId: o._id, originalItems: o.items, wasPaid: !!o.isPaid, origTotal: o.totalAmount };
      await wa(
        `📦 *Commande #${ref5}*\n\n${recap}\n\n💰 *Total actuel : ${(o.totalAmount || 0).toLocaleString("fr-FR")} CFA*\n\n` +
        `Que souhaitez-vous modifier ?\n` +
        `_Ex : "ajouter 2 chemises noires", "enlever les jeans", "2 robes au lieu de 3"_\n\n` +
        `Tapez *annuler* pour ne rien changer.`
      );
      return { replied: true, source: "modify_order_shown" };
    }

    // Plusieurs commandes → vérifier si une référence est déjà dans le message
    const _inlineRef = extractOrderRef(body);
    if (_inlineRef) {
      const _direct = activeOrders.find(o => o._id.toString().slice(-5).toUpperCase() === _inlineRef.toUpperCase());
      if (_direct) {
        const _ref5d = _direct._id.toString().slice(-5).toUpperCase();
        const _recapD = (_direct.items || []).map(i =>
          `• *${i.product}* × ${i.quantity}${i.detail ? ` _(${i.detail})_` : ""} — ${(i.unitPrice * i.quantity).toLocaleString("fr-FR")} CFA`
        ).join("\n");
        convState[from] = { shopId, step: "awaiting_modify_changes", orderId: _direct._id, originalItems: _direct.items, wasPaid: !!_direct.isPaid, origTotal: _direct.totalAmount };
        await wa(
          `📦 *Commande #${_ref5d}*\n\n${_recapD}\n\n💰 *Total actuel : ${(_direct.totalAmount || 0).toLocaleString("fr-FR")} CFA*\n\n` +
          `Que souhaitez-vous modifier ?\n` +
          `_Ex : "ajouter 2 chemises noires", "enlever les jeans", "2 robes au lieu de 3"_\n\n` +
          `Tapez *annuler* pour ne rien changer.`
        );
        return { replied: true, source: "modify_order_shown" };
      }
    }

    // Pas de référence dans le message → demander
    convState[from] = { shopId, step: "awaiting_modify_ref" };
    const list = activeOrders.slice(0, 3).map(o =>
      `• *#${o._id.toString().slice(-5).toUpperCase()}* — ${o.items?.[0]?.product || "commande"} (${(o.totalAmount || 0).toLocaleString("fr-FR")} CFA)`
    ).join("\n");
    await wa(
      `Vous avez plusieurs commandes actives :\n\n${list}\n\n` +
      `Donnez-moi la référence (#XXXXX) de celle à modifier, ou tapez *0* pour annuler.`
    );
    return { replied: true, source: "modify_ref_asked" };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 5c-bis — Relancer une commande annulée
  // ══════════════════════════════════════════════════════════════════════════
  if (isAdvancedPlan && isReorderIntent(body)) {
    // 1. Chercher par référence explicite (#706DA)
    let cancelledOrder = null;
    const reorderRef = extractOrderRef(body);
    if (reorderRef) {
      const candidates = await Order.find({ shopId, clientPhone: from, status: "cancelled" }).lean();
      cancelledOrder = candidates.find(o => o._id.toString().slice(-5).toUpperCase() === reorderRef) || null;
    }
    // 2. Fallback : commande annulée la plus récente
    if (!cancelledOrder) {
      cancelledOrder = await Order.findOne({ shopId, clientPhone: from, status: "cancelled" }).sort({ createdAt: -1 });
    }

    if (cancelledOrder) {
      const ref5      = cancelledOrder._id.toString().slice(-5).toUpperCase();
      const firstItem = cancelledOrder.items?.[0]?.product || "votre article";
      convState[from] = {
        shopId, step: "awaiting_reorder_confirm",
        items: cancelledOrder.items, totalAmount: cancelledOrder.totalAmount,
        cancelledOrderId: cancelledOrder._id,
      };
      await wa(
        `Cette commande a été annulée 🛑\n\n` +
        `📦 *#${ref5}* — ${firstItem}\n` +
        `💰 *${(cancelledOrder.totalAmount || 0).toLocaleString("fr-FR")} CFA*\n\n` +
        `Vous voulez la relancer ? Dites simplement *oui* et je la recrée pour vous 😊\n\n_${shopName}_`
      );
      return { replied: true, source: "reorder_asked" };
    }
    // Aucune commande annulée → fall through vers ÉTAPE 5c
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 5c — Demande de statut d'une commande
  // ══════════════════════════════════════════════════════════════════════════
  if (isAdvancedPlan && isOrderStatusQuery(body)) {
    const STATUS_LABEL = {
      new:        "En attente de confirmation",
      processing: "En cours de préparation",
      delivered:  "Livrée",
      cancelled:  "Annulée",
    };

    // Chercher par référence si le client en a fourni une (#XXXXX)
    let order = null;
    const ref = extractOrderRef(body);
    if (ref) {
      const recent = await Order.find({ shopId, clientPhone: from }).sort({ createdAt: -1 }).limit(30).lean();
      order = recent.find(o => o._id.toString().slice(-5).toUpperCase() === ref) || null;
    }

    // Sinon → dernière commande en cours, puis la plus récente
    if (!order) {
      order = await Order.findOne({ shopId, clientPhone: from, status: { $in: ["new","processing"] } })
        .sort({ createdAt: -1 }).lean();
    }
    if (!order) {
      order = await Order.findOne({ shopId, clientPhone: from })
        .sort({ createdAt: -1 }).lean();
    }

    if (order) {
      // Construire le contexte commande pour l'AI
      const orderInfo = {
        ref:           order._id.toString().slice(-5).toUpperCase(),
        status:        STATUS_LABEL[order.status] || order.status,
        statusRaw:     order.status,
        isPaid:        order.isPaid === true,
        paidAt:        order.paidAt ? new Date(order.paidAt).toLocaleDateString("fr-FR", { day:"2-digit", month:"long" }) : null,
        paymentMethod: order.paymentMethod || "unknown",
        date:          new Date(order.createdAt).toLocaleDateString("fr-FR", { day:"2-digit", month:"long", year:"numeric" }),
        items:         (order.items || []).map(i => `${i.product} × ${i.quantity}`).join(", "),
        totalAmount:   (order.totalAmount || 0).toLocaleString("fr-FR") + " CFA",
        notes:         order.notes || null,
      };

      const catalog = await Product.find({ owner: shopId, isAvailable: true }).lean();
      const rules   = await AutoReply.find({ owner: shopId, isActive: true }).sort({ priority: -1 });
      const aiReply = await generateBotResponse(from, body, {
        catalog, shopName, shopCity: shopInfo.city, autoReplies: rules,
        plan: shopInfo.plan, shopId: String(shopId), orderInfo,
        wavePhone:        isAdvancedPlan ? shopInfo.wavePhone        : null,
        orangeMoneyPhone: isAdvancedPlan ? shopInfo.orangeMoneyPhone : null,
        livreurs:         isAdvancedPlan ? shopInfo.livreurs         : [],
      });

      if (aiReply) {
        await wa(aiReply);
        socket.emit("bot:replied", { from, body, reply: aiReply, source: "order_status_ai" });
        return { replied: true, source: "order_status_ai" };
      }
    }

    // Aucune commande trouvée ou AI silencieux → message par défaut
    await wa(
      `Vous n'avez aucune commande enregistrée pour le moment.\n\n` +
      `Pour passer une commande, écrivez *Je veux [produit]* 🛍️\n\n_${shopName}_`
    );
    return { replied: true, source: "order_status_none" };
  }

  // Plan FREE : intercepter les questions de statut commande avant qu'elles atteignent l'IA
  if (!isAdvancedPlan && isOrderStatusQuery(body)) {
    await wa(`Pour connaître le statut de votre commande, contactez directement la boutique. 😊`);
    return { replied: true, source: "order_status_unavailable" };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 5e — Client affirme avoir payé → demander une preuve (tous plans)
  // ══════════════════════════════════════════════════════════════════════════
  if (isPaymentClaimMessage(body)) {
    const unpaidOrder = await Order.findOne({
      shopId,
      clientPhone: from,
      isPaid:  { $ne: true },
      status:  { $nin: ["cancelled", "delivered"] },
    }).sort({ createdAt: -1 });

    if (unpaidOrder) {
      const ref5 = unpaidOrder._id.toString().slice(-5).toUpperCase();
      if (plan === "pro") {
        // Pro : demander la capture directement ici
        await wa(rnd([
          `Merci pour votre retour 🙏 Pour valider votre paiement sur la commande *#${ref5}*, envoyez-nous simplement la *capture d'écran* de votre virement ici. On confirme dès réception 📸`,
          `Super ! Pour qu'on valide votre paiement sur la commande *#${ref5}*, partagez-nous juste une capture de la transaction 📸 Ça prend 2 secondes et on confirme tout de suite 🙏`,
          `Bien noté ! Envoyez-nous la *capture de votre paiement* pour la commande *#${ref5}* et on s'occupe du reste immédiatement 📸`,
        ]));
      } else {
        // Starter / Free : rediriger vers le vendeur
        await wa(rnd([
          `Merci de nous avoir informés 🙏 Pour confirmer votre paiement sur la commande *#${ref5}*, veuillez contacter directement la boutique qui va vérifier et valider de son côté.`,
          `C'est noté ! Pour valider votre paiement sur la commande *#${ref5}*, merci de vous rapprocher directement de la boutique. Ils feront la confirmation de leur côté 😊`,
          `Merci pour l'info 🙏 La boutique va vérifier votre paiement pour la commande *#${ref5}*. Contactez-les directement si vous avez besoin de confirmation rapide.`,
        ]));
      }
      return { replied: true, source: "payment_claim_ask_proof" };
    }
    // Pas de commande non payée → l'IA répond (fall through)
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 5f — Accusé de réception / remerciement simple (sans état actif)
  // Ex: "Okay", "Merci", "D'accord", "👍" après une confirmation du bot
  // ══════════════════════════════════════════════════════════════════════════
  if (!state?.step && isAcknowledgement(body)) {
    const t = body.toLowerCase();
    const isWaiting = ["en attente","à l'écoute","a l'ecoute","j'attends","j'attend","je patiente","suis en attente","suis à l'écoute"].some(k => t.includes(k));
    if (isWaiting) {
      await wa(rnd([
        `Bien noté 🙏 On revient vers vous très bientôt !`,
        `Parfait ! On est sur le coup, on vous contacte dès que possible 🚀`,
        `Compris ! On ne vous oublie pas 😊 Patience encore un peu !`,
        `On revient vers vous rapidement, merci pour votre patience 🙏`,
      ]));
    } else {
      await wa(rnd([
        `De rien 😊 N'hésitez pas si vous avez besoin d'autre chose !`,
        `Avec plaisir 🙏 Je suis là si vous avez des questions !`,
        `Parfait ! À votre service 😊`,
        `😊 N'hésitez pas à revenir si vous avez besoin de quelque chose !`,
        `Avec plaisir ! On est là pour vous 🙏`,
      ]));
    }
    return { replied: true, source: "acknowledgement" };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 6 — Règles automatiques (bonjour, horaires, livraison…)
  //           + intentions détectées
  // ══════════════════════════════════════════════════════════════════════════

  // 6a. Question sur un produit précis / prix / disponibilité
  const priceKws = ["prix","combien","coûte","coute","tarif","cher","disponible","existe","avez-vous","vous avez",
                    "niata la","nata la","dafa seer","am na","amna"];
  if (priceKws.some(k => body.toLowerCase().includes(k))) {
    const isAboutOrders = ["commande","livr","historique","achat","livraison"].some(k => body.toLowerCase().includes(k));
    if (!isAboutOrders) {
      // Plan Pro → envoyer le lien catalogue directement pour toute demande d'info produit
      if (plan === "pro" && shopInfo.shopCode) {
        const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
        const catalogLink = `${frontendUrl}/catalogue/${shopInfo.shopCode}`;
        await wa(
          `🛍️ Retrouvez tous nos produits avec photos et prix ici :\n${catalogLink}\n\n` +
          `Cliquez sur *Je veux* sur le produit de votre choix pour commander directement ! 😊`
        );
        return { replied: true, source: "catalog_link_pro" };
      }
      // Free / Starter → réponse produit précis ou catalogue texte
      const hintProduct = await findProductInCatalog(body, shopId);
      if (hintProduct) {
        const priceResp = await buildPriceResponse(body, shopId);
        convState[from] = { shopId, step: "awaiting_product_quantity", hintProduct };
        await wa(priceResp);
        return { replied:true, source:"catalog_price" };
      }
      if (plan !== "pro") {
        const catalog = await buildCatalogMessage(shopId);
        if (catalog) {
          await wa(catalog);
          return { replied:true, source:"catalog_full" };
        }
      }
    }
    // Commandes/livraisons → fall through vers l'IA
  }

  // 6b. Demande de catalogue complet (français + wolof)
  const catalogKws = [
    "catalogue","produits","articles","liste","menu","qu'est-ce",
    "lan guen am","lan gen am","lan am na","lan dafa am","nak am na",
    "dafa am lan","am na lan","lan nga am","génn am","genn am",
  ];
  if (catalogKws.some(k => body.toLowerCase().includes(k))) {
    // Plan Pro → lien catalogue pour toute demande d'info boutique/produits/catalogue
    if (plan === "pro" && shopInfo.shopCode) {
      const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
      const catalogLink = `${frontendUrl}/catalogue/${shopInfo.shopCode}`;
      await wa(
        `🛍️ *Catalogue ${shopName}*\n\n` +
        `Découvrez tous nos produits avec photos et prix :\n` +
        `${catalogLink}\n\n` +
        `Cliquez sur *Je veux* sur le produit souhaité pour commander directement ! 😊`
      );
      return { replied: true, source: "catalog_link_pro" };
    }

    // Plan Starter → lien catalogue seulement si le client le demande explicitement
    if (plan === "starter" && shopInfo.shopCode) {
      const t = body.toLowerCase();
      const wantsLink = ["lien","link","page","url","site","image","photo","voir"].some(k => t.includes(k));
      if (wantsLink) {
        const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
        const catalogLink = `${frontendUrl}/catalogue/${shopInfo.shopCode}`;
        await wa(
          `🛍️ *Catalogue ${shopName}*\n\n` +
          `Voici notre page catalogue avec toutes les photos et prix :\n` +
          `${catalogLink}\n\n` +
          `Cliquez sur *Je veux* pour commander directement ! 😊`
        );
        return { replied: true, source: "catalog_link_starter" };
      }
    }

    // Free / Starter (sans demande de lien) → catalogue texte classique
    if (plan !== "pro") {
      const catalog = await buildCatalogMessage(shopId);
      if (catalog) {
        await wa(catalog);
        return { replied:true, source:"catalog_full" };
      }
    }
  }

  // 6c. Intention de commande → extraire produit(s) ou demander
  // Note : isModifyOrderIntent est vérifié avant (ÉTAPE 5m) et retourne tôt pour le plan Pro.
  // isOrderIntent("je veux rajouter") reste true mais ne doit pas créer une commande si modify détecté.
  if (isOrderIntent(body) && !(plan === "pro" && isModifyOrderIntent(body) && !state?.step)) {
    const found = await extractMultipleProducts(body, shopId);

    if (found.length > 0) {
      // Vérification du stock immédiate (tous plans)
      const stockErrors = await checkStock(found);
      if (stockErrors.length > 0) {
        await wa(buildStockErrorMsg(stockErrors));
        return { replied: true, source: "order_stock_error" };
      }

      // Détecter si certains produits demandés n'ont pas été trouvés
      const _partial6c = hasPartialMatch(body, found.length);

      const total = found.reduce((s, { product, quantity }) => s + effectivePrice(product, quantity) * quantity, 0);
      const recap = found.map(({ product, quantity }) =>
        `• *${product.name}* × ${quantity} — ${(effectivePrice(product, quantity) * quantity).toLocaleString("fr-FR")} CFA`
      ).join("\n");

      if (!_partial6c) {
        const _autoOrder6 = await tryAutoFinalizeOrder(from, cl, shopId, found);
        if (_autoOrder6) {
          const _ref6 = _autoOrder6._id.toString().slice(-5).toUpperCase();
          await wa(`✅ *Commande #${_ref6} enregistrée !*\n\n${recap}\n\n💰 *Total : ${total.toLocaleString("fr-FR")} CFA*\n\nMême adresse de livraison qu'habituellement 😊\nPour payer : *Je veux payer ma commande* 🔗\n\n_${shopName}_`);
          return { replied: true, source: "order_created_auto", orderCreated: _autoOrder6 };
        }
      }

      if (_partial6c) {
        convState[from] = { shopId, step: "awaiting_product_quantity", items: found };
      } else {
        convState[from] = { shopId, step: "awaiting_order_details", items: found };
      }

      const _aiCtx6c = await getOrderFlowAIContext(shopId, shopInfo, isAdvancedPlan);
      const _ai6c = await generateBotResponse(from, body, {
        ..._aiCtx6c,
        orderFlowContext: {
          stage: "product_selected",
          foundItems: found.map(f => ({ name: f.product.name, qty: f.quantity, price: effectivePrice(f.product, f.quantity), subtotal: effectivePrice(f.product, f.quantity) * f.quantity })),
          totalAmount: total,
          partialMatch: _partial6c,
        },
      });
      const _fb6c = _partial6c
        ? `J'ai trouvé :\n\n${recap}\n\nPouvez-vous préciser les autres produits souhaités ?`
        : `✅ *Récapitulatif :*\n\n${recap}\n\n💰 *Total : ${total.toLocaleString("fr-FR")} CFA*\n\nPour finaliser :\nVotre nom complet, adresse de livraison et mode de paiement (Wave / Orange Money / Espèces)\n\nNous confirmons sous 30 minutes ✅`;
      await wa(_ai6c || _fb6c);
      return { replied: true, source: "order_started" };
    } else if (isStrongOrderIntent(body)) {
      // Intention forte sans produit précis → lien catalogue si dispo, sinon texte
      convState[from] = { shopId, step: "awaiting_product_quantity" };
      if (shopInfo.shopCode) {
        const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
        const catalogLink = `${frontendUrl}/catalogue/${shopInfo.shopCode}`;
        await wa(rnd([
          `Avec plaisir ! 😊 Voici notre catalogue avec tous les produits et prix :\n\n🛍️ ${catalogLink}\n\nCliquez sur *Je veux* sur le produit de votre choix pour commander directement !`,
          `Bien sûr ! Retrouvez tous nos produits ici :\n\n🛍️ ${catalogLink}\n\nSélectionnez ce qui vous intéresse et cliquez *Je veux* pour passer commande 😊`,
          `Super ! Voici le lien de notre catalogue :\n\n🛍️ ${catalogLink}\n\nChoisissez votre produit et cliquez *Je veux* pour commander directement 🛒`,
        ]));
        return { replied: true, source: "order_started_catalog_link" };
      }
      // Pas de shopCode → catalogue texte classique
      const catalog = await buildCatalogMessage(shopId);
      await wa(
        `Avec plaisir ! 🛍️\n\n` +
        (catalog || "Voici nos produits :") +
        `\n\nQuel(s) produit(s) souhaitez-vous commander et en quelle quantité ?\n` +
        `_Exemple : "2 MacBook et 3 Asus"_`
      );
      return { replied: true, source: "order_started" };
    }
    // "je veux" seul sans produit ni phrase forte → lien catalogue si dispo
    if (isOrderIntent(body) && shopInfo.shopCode) {
      const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
      const catalogLink = `${frontendUrl}/catalogue/${shopInfo.shopCode}`;
      convState[from] = { shopId, step: "awaiting_product_quantity" };
      await wa(rnd([
        `Bien sûr ! Voici notre catalogue :\n\n🛍️ ${catalogLink}\n\nCliquez sur *Je veux* pour commander directement 😊`,
        `Avec plaisir ! Retrouvez tous nos produits ici :\n\n🛍️ ${catalogLink}\n\nSélectionnez ce qui vous intéresse 🛒`,
      ]));
      return { replied: true, source: "order_intent_catalog_link" };
    }
  }

  // 6d. Règles automatiques statiques (bonjour, horaires, livraison…)
  // Plan Pro → l'IA utilise les AutoReplies comme contexte (réponse plus fluide, pas de déclenchement aveugle)
  const text  = body.toLowerCase().trim();
  const rules = await AutoReply.find({ owner: shopId, isActive: true }).sort({ priority:-1 });
  if (plan !== "pro") {
    for (const rule of rules) {
      if (rule.keywords.some(kw => text.includes(kw.toLowerCase()))) {
        await AutoReply.findByIdAndUpdate(rule._id, { $inc: { triggerCount:1 } });
        await wa(rule.response);
        socket.emit("bot:replied", { from, body, reply: rule.response });
        return { replied:true, source:"auto_rule" };
      }
    }
  }

  // 6e. Demande de contact livreur → numéro précis selon la commande assignée
  if (isAdvancedPlan) {
    const _t = body.toLowerCase();
    const _mentionsLivreur = _t.includes("livreur");
    const _wantsContact = [
      "numéro","numero","num","contact","appel","joindre","téléphone","telephone","tel",
    ].some(k => _t.includes(k));
    if (_mentionsLivreur && _wantsContact) {
      const assignedOrder = await Order.findOne({
        shopId,
        clientPhone: from,
        status:      { $in: ["new", "paid", "processing"] },
        "assignedLivreur.phone": { $nin: [null, ""] },
      }).sort({ createdAt: -1 });

      // Toutes les commandes actives du client pour cette boutique
      const activeOrders = await Order.find({
        shopId,
        clientPhone: from,
        status: { $in: ["new", "paid", "processing"] },
      }).sort({ createdAt: -1 });

      if (activeOrders.length === 0) {
        // Aucune commande active → message générique
        const msg =
          `🛵 Vous n'avez aucune commande en cours de livraison pour le moment. 😊`;
        await wa(msg);
        socket.emit("bot:replied", { from, body, reply: msg, source: "livreur_no_order" });
        return { replied: true, source: "livreur_no_order" };
      }

      if (activeOrders.length === 1) {
        const o    = activeOrders[0];
        const ref5 = o._id.toString().slice(-5).toUpperCase();
        if (o.assignedLivreur?.phone) {
          const msg =
            `🛵 Votre commande *#${ref5}* est prise en charge par *${o.assignedLivreur.name}*.\n\n` +
            `Vous pouvez le contacter directement : 📞 *${o.assignedLivreur.phone}*`;
          await wa(msg);
          socket.emit("bot:replied", { from, body, reply: msg, source: "livreur_contact" });
        } else {
          const msg =
            `🛵 Votre commande *#${ref5}* n'a pas encore été assignée à un livreur.\n\n` +
            `Vous serez informé dès qu'un livreur prend en charge votre colis. 😊`;
          await wa(msg);
          socket.emit("bot:replied", { from, body, reply: msg, source: "livreur_not_assigned" });
        }
        return { replied: true, source: "livreur_contact" };
      }

      // Plusieurs commandes actives → liste détaillée
      const lines = activeOrders.map((o) => {
        const ref5 = o._id.toString().slice(-5).toUpperCase();
        if (o.assignedLivreur?.phone) {
          return `• Commande *#${ref5}* — *${o.assignedLivreur.name}* 📞 *${o.assignedLivreur.phone}*`;
        }
        return `• Commande *#${ref5}* — pas encore assignée à un livreur`;
      });
      const multiMsg =
        `🛵 Vous avez *${activeOrders.length} commandes* en cours :\n\n` +
        lines.join("\n");
      await wa(multiMsg);
      socket.emit("bot:replied", { from, body, reply: multiMsg, source: "livreur_contact_multi" });
      return { replied: true, source: "livreur_contact_multi" };
    }
  }

  // 6f. Aucune règle → réponse AI (Groq/OpenAI) — avec catalogue + auto-replies en contexte
  try {
    const catalog = await Product.find({ owner: shopId, isAvailable: true }).lean();

    // Si le message contient une référence commande (#XXXXX), passer les vraies données à l'IA
    // pour éviter qu'elle invente si la commande existe ou pas.
    let _refOrderInfo = null;
    const _refInMsg = extractOrderRef(body);
    if (_refInMsg && isAdvancedPlan) {
      const _allRecent = await Order.find({ shopId, clientPhone: from }).sort({ createdAt: -1 }).limit(30).lean();
      const _matched   = _allRecent.find(o => o._id.toString().slice(-5).toUpperCase() === _refInMsg);
      if (_matched) {
        const STATUS_LABEL_AI = { new: "En attente", paid: "Payée", processing: "En cours de préparation", delivered: "Livrée", cancelled: "Annulée" };
        _refOrderInfo = {
          ref:         _matched._id.toString().slice(-5).toUpperCase(),
          status:      STATUS_LABEL_AI[_matched.status] || _matched.status,
          statusRaw:   _matched.status,
          isPaid:      _matched.isPaid === true,
          items:       (_matched.items || []).map(i => `${i.product} × ${i.quantity}`).join(", "),
          totalAmount: (_matched.totalAmount || 0).toLocaleString("fr-FR") + " CFA",
          date:        new Date(_matched.createdAt).toLocaleDateString("fr-FR", { day:"2-digit", month:"long", year:"numeric" }),
        };
      }
    }

    const aiReply = await generateBotResponse(from, body, {
      catalog,
      shopName,
      shopCity: shopInfo.city,
      autoReplies: rules,
      plan: shopInfo.plan,
      shopId: String(shopId),
      wavePhone:        isAdvancedPlan ? shopInfo.wavePhone        : null,
      orangeMoneyPhone: isAdvancedPlan ? shopInfo.orangeMoneyPhone : null,
      livreurs:         isAdvancedPlan ? shopInfo.livreurs         : [],
      aiSettings:       shopInfo.aiSettings || {},
      ...(_refOrderInfo ? { orderInfo: _refOrderInfo } : {}),
    });

    if (aiReply) {
      await wa( aiReply);
      socket.emit("bot:replied", { from, body, reply: aiReply, source: "ai" });
      return { replied: true, source: "ai" };
    }
  } catch (aiErr) {
    console.error("❌ AI fallback error:", aiErr.message);
  }

  // Aucune réponse AI → escalade humain
  socket.emit("message:needsHuman", { from, body });
  return { replied:false, source:"none", needsHuman:true };
}

function clearShopCache(shopId) {
  if (shopId) delete _shopCache[String(shopId)];
}

// Lie un numéro de téléphone à une boutique sans écraser une conversation en cours.
// Utilisé par le broadcast et les rappels pour que les réponses clients soient bien routées.
function setPendingOrderReminder(phone, orderId) {
  if (!convState[phone]) convState[phone] = {};
  convState[phone].pendingReminderId = String(orderId);
}

function setPendingReview(phone, shopId, orderId) {
  convState[phone] = {
    ...(convState[phone] || {}),
    shopId:        String(shopId),
    step:          "awaiting_review",
    reviewOrderId: String(orderId),
    reviewExpiry:  Date.now() + 48 * 60 * 60 * 1000, // 48h
  };
}

function setConvShop(phone, shopId) {
  const current = convState[phone];
  if (!current || !current.step) {
    convState[phone] = { shopId: String(shopId) };
  }
}

module.exports = { handleInbound, sendWhatsApp, sendWhatsAppTemplate, sendWhatsAppAuto, isWithin24h, upsertClient, clearShopCache, setConvShop, setPendingOrderReminder, setPendingReview };
