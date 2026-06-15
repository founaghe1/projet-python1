const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    order:  { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
    client: { type: mongoose.Schema.Types.ObjectId, ref: "Client" },
    amount: { type: Number, required: true },
    method: {
      type: String,
      enum: ["wave", "orange_money", "cash", "unknown"],
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "completed", "failed", "refunded"],
      default: "pending",
    },
    // Référence retournée par l'opérateur
    externalRef: { type: String, default: null },
    // Numéro depuis lequel le paiement est effectué
    payerPhone:  { type: String, default: null },
    // Lien de paiement généré
    paymentLink:  { type: String, default: null },
    // Token PayDunya (checkout-invoice token) — utilisé pour vérifier le statut
    invoiceToken: { type: String, default: null },
    paidAt:       { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Payment", paymentSchema);
