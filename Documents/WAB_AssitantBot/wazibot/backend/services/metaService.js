const axios = require("axios");

const META_URL = `https://graph.facebook.com/v19.0`;

// Erreurs réseau transitoires qui méritent une retry
const RETRYABLE = new Set(["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN"]);

async function withRetry(fn, retries = 2, delayMs = 1500) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const isRetryable = RETRYABLE.has(err.code) || (err.response?.status >= 500);
      if (isRetryable && attempt < retries) {
        const wait = delayMs * (attempt + 1);
        console.warn(`⚠️ Meta API erreur transitoire (${err.code || err.response?.status}), retry ${attempt + 1}/${retries} dans ${wait}ms...`);
        await new Promise(r => setTimeout(r, wait));
      } else {
        throw err;
      }
    }
  }
}

// creds = { phoneId, token } — si fourni, utilise les credentials propres de la boutique
// Sinon, fallback sur les variables d'environnement globales (numéro partagé WaziBot)
async function sendMetaMessage(to, body, creds = {}) {
  const phoneId = creds.phoneId || process.env.WHATSAPP_PHONE_ID;
  const token   = creds.token   || process.env.WHATSAPP_TOKEN;

  if (!phoneId || !token) {
    throw new Error("WHATSAPP_PHONE_ID ou WHATSAPP_TOKEN manquant (env ou config boutique)");
  }

  const cleanPhone = to.replace(/whatsapp:|\+|\s/g, "");

  const response = await withRetry(() => axios.post(
    `${META_URL}/${phoneId}/messages`,
    {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: cleanPhone,
      type: "text",
      text: { preview_url: false, body },
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      timeout: 10000,
    }
  ));

  return response.data;
}

async function sendMetaImage(to, imageUrl, caption, creds = {}) {
  const phoneId = creds.phoneId || process.env.WHATSAPP_PHONE_ID;
  const token   = creds.token   || process.env.WHATSAPP_TOKEN;
  const cleanPhone = to.replace(/whatsapp:|\+|\s/g, "");

  const response = await withRetry(() => axios.post(
    `${META_URL}/${phoneId}/messages`,
    {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: cleanPhone,
      type: "image",
      image: { link: imageUrl, caption },
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      timeout: 10000,
    }
  ));

  return response.data;
}

async function sendMetaButtons(to, bodyText, buttons, creds = {}) {
  const phoneId = creds.phoneId || process.env.WHATSAPP_PHONE_ID;
  const token   = creds.token   || process.env.WHATSAPP_TOKEN;
  const cleanPhone = to.replace(/whatsapp:|\+|\s/g, "");

  const response = await withRetry(() => axios.post(
    `${META_URL}/${phoneId}/messages`,
    {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: cleanPhone,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: bodyText },
        action: {
          buttons: buttons.map((b) => ({
            type: "reply",
            reply: { id: b.id, title: b.title },
          })),
        },
      },
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      timeout: 10000,
    }
  ));

  return response.data;
}

function verifyWebhook(req, res) {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    console.log("✅ Meta Webhook vérifié");
    return res.status(200).send(challenge);
  }
  res.status(403).send("Forbidden");
}

function parseMetaInbound(body) {
  try {
    const entry = body.entry?.[0];
    const change = entry?.changes?.[0];
    const value = change?.value;
    const message = value?.messages?.[0];

    if (!message) return null;

    const from = message.from?.startsWith("+")
      ? message.from
      : "+" + message.from;
    const bodyText =
      message.text?.body ||
      message.interactive?.button_reply?.title ||
      message.interactive?.list_reply?.title ||
      "";

    const recipient = value.metadata?.display_phone_number
      ? value.metadata.display_phone_number
      : value.metadata?.phone_number_id || null;

    return {
      from,
      body: bodyText,
      recipient,
      messageId: message.id,
      timestamp: message.timestamp,
    };
  } catch (err) {
    console.error("parseMetaInbound error:", err);
    return null;
  }
}

// Envoie un template WhatsApp approuvé par Meta (pas de fenêtre 24h requise)
// bodyParams : tableau de chaînes correspondant aux variables {{1}}, {{2}}… du template
async function sendMetaTemplate(to, templateName, bodyParams, creds = {}) {
  const phoneId = creds.phoneId || process.env.WHATSAPP_PHONE_ID;
  const token   = creds.token   || process.env.WHATSAPP_TOKEN;

  if (!phoneId || !token) throw new Error("WHATSAPP_PHONE_ID ou WHATSAPP_TOKEN manquant");

  const cleanPhone = to.replace(/whatsapp:|\+|\s/g, "");

  const payload = {
    messaging_product: "whatsapp",
    to: cleanPhone,
    type: "template",
    template: {
      name: templateName,
      language: { code: "fr" },
      components: [{
        type: "body",
        parameters: bodyParams.map(text => ({ type: "text", text: String(text) })),
      }],
    },
  };

  console.log(`📤 sendMetaTemplate → ${cleanPhone} [${templateName}]`, JSON.stringify(payload.template.components));

  const response = await withRetry(() => axios.post(
    `${META_URL}/${phoneId}/messages`,
    payload,
    {
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      timeout: 10000,
    }
  ));

  console.log(`✅ Meta template response:`, JSON.stringify(response.data));
  return response.data;
}

module.exports = {
  sendMetaMessage,
  sendMetaImage,
  sendMetaButtons,
  sendMetaTemplate,
  verifyWebhook,
  parseMetaInbound,
};