const mongoose = require("mongoose");

const clientSchema = new mongoose.Schema(
  {
    phone: {
      type: String,
      required: true,
      unique: true,
      // Format: "whatsapp:+221771234567"
    },
    name: { type: String, default: null },
    totalOrders: { type: Number, default: 0 },
    totalSpent: { type: Number, default: 0 },
    lastActivity: { type: Date, default: Date.now },
    tags: [String], // ex: ["vip", "fidèle", "nouveau"]
    lastWinbackSentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Client", clientSchema);
