const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema(
  {
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    client: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Client",
      required: true,
    },
    clientPhone: { type: String, required: true },
    items: [
      {
        product: String,
        quantity: Number,
        unitPrice: Number,
        detail: { type: String, default: null },
      },
    ],
    totalAmount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["new", "paid", "processing", "delivered", "cancelled"],
      default: "new",
    },
    deliveryAddress: { type: String, default: null },
    notes: { type: String, default: null },
    paymentMethod: {
      type: String,
      enum: ["wave", "orange_money", "cash", "unknown"],
      default: "unknown",
    },
    isPaid:       { type: Boolean, default: false },
    paidAt:       { type: Date,    default: null  },
    deliveredAt:  { type: Date,    default: null  },
    assignedLivreur: {
      livreurId: { type: String, default: null },
      name:      { type: String, default: null },
      phone:     { type: String, default: null },
    },
    livreur: {
      name:  { type: String, default: null },
      phone: { type: String, default: null },
    },
    reminder1hSentAt: { type: Date, default: null },
    reminder2hSentAt: { type: Date, default: null },
    paymentScreenshotUrl:  { type: String, default: null },
    screenshotReceivedAt:  { type: Date,   default: null },
    wasModified:           { type: Boolean, default: false },
    rating:                { type: Number,  min: 1, max: 5, default: null },
    reviewAskedAt:         { type: Date,    default: null },
  },
  { timestamps: true }
);

// Auto-calcule le total avant save
orderSchema.pre("save", function (next) {
  this.totalAmount = this.items.reduce(
    (sum, item) => sum + item.quantity * (item.unitPrice || 0),
    0
  );
  next();
});

module.exports = mongoose.model("Order", orderSchema);
