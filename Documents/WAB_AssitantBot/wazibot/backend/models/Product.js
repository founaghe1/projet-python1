const mongoose = require("mongoose");

const productSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    name:        { type: String, required: true },
    description: { type: String, default: "" },
    price:       { type: Number, required: true },
    stock:       { type: Number, default: null },  // null = illimité
    category:    { type: String, default: "Général" },
    imageUrl:    { type: String, default: null },
    images:      [{ type: String }],            // toutes les images (jusqu'à 4)
    isAvailable:    { type: Boolean, default: true },
    isPromo:        { type: Boolean, default: false },
    promoPrice:     { type: Number,  default: null },
    promoEndDate:   { type: Date,    default: null },  // null = pas de limite
    hasWholesale:    { type: Boolean, default: false },
    wholesaleMinQty: { type: Number, default: null },  // quantité minimum pour déclencher le prix gros
    wholesalePrice:  { type: Number, default: null },
    wholesaleUnit:   { type: String, default: "" },    // ex: "carton de 12", "lot", "douzaine"
    soldCount:      { type: Number,  default: 0 },
    // Lien vers la règle AutoReply générée automatiquement
    autoReplyId: { type: mongoose.Schema.Types.ObjectId, ref: "AutoReply", default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Product", productSchema);
