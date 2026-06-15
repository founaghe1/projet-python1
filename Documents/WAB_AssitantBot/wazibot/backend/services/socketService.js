/**
 * Service Socket.io — Notifications temps réel
 *
 * Événements émis vers le dashboard :
 *   message:new       → nouveau message WhatsApp reçu
 *   order:new         → nouvelle commande créée par le bot
 *   order:updated     → statut commande changé
 *   payment:confirmed → paiement Wave/Orange Money confirmé
 *   bot:replied       → le bot a répondu automatiquement
 *
 * Présence vendeur :
 *   vendor:status     → { userId, online: true|false }  (émis vers admin)
 */

let _io = null;

// Map userId -> Set<socketId> — track des connexions actives par vendeur
const onlineVendors = new Map();

function init(io) {
  _io = io;

  io.on("connection", (socket) => {
    console.log("🔌 Socket connecté:", socket.id);

    // Identification admin — rejoint la room "admin" et reçoit la liste actuelle
    socket.on("admin:identify", () => {
      socket.join("admin");
      socket.emit("vendor:online_list", Array.from(onlineVendors.keys()));
      console.log(`🛡️ Admin connecté: ${socket.id}`);
    });

    // Identification du vendeur — émis par le frontend vendeur au connect + heartbeat 2min
    socket.on("user:identify", (userId) => {
      if (!userId) return;
      const strId = String(userId);
      const isNew = !onlineVendors.has(strId);
      if (isNew) onlineVendors.set(strId, new Set());
      onlineVendors.get(strId).add(socket.id);
      // Room privée pour recevoir les notes admin
      socket.join(`vendor:${strId}`);
      // Notifier les admins seulement si c'est une nouvelle connexion
      if (isNew) io.to("admin").emit("vendor:status", { userId: strId, online: true });
      // Mettre à jour lastActivityAt en base (heartbeat = preuve de présence)
      try {
        const User = require("../models/User");
        User.updateOne({ _id: strId }, { lastActivityAt: new Date() }).catch(() => {});
      } catch { /* silencieux */ }
      if (isNew) console.log(`🟢 Vendeur en ligne: ${strId} (socket: ${socket.id})`);
    });

    // Vendeur se déconnecte explicitement (logout)
    socket.on("user:offline", () => {
      for (const [userId, sockets] of onlineVendors.entries()) {
        if (sockets.has(socket.id)) {
          sockets.delete(socket.id);
          if (sockets.size === 0) {
            onlineVendors.delete(userId);
            io.to("admin").emit("vendor:status", { userId, online: false });
            // Vider lastActivityAt → le poll Admin ne le renverra plus comme "actif"
            try {
              const User = require("../models/User");
              User.updateOne({ _id: userId }, { lastActivityAt: null }).catch(() => {});
            } catch { /* silencieux */ }
            console.log(`🔴 Vendeur hors ligne (logout): ${userId}`);
          }
          break;
        }
      }
    });

    socket.on("disconnect", () => {
      for (const [userId, sockets] of onlineVendors.entries()) {
        if (sockets.has(socket.id)) {
          sockets.delete(socket.id);
          if (sockets.size === 0) {
            onlineVendors.delete(userId);
            io.to("admin").emit("vendor:status", { userId, online: false });
            try {
              const User = require("../models/User");
              User.updateOne({ _id: userId }, { lastActivityAt: null }).catch(() => {});
            } catch { /* silencieux */ }
            console.log(`🔴 Vendeur hors ligne: ${userId}`);
          }
          break;
        }
      }
      console.log("❌ Socket déconnecté:", socket.id);
    });

    // Le dashboard peut rejoindre une room par boutique
    socket.on("join:shop", (shopId) => {
      socket.join(`shop:${shopId}`);
      console.log(`Socket ${socket.id} → room shop:${shopId}`);
    });
  });
}

// Émettre un événement à tous les clients connectés
function emit(event, data) {
  if (_io) _io.emit(event, data);
}

// Émettre dans la room d'une boutique spécifique
function emitToShop(shopId, event, data) {
  if (_io) _io.to(`shop:${shopId}`).emit(event, data);
}

// Retourner la liste des userId vendeurs actuellement en ligne
function getOnlineVendors() {
  return Array.from(onlineVendors.keys());
}

module.exports = { init, emit, emitToShop, getOnlineVendors };
