const express = require("express");
const router  = express.Router();
const { handleInbound, setConvShop } = require("../services/botService");
const { verifyWebhook, parseMetaInbound } = require("../services/metaService");
const socket  = require("../services/socketService");
const User    = require("../models/User");

router.get("/meta", verifyWebhook);

router.post("/meta", async (req, res) => {
  res.sendStatus(200); // répondre immédiatement à Meta (délai max 20s)
  try {
    const value   = req.body.entry?.[0]?.changes?.[0]?.value;

    // ── Statuts de livraison (sent / delivered / read / failed)
    const statuses = value?.statuses;
    if (statuses?.length) {
      for (const s of statuses) {
        const icon = s.status === "delivered" ? "📬" : s.status === "read" ? "👁️" : s.status === "failed" ? "❌" : "📤";
        console.log(`${icon} Meta status [${s.status}] → ${s.recipient_id} | wamid: ${s.id}${s.errors ? " | " + JSON.stringify(s.errors) : ""}`);
      }
    }

    const message = value?.messages?.[0];
    if (!message) return;

    const { from }      = message;
    const phoneNumberId = value?.metadata?.phone_number_id;
    const body          = message.text?.body
                       || message.interactive?.button_reply?.title
                       || message.interactive?.list_reply?.title
                       || "";
    const recipient     = value?.metadata?.display_phone_number;

    // ── Auto-routing : si ce phone_number_id appartient à une boutique,
    //    on lie automatiquement ce client à elle (sans besoin de START_CODE)
    let shopToken = process.env.WHATSAPP_TOKEN; // token par défaut
    if (phoneNumberId && phoneNumberId !== process.env.WHATSAPP_PHONE_ID) {
      const shop = await User.findOne({
        metaPhoneNumberId: phoneNumberId,
        isActive: true,
      }).select("_id metaAccessToken").lean();

      if (shop) {
        setConvShop(from, shop._id);
        if (shop.metaAccessToken) shopToken = shop.metaAccessToken;
        console.log(`🔗 [Meta] auto-routé → boutique ${shop._id} (phoneId: ${phoneNumberId})`);
      }
    }

    let mediaUrl  = null;
    let mediaType = null;

    if (message.type === "image" && message.image?.id) {
      // Récupérer l'URL réelle depuis l'API Graph Meta avec le bon token
      try {
        const r = await require("axios").get(
          `https://graph.facebook.com/v19.0/${message.image.id}`,
          { headers: { Authorization: `Bearer ${shopToken}` } }
        );
        mediaUrl  = r.data.url;
        mediaType = message.image.mime_type || "image/jpeg";
        console.log(`📸 [Meta] image URL récupérée: ${mediaUrl}`);
      } catch (imgErr) {
        console.error("❌ Meta image URL fetch:", imgErr.message);
      }
    }

    const metaMediaId = (message.type === "image" && message.image?.id) ? message.image.id : null;
    console.log("📩 META MESSAGE", { from, body, recipient, type: message.type });
    await handleInbound(from, body, { recipient, mediaUrl, mediaType, metaMediaId });
  } catch (err) {
    const detail = err.code ? `${err.code} — ${err.message}` : (err.response?.status ? `HTTP ${err.response.status}` : err.message);
    console.error("❌ Meta webhook error:", detail);
  }
});

module.exports = router;