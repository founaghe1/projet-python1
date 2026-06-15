// Middleware — vérifie que l'utilisateur est bien le super admin
module.exports = function superAdminOnly(req, res, next) {
  if (!req.user || req.user.role !== "superadmin") {
    return res.status(403).json({
      error: "Accès réservé au Super Admin WaziBot",
    });
  }
  next();
};
