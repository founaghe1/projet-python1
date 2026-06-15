const jwt        = require("jsonwebtoken");
const SuperAdmin = require("../models/SuperAdmin");

module.exports = async function superAuthMiddleware(req, res, next) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Token super admin manquant" });
    }
    const token   = header.split(" ")[1];
    const decoded = jwt.verify(token, process.env.SUPER_JWT_SECRET || process.env.JWT_SECRET + "_super");
    if (!decoded.isSuperAdmin) return res.status(403).json({ error: "Accès refusé" });

    const admin = await SuperAdmin.findById(decoded.id).select("-password");
    if (!admin) return res.status(401).json({ error: "Super admin introuvable" });

    req.superAdmin = admin;
    next();
  } catch (err) {
    return res.status(401).json({ error: "Token invalide ou expiré" });
  }
};
