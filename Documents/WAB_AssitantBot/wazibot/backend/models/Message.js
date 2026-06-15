const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    from: { type: String, required: true },    // numéro WhatsApp expéditeur
    to: { type: String, required: true },      // numéro WhatsApp destinataire
    body: { type: String, required: true },
    direction: {
      type: String,
      enum: ["inbound", "outbound"],
      required: true,
    },
    source: {
      type: String,
      enum: ["bot", "manual", "template"],
      default: "bot",
    },
    mediaUrl:    { type: String, default: null },
    mediaType:   { type: String, default: null },
    metaMediaId: { type: String, default: null }, // ID Meta pour re-fetcher l'URL (expire ~5min)
    twilioSid: { type: String },
    client: { type: mongoose.Schema.Types.ObjectId, ref: "Client" },
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Message", messageSchema);
