const mongoose = require("mongoose");

const conversationSessionSchema = new mongoose.Schema(
  {
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    phone: {
      type: String,
      required: true,
    },
    deepLinkToken: {
      type: String,
      default: null,
    },
    source: {
      type: String,
      default: "session",
    },
    step: {
      type: String,
      default: null,
    },
    stateData: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

// Index unique composé (seller + phone)
conversationSessionSchema.index({ seller: 1, phone: 1 }, { unique: true });

module.exports = mongoose.models.ConversationSession || mongoose.model("ConversationSession", conversationSessionSchema);