const jwt = require("jsonwebtoken");
const User = require("../models/User");

module.exports = async function authMiddleware(req, res, next) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Token manquant ou invalide" });
    }
    const token = header.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select("-password");
    if (!user) return res.status(401).json({ error: "Utilisateur introuvable" });

    // Vérifier que le compte n'est pas suspendu (sauf super admin)
    if (!user.isActive && user.role !== "superadmin") {
      return res.status(403).json({
        error: "Compte suspendu",
        reason: user.suspendReason || "Contactez le support WaziBot",
      });
    }

    req.user = user;

    // Mise à jour silencieuse du dernier accès (non-bloquant)
    if (user.role !== "superadmin") {
      User.updateOne({ _id: user._id }, { lastActivityAt: new Date() }).catch(() => {});
    }

    next();
  } catch (err) {
    return res.status(401).json({ error: "Token expiré ou invalide" });
  }
};
