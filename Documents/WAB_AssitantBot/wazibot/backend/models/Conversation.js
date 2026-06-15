const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema(
  {
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    phone: {
      type: String,
      required: true,
    },
    client: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Client",
      default: null,
    },
    lastMessage: {
      type: String,
      default: null,
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
    },
    active: {
      type: Boolean,
      default: true,
      index: true,
    },
    messageCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

// Index unique composé (seller + phone)
conversationSchema.index({ seller: 1, phone: 1 }, { unique: true });
conversationSchema.index({ seller: 1, active: 1 });

module.exports = mongoose.models.Conversation || mongoose.model("Conversation", conversationSchema);