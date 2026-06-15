const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  vendorId:    { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  shopName:    String,
  email:       String,
  plan:        String,
  months:      Number,
  totalAmount: Number,
  // "approved" = IA validé auto | "rejected" = IA rejeté | "unverifiable" = IA incapable
  status:      { type: String, enum: ["approved", "rejected", "unverifiable"], required: true },
  reason:      String,
  extracted:   mongoose.Schema.Types.Mixed,
  activatedBy: { type: String, enum: ["auto", "admin"], default: "auto" },
  activatedAt: Date,
}, { timestamps: true });

module.exports = mongoose.model("SubPaymentLog", schema);
