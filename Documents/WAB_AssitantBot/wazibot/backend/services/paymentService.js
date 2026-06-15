/**
 * Service Paiement — PayDunya
 *
 * PayDunya est une passerelle de paiement africaine qui supporte :
 *   ✅ Wave Sénégal
 *   ✅ Orange Money Sénégal
 *   ✅ Free Money
 *   ✅ Cartes bancaires (Visa/Mastercard)
 *
 * Docs    : https://paydunya.com/developers
 * Sandbox : https://paydunya.com/developers/test
 *
 * Variables .env requises :
 *   PAYDUNYA_MASTER_KEY
 *   PAYDUNYA_PRIVATE_KEY
 *   PAYDUNYA_TOKEN
 *   PAYDUNYA_PUBLIC_KEY
 *   PAYDUNYA_MODE=test|live         (défaut: test)
 *   BACKEND_URL=https://...ngrok    (pour les callbacks)
 */

const axios   = require("axios");
const Payment = require("../models/Payment");
const Order   = require("../models/Order");
const Client  = require("../models/Client");
const User    = require("../models/User");
const { sendWhatsApp } = require("./botService");

// ─── Config PayDunya ──────────────────────────────────────────────────────────
function getPayDunyaConfig() {
  const mode = process.env.PAYDUNYA_MODE || "test";
  const baseURL = mode === "live"
    ? "https://app.paydunya.com/api/v1"
    : "https://app.paydunya.com/sandbox-api/v1";

  const masterKey  = process.env.PAYDUNYA_MASTER_KEY;
  const privateKey = process.env.PAYDUNYA_PRIVATE_KEY;
  const token      = process.env.PAYDUNYA_TOKEN;
  const publicKey  = process.env.PAYDUNYA_PUBLIC_KEY;

  if (!masterKey || !privateKey || !token || !publicKey) {
    const missing = [
      !masterKey  && "PAYDUNYA_MASTER_KEY",
      !privateKey && "PAYDUNYA_PRIVATE_KEY",
      !token      && "PAYDUNYA_TOKEN",
      !publicKey  && "PAYDUNYA_PUBLIC_KEY",
    ].filter(Boolean).join(", ");
    throw new Error(`Variables PayDunya manquantes dans backend/.env : ${missing}`);
  }

  return { baseURL, masterKey, privateKey, token, publicKey, mode };
}

// ─── Créer une facture de paiement PayDunya ───────────────────────────────────
async function createPayDunyaInvoice({ order, amount, clientPhone, paymentMethod, shopId, shopName, shopCity }) {
  // Déduplication : réutiliser le lien existant si un paiement pending existe déjà pour cette commande
  const existing = await Payment.findOne({ order: order._id, status: "pending", paymentLink: { $ne: null } });
  if (existing) {
    const { mode } = getPayDunyaConfig();
    console.log(`♻️ Lien PayDunya réutilisé pour commande ${order._id} (${existing.externalRef})`);
    return { payment: existing, paymentLink: existing.paymentLink, ref: existing.externalRef, invoiceToken: existing.invoiceToken, mode };
  }

  const { baseURL, masterKey, privateKey, token, publicKey, mode } = getPayDunyaConfig();
  const backendUrl = process.env.BACKEND_URL || "http://localhost:4000";
  const ref = `WAZIBOT-${order._id.toString().slice(-8).toUpperCase()}`;

  // ── Corps de la requête PayDunya ──
  const body = {
    invoice: {
      total_amount: amount,
      description: `Commande WaziBot — Réf: ${ref}`,
    },
    store: {
      name: shopName || process.env.SHOP_NAME || "WaziBot Boutique",
      tagline: "Paiement sécurisé",
      postal_address: shopCity || process.env.SHOP_CITY || "Dakar, Sénégal",
    },
    actions: {
      cancel_url:  `${backendUrl}/api/payments/cancel`,
      return_url:  `${backendUrl}/api/payments/success?ref=${ref}`,
      callback_url:`${backendUrl}/api/payments/callback`,
    },
    custom_data: {
      order_id:     order._id.toString(),
      client_phone: clientPhone,
      ref,
    },
  };

  const response = await axios.post(
    `${baseURL}/checkout-invoice/create`,
    body,
    {
      headers: {
        "Content-Type":        "application/json",
        "PAYDUNYA-MASTER-KEY":  masterKey,
        "PAYDUNYA-PRIVATE-KEY": privateKey,
        "PAYDUNYA-TOKEN":       token,
        "PAYDUNYA-PUBLIC-KEY":  publicKey,
      },
    }
  );

  if (response.data.response_code !== "00") {
    throw new Error(`PayDunya error: ${response.data.response_text}`);
  }

  // Log complet pour voir tous les champs retournés
  console.log("PayDunya raw response:", JSON.stringify(response.data));

  const invoiceToken = response.data.token;
  if (!invoiceToken) {
    throw new Error("PayDunya n'a pas retourne de token. Reponse: " + JSON.stringify(response.data));
  }

  // D'apres la doc PayDunya officielle, l'URL de paiement est dans response_text :
  // { "response_code":"00",
  //   "response_text":"https://app.paydunya.com/sandbox-checkout/invoice/test_xxx",
  //   "token":"test_xxx" }
  //
  // Fallback : construction manuelle si response_text n'est pas une URL
  const checkoutBase = mode === "live"
    ? "https://app.paydunya.com/checkout/invoice"
    : "https://app.paydunya.com/sandbox-checkout/invoice";

  const responseText = response.data.response_text || "";
  const checkout_url = responseText.startsWith("http")
    ? responseText                          // cas normal : PayDunya met l'URL dans response_text
    : `${checkoutBase}/${invoiceToken}`;    // fallback si response_text est un message texte

  console.log("PayDunya invoice OK (" + mode + ") token=" + invoiceToken + " url=" + checkout_url);

  const payment = await Payment.create({
    shopId:      shopId || order.shopId || null,
    order:       order._id,
    client:      order.client,
    amount,
    method:      paymentMethod || "wave",
    status:      "pending",
    externalRef: ref,
    payerPhone:  clientPhone,
    paymentLink:  checkout_url,
    invoiceToken: invoiceToken,
  });

  return { payment, paymentLink: checkout_url, ref, invoiceToken, mode };
}

// ─── Wave via PayDunya ────────────────────────────────────────────────────────
async function createWavePayment({ order, amount, clientPhone, shopId, shopName, shopCity }) {
  return createPayDunyaInvoice({ order, amount, clientPhone, paymentMethod: "wave", shopId, shopName, shopCity });
}

// ─── Orange Money via PayDunya ────────────────────────────────────────────────
async function createOrangeMoneyPayment({ order, amount, clientPhone, shopId, shopName, shopCity }) {
  return createPayDunyaInvoice({ order, amount, clientPhone, paymentMethod: "orange_money", shopId, shopName, shopCity });
}

// ─── Vérifier le statut d'un paiement PayDunya ───────────────────────────────
async function checkPayDunyaStatus(invoiceToken) {
  const { baseURL, masterKey, privateKey, token, publicKey } = getPayDunyaConfig();

  const response = await axios.get(
    `${baseURL}/checkout-invoice/details/${invoiceToken}`,
    {
      headers: {
        "PAYDUNYA-MASTER-KEY":  masterKey,
        "PAYDUNYA-PRIVATE-KEY": privateKey,
        "PAYDUNYA-TOKEN":       token,
        "PAYDUNYA-PUBLIC-KEY":  publicKey,
      },
    }
  );
  return response.data;
}

// ─── Confirmer un paiement (via callback PayDunya) ────────────────────────────
async function confirmPayment(externalRef, rawData) {
  const payment = await Payment.findOne({ externalRef });
  if (!payment) throw new Error(`Paiement ${externalRef} introuvable`);

  payment.status = "completed";
  payment.paidAt = new Date();
  await payment.save();

  // Récupérer le plan avant de mettre à jour la commande
  let shop = null;
  if (payment.shopId) {
    shop = await User.findById(payment.shopId)
      .select("whatsappNumber shopName plan").lean();
  }

  // Pro → confirmation automatique (processing), Free/Starter → payée (confirmation manuelle)
  const isProPlan = shop?.plan === "pro";
  const newStatus = isProPlan ? "processing" : "paid";

  const orderDoc = await Order.findByIdAndUpdate(
    payment.order,
    { status: newStatus, paymentMethod: payment.method, isPaid: true, paidAt: new Date() },
    { new: true }
  ).lean();

  // Mettre à jour l'activité du client (totalSpent uniquement à la livraison via orders.js)
  if (payment.client) {
    await Client.findByIdAndUpdate(payment.client, {
      lastActivity: new Date(),
    });
  }

  // Notifier le vendeur ET le client par WhatsApp
  if (payment.shopId && shop) {
    try {
      const methodNames = { wave: "🌊 Wave", orange_money: "🟠 Orange Money", cash: "💵 Espèces" };
      const methodLabel = methodNames[payment.method] || payment.method;
      const amountStr   = Number(payment.amount).toLocaleString("fr-FR");
      const clientPhone = (payment.payerPhone || "").replace("whatsapp:", "");
      const ref5        = payment.order.toString().slice(-5).toUpperCase();

      // ── Notification vendeur ──────────────────────────────────────────────
      if (shop.whatsappNumber) {
        const statusNote = isProPlan
          ? `✅ La commande *#${ref5}* est automatiquement *confirmée et en cours de préparation* (plan Pro).`
          : `✅ La commande *#${ref5}* est marquée *Payée* — confirmez-la manuellement pour notifier le client.`;
        const vendorMsg =
          `💰 *Paiement reçu !*\n\n` +
          `Le client *${clientPhone || "inconnu"}* vient de payer sa commande.\n\n` +
          `• Montant : *${amountStr} CFA*\n` +
          `• Méthode : ${methodLabel}\n` +
          `• Réf : \`${externalRef}\`\n\n` +
          statusNote;
        await sendWhatsApp(shop.whatsappNumber, vendorMsg, payment.shopId).catch((e) =>
          console.error("Notif vendeur WhatsApp échouée:", e.message)
        );
      }

      // ── Notification client (plan PRO uniquement) ─────────────────────────
      if (isProPlan && clientPhone) {
        const shopName    = shop.shopName || "La boutique";
        const modifiedTag = orderDoc?.wasModified ? " _(modifiée)_" : "";
        const clientMsg =
          `✅ *Commande confirmée !*\n\n` +
          `Votre paiement de *${amountStr} CFA* par ${methodLabel} a bien été reçu.\n\n` +
          `📦 Commande *#${ref5}*${modifiedTag} confirmée — en cours de préparation.\n` +
          `Nous vous contactons très bientôt pour la livraison 🚚\n\n` +
          `Merci pour votre confiance 🙏\n\n_${shopName}_`;
        await sendWhatsApp(clientPhone, clientMsg, payment.shopId).catch((e) =>
          console.error("Notif client paiement WhatsApp échouée:", e.message)
        );
      }

    } catch (err) {
      console.error("Notif paiement échouée:", err.message);
    }
  }

  return payment;
}

// ─── Message WhatsApp avec lien PayDunya ─────────────────────────────────────
function buildPaymentMessage({ method, paymentLink, amount, ref, mode }) {
  const amountStr = Number(amount).toLocaleString("fr-FR");
  const isSandbox = mode === "test";
  const methodName = method === "wave" ? "🌊 Wave" : "🟠 Orange Money";

  return (
    `${methodName} · *${amountStr} CFA*\n\n` +
    `Cliquez sur le lien pour payer en toute sécurité :\n` +
    `${paymentLink}\n\n` +
    `Référence : *${ref}*\n` +
    (isSandbox ? `_⚠️ Mode test — aucun vrai débit_\n` : "") +
    `_Paiement sécurisé par PayDunya_ 🔒`
  );
}

module.exports = {
  createPayDunyaInvoice,
  createWavePayment,
  createOrangeMoneyPayment,
  confirmPayment,
  checkPayDunyaStatus,
  buildPaymentMessage,
};
