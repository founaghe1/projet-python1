const mongoose = require("mongoose");

const autoReplySchema = new mongoose.Schema(
  {
    owner:    { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    name:     { type: String, required: true },
    keywords: [String],
    response: { type: String, required: true },
    isActive: { type: Boolean, default: true },
    priority: { type: Number, default: 0 },
    triggerCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("AutoReply", autoReplySchema);
