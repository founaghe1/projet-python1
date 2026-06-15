const express    = require("express");
const http       = require("http");
const { Server } = require("socket.io");
const mongoose   = require("mongoose");
const cors       = require("cors");
const dotenv     = require("dotenv");
const path       = require("path");

dotenv.config();

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, {
  cors: { origin: process.env.FRONTEND_URL || "http://localhost:3000", methods: ["GET","POST"] }
});

// Socket.io
const socketService = require("./services/socketService");
socketService.init(io);
app.set("io", io);

// Middlewares
// CORS : accepte le frontend local (dev) ET le backend public (prod = même origine)
const allowedOrigins = [
  process.env.FRONTEND_URL || "http://localhost:3000",
  process.env.BACKEND_URL  || "http://localhost:4000",
  "http://localhost:3000",
];
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.some(o => origin.startsWith(o))) return cb(null, true);
    cb(new Error("CORS: origine non autorisée"));
  },
}));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Servir les images uploadées
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// ── Routes ────────────────────────────────────────────────────────────────────
app.use("/api/auth",       require("./routes/auth"));

// Route publique de bootstrap — créer le premier super admin
// À appeler UNE SEULE FOIS depuis le terminal
app.post("/api/bootstrap-admin", async (req, res) => {
  try {
    const User = require("./models/User");
    const { email, password, name } = req.body;
    if (!email || !password) return res.status(400).json({ error: "email et password requis" });
    const existing = await User.findOne({ role: "superadmin" });
    if (existing) return res.status(409).json({ error: "Un super admin existe déjà" });
    const u = await User.create({ shopName:"WaziBot Admin", ownerName: name||"Admin",
      email, password, role:"superadmin", isActive:true });
    res.json({ message: "Super admin créé !", email: u.email });
  } catch(err) { res.status(500).json({ error: err.message }); }
});
app.use("/api/public",     require("./routes/public"));
app.use("/api/webhook",    require("./routes/webhook"));
app.use("/api/orders",     require("./routes/orders"));
app.use("/api/clients",    require("./routes/clients"));
app.use("/api/messages",   require("./routes/messages"));
app.use("/api/autoreplies",require("./routes/autoreplies"));
app.use("/api/stats",      require("./routes/stats"));
app.use("/api/admin",        require("./routes/admin"));
app.use("/api/subscription", require("./routes/subscription"));
app.use("/api/products",   require("./routes/products"));
app.use("/api/payments",   require("./routes/payments"));
app.use("/api/reports",      require("./routes/reports"));
app.use("/api/delivery",     require("./routes/delivery"));
app.use("/api/vendor-notes", require("./routes/vendorNotes"));

// ── Health check ──────────────────────────────────────────────────────────────
app.get("/api/health", (req, res) => res.json({ status: "ok", mode: process.env.NODE_ENV }));

// ── Servir le frontend React (build de production) ────────────────────────────
// Quand le frontend est buildé (npm run build dans /frontend), Express sert les
// fichiers statiques depuis /frontend/dist. Toute route non-API renvoie index.html
// pour que React Router gère la navigation côté client.
const frontendDist = path.join(__dirname, "../frontend/dist");
if (require("fs").existsSync(frontendDist)) {
  app.use(express.static(frontendDist, { maxAge: 0, etag: false }));
  app.get("*", (req, res) => {
    const publicUrl = process.env.BACKEND_URL || process.env.FRONTEND_URL || "http://localhost:4000";
    let html = require("fs").readFileSync(path.join(frontendDist, "index.html"), "utf8");
    // Injecter l'URL publique avant tout script — accessible via window.__PUBLIC_URL__
    html = html.replace("<head>", `<head><script>window.__PUBLIC_URL__="${publicUrl}"</script>`);
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send(html);
  });
  console.log("📦 Frontend statique servi depuis /frontend/dist");
}

// ── MongoDB ───────────────────────────────────────────────────────────────────
// ── Scheduler : essais expirés → plan Gratuit ──────────────────────────────────
async function checkExpiredTrials() {
  const User = require("./models/User");
  const now  = new Date();
  try {
    const result = await User.updateMany(
      {
        plan: { $ne: "free" },
        trialEndsAt: { $ne: null, $lt: now },
        // Rétrograder uniquement si aucun abonnement payant actif
        $or: [{ planExpiresAt: null }, { planExpiresAt: { $lt: now } }],
      },
      { $set: { plan: "free" } }
    );
    if (result.modifiedCount > 0)
      console.log(`[TRIAL] ${result.modifiedCount} compte(s) rétrogradé(s) → Gratuit (essai expiré)`);
  } catch (e) {
    console.error("[TRIAL SCHEDULER]", e.message);
  }
}

mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log("✅ MongoDB connecté");
    // Vérification immédiate puis toutes les heures
    checkExpiredTrials();
    setInterval(checkExpiredTrials, 60 * 60 * 1000);
    const { startReminderScheduler } = require("./services/reminderScheduler");
    startReminderScheduler();

    // Rapport mensuel — le 1er de chaque mois à 09h00 (heure Dakar)
    const cron = require("node-cron");
    const { sendAllMonthlyReports, previousMonth } = require("./services/reportService");
    cron.schedule("0 9 1 * *", () => {
      const { year, month } = previousMonth();
      console.log(`[CRON] Envoi des rapports mensuels — ${month + 1}/${year}`);
      sendAllMonthlyReports(year, month).catch(console.error);
    }, { timezone: "Africa/Dakar" });

    // Win-back clients inactifs — tous les lundis à 10h00 (heure Dakar)
    const { sendWinbackForAllShops } = require("./services/winbackService");
    cron.schedule("0 10 * * 1", () => {
      console.log("[CRON] Relance win-back clients inactifs…");
      sendWinbackForAllShops().catch(console.error);
    }, { timezone: "Africa/Dakar" });
  })
  .catch((err) => console.error("❌ MongoDB:", err));

// ── Lancement ─────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 4000;
server.listen(PORT, () => console.log(`🚀 WaziBot server + Socket.io → port ${PORT}`));
