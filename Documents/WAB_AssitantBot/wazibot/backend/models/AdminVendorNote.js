const mongoose = require("mongoose");

const noteSchema = new mongoose.Schema(
  {
    vendorId:      { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    fromRole:      { type: String, enum: ["admin", "vendor"], required: true },
    message:       { type: String, required: true, maxlength: 2000 },
    readByAdmin:   { type: Boolean, default: false },
    readByVendor:  { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("AdminVendorNote", noteSchema);
