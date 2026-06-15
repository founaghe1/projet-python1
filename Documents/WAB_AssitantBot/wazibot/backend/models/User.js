const mongoose = require("mongoose");
const bcrypt   = require("bcryptjs");

const PLAN_LIMITS = {
  free:    { messages: 150,      label: "Gratuit", price: 0 },
  starter: { messages: 2000,     label: "Starter", price: 14500 },
  pro:     { messages: Infinity, label: "Pro",     price: 24500 },
};

const userSchema = new mongoose.Schema(
  {
    // Infos boutique
    shopName:  { type: String, required: true },
    ownerName: { type: String, required: true },
    email:     { type: String, unique: true, sparse: true, lowercase: true, default: null },
    password:  { type: String, required: true },
    phone:     { type: String, unique: true, sparse: true, default: null },
    city:      { type: String, default: "Dakar" },
    country:   { type: String, default: "Sénégal" },

    // Vérification téléphone (OTP WhatsApp)
    phoneVerified: { type: Boolean, default: false },

    // Rôle : "user" = vendeur, "superadmin" = toi
    role: { type: String, enum: ["user","superadmin"], default: "user" },

    // WhatsApp
    whatsappNumber: { type: String, default: null },
    whatsappMode:   { type: String, enum: ["twilio","meta"], default: "twilio" },

    // WhatsApp Business API (Meta) — credentials propres par boutique
    // Permet à chaque vendeur Pro/Starter d'utiliser son propre numéro WhatsApp
    metaPhoneNumberId: { type: String, default: null }, // Phone Number ID (Meta Business Manager)
    metaAccessToken:   { type: String, default: null }, // Permanent token (chiffrement recommandé en prod)

    // Plan & facturation
    plan:             { type: String, enum: ["free","starter","pro"], default: "free" },
    planStartedAt:    { type: Date,   default: null },
    planExpiresAt:    { type: Date,   default: null },
    trialEndsAt:      { type: Date,    default: null },
    trialUsed:        { type: Boolean, default: false },
    msgUsedThisMonth:  { type: Number, default: 0 },
    msgUsedTotal:      { type: Number, default: 0 },
    msgCounterResetAt: { type: Date,   default: null },

    // Statut du compte
    isActive:      { type: Boolean, default: true },
    suspendedAt:   { type: Date,    default: null },
    suspendReason: { type: String,  default: null },

    // Activité
    lastActivityAt: { type: Date, default: null },

    // Paiement
    wavePhone:        { type: String, default: null },
    orangeMoneyPhone: { type: String, default: null },

    // Paramètres IA — Pro uniquement
    aiSettings: {
      model:       { type: String, enum: ["auto", "qwen", "llama"], default: "auto" },
      temperature: { type: Number, min: 0.1, max: 1.0,             default: 0.4  },
      tone:        { type: String, enum: ["chaleureux", "professionnel", "decontracte", "formel"], default: "chaleureux" },
    },

    // Notes super admin (invisibles pour le vendeur)
    adminNotes: { type: String, default: null },

    // Code unique de la boutique — utilisé pour le deep link WhatsApp
    // Format : 6 caractères alphanumériques majuscules, ex: "FOUNNA"
    shopCode: { type: String, unique: true, sparse: true, default: null },

    // Livreurs — Starter: max 1, Pro: max 3
    livreurs: {
      type: [
        {
          name:  { type: String, required: true },
          phone: { type: String, default: "" },
          pin:   { type: String, required: true },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

function generateShopCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

userSchema.pre("save", async function (next) {
  // Hachage du mot de passe si modifié
  if (this.isModified("password")) {
    this.password = await bcrypt.hash(this.password, 10);
  }
  // Génération automatique du shopCode si absent
  if (!this.shopCode && this.role !== "superadmin") {
    this.shopCode = generateShopCode();
  }
  next();
});

userSchema.methods.comparePassword = function (plain) {
  return bcrypt.compare(plain, this.password);
};

userSchema.methods.msgLimit = function () {
  return PLAN_LIMITS[this.plan]?.messages ?? 150;
};

userSchema.methods.canSendMsg = function () {
  const limit = this.msgLimit();
  return limit === Infinity || this.msgUsedThisMonth < limit;
};

userSchema.methods.isTrialActive = function () {
  return this.trialEndsAt && new Date() < new Date(this.trialEndsAt);
};

userSchema.methods.isPlanExpired = function () {
  return this.planExpiresAt && new Date() > new Date(this.planExpiresAt);
};

module.exports = mongoose.model("User", userSchema);
module.exports.PLAN_LIMITS = PLAN_LIMITS;
