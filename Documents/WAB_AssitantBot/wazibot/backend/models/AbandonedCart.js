const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  shopId:    { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  shopCode:  { type: String, required: true },
  clientPhone: { type: String, required: true },
  clientName:  String,
  items: [{
    name:     String,
    price:    Number,
    quantity: Number,
  }],
  totalAmount:     Number,
  status:          { type: String, enum: ["active", "completed", "expired"], default: "active" },
  lastSeenAt:      { type: Date, default: Date.now },
  reminder1SentAt: Date, // 5h après lastSeenAt
  reminder2SentAt: Date, // 2h30 après reminder1
  reminder3SentAt: Date, // 1h après reminder2
}, { timestamps: true });

// Index pour les requêtes du scheduler
schema.index({ status: 1, lastSeenAt: 1 });
schema.index({ shopCode: 1, clientPhone: 1, status: 1 });

module.exports = mongoose.model("AbandonedCart", schema);
