import { NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  LayoutDashboard, MessageCircle, ShoppingBag, Users,
  Zap, Package, CreditCard, FileText, Settings,
  LogOut, Crown, Megaphone, Sun, Moon, X, Bell, Menu,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useSocket } from "../hooks/useSocket";
import { getOrders, getUnreadMessageCount, getNewClientCount, getPendingPaymentCount } from "../hooks/useApi";
import { API } from "../context/AuthContext";

function playSound(freqs, duration = 0.3) {
  try {
    const ctx  = new (window.AudioContext || window.webkitAudioContext)();
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    freqs.forEach(([freq, t]) => osc.frequency.setValueAtTime(freq, ctx.currentTime + t));
    gain.gain.setValueAtTime(0.22, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + duration);
  } catch { /* contexte audio non disponible */ }
}
const playOrderSound   = () => playSound([[600, 0], [900, 0.12]], 0.35);
const playMessageSound = () => playSound([[880, 0], [880, 0.08]], 0.2);
const playClientSound  = () => playSound([[440, 0], [660, 0.15]], 0.35);
const playPaymentSound = () => playSound([[500, 0], [700, 0.1], [900, 0.2]], 0.4);

const PLAN_COLOR = { free: "#888", starter: "#185FA5", pro: "#25D366" };

const ROUTE_BG = {
  "/orders":  "/orders-bg.png",
  "/clients": "/clients-bg.png",
};
const PLAN_LABEL = { free: "Gratuit", starter: "Starter", pro: "Pro" };

const NAV_GROUPS = [
  [
    { to: "/overview",     icon: LayoutDashboard, label: "Vue d'ensemble" },
    { to: "/messages",     icon: MessageCircle,   label: "Messages",     badge: "msg" },
    { to: "/orders",       icon: ShoppingBag,     label: "Commandes",    badge: "order" },
    { to: "/clients",      icon: Users,           label: "Clients",      badge: "client" },
    { to: "/products",     icon: Package,         label: "Catalogue" },
    { to: "/payments",     icon: CreditCard,      label: "Paiements",    badge: "payment", badgeAmber: true },
    { to: "/notes",        icon: Bell,            label: "Messages Admin", badge: "note", badgeAmber: true },
  ],
  [
    { to: "/autoreplies",  icon: Zap,             label: "Réponses auto" },
    { to: "/broadcast",    icon: Megaphone,       label: "Msgs groupés", starter: true },
    { to: "/reports",      icon: FileText,        label: "Rapports PDF", starter: true },
  ],
  [
    { to: "/subscription", icon: Crown,           label: "Abonnement" },
    { to: "/settings",     icon: Settings,        label: "Paramètres" },
  ],
];

export default function Layout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate  = useNavigate();
  const location  = useLocation();

  const [newOrderCount,       setNewOrderCount]       = useState(0);
  const [newMessageCount,     setNewMessageCount]     = useState(0);
  const [newClientCount,      setNewClientCount]      = useState(0);
  const [pendingPaymentCount, setPendingPaymentCount] = useState(0);
  const [newNoteCount,        setNewNoteCount]        = useState(0);
  const [sidebarOpen,         setSidebarOpen]         = useState(false);

  const [unlinkedImages, setUnlinkedImages] = useState(() => {
    try { return JSON.parse(localStorage.getItem("wazi_unlinked_images") || "[]"); }
    catch { return []; }
  });
  useEffect(() => {
    localStorage.setItem("wazi_unlinked_images", JSON.stringify(unlinkedImages));
  }, [unlinkedImages]);

  const isPlanExpired  = user?.planExpiresAt && new Date() > new Date(user.planExpiresAt);
  const canTheme       = user?.plan === "starter" || user?.plan === "pro";
  const trialEnd       = user?.trialEndsAt ? new Date(user.trialEndsAt) : null;
  const isTrialActive  = trialEnd && new Date() < trialEnd;
  const trialDaysLeft  = isTrialActive ? Math.max(1, Math.ceil((trialEnd - new Date()) / (1000 * 60 * 60 * 24))) : 0;
  const trialColor     = trialDaysLeft <= 2 ? { bg: "bg-red-500/20",   text: "text-red-300",   dot: "bg-red-400"   }
                       : trialDaysLeft <= 5 ? { bg: "bg-amber-500/20", text: "text-amber-300", dot: "bg-amber-400" }
                       :                      { bg: "bg-blue-500/20",  text: "text-blue-300",  dot: "bg-blue-400"  };

  const badges = {
    msg:     newMessageCount,
    order:   newOrderCount,
    client:  newClientCount,
    payment: pendingPaymentCount,
    note:    newNoteCount,
  };

  useEffect(() => {
    const load = async () => {
      try {
        const [orders, msgs, clients, payments] = await Promise.allSettled([
          getOrders({ status: "new" }),
          getUnreadMessageCount(),
          getNewClientCount(),
          getPendingPaymentCount(),
        ]);
        if (orders.status   === "fulfilled") setNewOrderCount((orders.value.data.orders || []).length);
        if (msgs.status     === "fulfilled") setNewMessageCount(msgs.value.data.count || 0);
        if (clients.status  === "fulfilled") setNewClientCount(clients.value.data.count || 0);
        if (payments.status === "fulfilled") setPendingPaymentCount(payments.value.data.count || 0);
      } catch { /* silencieux */ }
      try {
        const nr = await API.get("/vendor-notes/unread");
        setNewNoteCount(nr.data.count || 0);
      } catch { /* silencieux */ }
    };
    load();
  }, []);

  useEffect(() => {
    setSidebarOpen(false);
    if (location.pathname === "/orders")  setNewOrderCount(0);
    if (location.pathname === "/clients") setNewClientCount(0);
    if (location.pathname === "/notes")   setNewNoteCount(0);
    getUnreadMessageCount().then((r) => setNewMessageCount(r.data.count || 0)).catch(() => {});
    getPendingPaymentCount().then((r) => setPendingPaymentCount(r.data.count || 0)).catch(() => {});
  }, [location.pathname]);

  useSocket({
    onMessage: (data) => {
      playMessageSound();
      toast(`💬 Nouveau message de ${data.from}`, { icon: "📱", duration: 4000, style: { fontSize: "13px" } });
      if (location.pathname !== "/messages") setNewMessageCount((n) => n + 1);
    },
    onOrder: () => {
      playOrderSound();
      toast.success("🛍️ Nouvelle commande créée par le bot !", { duration: 5000 });
      if (location.pathname !== "/orders") setNewOrderCount((n) => n + 1);
    },
    onClient: (data) => {
      playClientSound();
      toast(`👤 Nouveau client : ${data.phone}`, { icon: "🆕", duration: 5000, style: { fontSize: "13px" } });
      if (location.pathname !== "/clients") setNewClientCount((n) => n + 1);
    },
    onPaymentNew: () => { setPendingPaymentCount((n) => n + 1); },
    onOrderScreenshot: (data) => {
      playOrderSound();
      toast(`📸 Capture de paiement reçue de ${data.clientPhone}`, { icon: "💳", duration: 6000, style: { fontSize: "13px" } });
      if (location.pathname !== "/orders") setNewOrderCount((n) => n + 1);
    },
    onScreenshotUnlinked: (data) => {
      playMessageSound();
      const label = data.reason === "not_payment" ? "image partagée"
        : data.reason === "no_ref_given" ? "capture sans référence"
        : "capture (réf. introuvable)";
      toast(`🖼️ Image reçue de ${data.clientPhone}`, { icon: "📋", duration: 5000, style: { fontSize: "13px" } });
      setUnlinkedImages((prev) => [
        ...prev,
        { clientPhone: data.clientPhone, label, screenshotUrl: data.screenshotUrl, id: Date.now() },
      ]);
      if (location.pathname !== "/messages") setNewMessageCount((n) => n + 1);
    },
    onPayment: (data) => {
      playPaymentSound();
      toast.success(`✅ Paiement ${data.method || ""} confirmé !`, { duration: 6000 });
      getPendingPaymentCount().then((r) => setPendingPaymentCount(r.data.count || 0)).catch(() => {});
    },
    onNoteNew: (note) => {
      if (note?.fromRole !== "admin") return;
      playMessageSound();
      toast(`🔔 Message de l'Admin`, { icon: "📩", duration: 5000, style: { fontSize: "13px" } });
      if (location.pathname !== "/notes") setNewNoteCount((n) => n + 1);
    },
  }, user?._id);

  const usagePct = user?.plan === "pro" ? 100
    : Math.min(100, Math.round(((user?.msgUsedThisMonth || 0) / (user?.msgLimit || 50)) * 100));

  return (
    <div className="theme-transition h-screen bg-[var(--bg)]" style={{ fontFamily: "Inter,system-ui,sans-serif" }}>

      {/* Image de fond — masquée sur mobile */}
      {ROUTE_BG[location.pathname] && (
        <img
          src={ROUTE_BG[location.pathname]}
          alt=""
          aria-hidden="true"
          className="fixed pointer-events-none select-none hidden lg:block"
          style={{
            top: 0,
            left: 220,
            width: "calc(100vw - 220px)",
            height: "100vh",
            objectFit: "cover",
            objectPosition: "center",
            opacity: 0.10,
            zIndex: 0,
          }}
        />
      )}

      {/* Overlay sombre — visible uniquement sur mobile quand sidebar ouverte */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ═══════════════════ SIDEBAR ═══════════════════ */}
      <aside className={`fixed inset-y-0 left-0 z-50 w-[220px] flex flex-col bg-[#0a4d30] transition-transform duration-300 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"} lg:translate-x-0`}>

        {/* Logo */}
        <div className="px-4 pt-5 pb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div
              className={`wazibot-logo-wrap flex-shrink-0 ${theme === "dark" ? "wazibot-logo-dark" : ""}`}
              style={{
                width: "52px",
                height: "52px",
                backgroundImage: "url(/wazibot-icon.png)",
                backgroundSize: "cover",
                backgroundPosition: "center center",
                borderRadius: "14px",
              }}
            >
              <span className="wazibot-shimmer" />
            </div>
            <div className="min-w-0">
              <div className="text-white font-bold text-sm leading-tight tracking-tight">WaziBot</div>
              <div className="text-white/40 text-[10px] truncate mt-0.5">{user?.shopName}</div>
            </div>
          </div>

          {/* Plan badge */}
          <div className="mt-3 flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.07]">
            <div className="w-1.5 h-1.5 rounded-full flex-shrink-0 animate-pulse"
              style={{ background: PLAN_COLOR[user?.plan] || "#888" }}/>
            <span className="text-[10px] font-medium" style={{ color: PLAN_COLOR[user?.plan] || "#888" }}>
              {PLAN_LABEL[user?.plan] || "Gratuit"}
            </span>
            {isPlanExpired && (
              <span className="ml-auto text-[9px] font-bold text-red-400">Expiré</span>
            )}
          </div>

          {/* Bannière essai Pro */}
          {isTrialActive && (
            <div className={`mt-2 flex items-center gap-2 px-2.5 py-2 rounded-xl ${trialColor.bg}`}>
              <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 animate-pulse ${trialColor.dot}`}/>
              <div className="min-w-0">
                <p className={`text-[10px] font-semibold ${trialColor.text} leading-tight`}>
                  Essai Pro — {trialDaysLeft} jour{trialDaysLeft > 1 ? "s" : ""} restant{trialDaysLeft > 1 ? "s" : ""}
                </p>
                <p className="text-[9px] text-white/30 mt-0.5 leading-tight">
                  Fin le {trialEnd.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })} à {trialEnd.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Nav */}
        <nav className="flex-1 px-2.5 py-3 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {NAV_GROUPS.map((group, gi) => (
            <div key={gi}>
              {gi > 0 && <div className="my-2 mx-1 border-t border-white/[0.07]"/>}
              <div className="space-y-0.5">
                {group.map(({ to, icon: Icon, label, badge, badgeAmber, pro, starter }) => {
                  const count = badge ? (badges[badge] || 0) : 0;
                  const plan  = user?.plan;
                  const showStarterBadge = starter && plan === "free";
                  const showProBadge     = pro && plan !== "pro";
                  return (
                    <NavLink
                      key={to}
                      to={to}
                      className={({ isActive }) =>
                        "flex items-center gap-2.5 px-3 py-2 rounded-xl text-[12px] font-medium transition-all duration-150 " +
                        (isActive
                          ? "bg-[#25D366] text-white shadow-[0_2px_12px_rgba(37,211,102,0.3)]"
                          : "text-white/55 hover:bg-white/10 hover:text-white/90")
                      }
                    >
                      <Icon size={14} className="flex-shrink-0"/>
                      <span className="flex-1 truncate">{label}</span>
                      {showStarterBadge && (
                        <span className="text-[8px] font-bold px-1.5 py-0.5 rounded-md bg-blue-500/20 text-blue-300 tracking-widest">
                          STARTER
                        </span>
                      )}
                      {showProBadge && (
                        <span className="text-[8px] font-bold px-1.5 py-0.5 rounded-md bg-white/10 text-white/45 tracking-widest">
                          PRO
                        </span>
                      )}
                      {count > 0 && (
                        <span
                          className="text-[9px] font-bold px-1.5 py-0.5 rounded-full text-white min-w-[18px] text-center leading-none"
                          style={{ background: badgeAmber ? "#f59e0b" : "#e24b4a" }}
                        >
                          {count > 99 ? "99+" : count}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer */}
        <div className="px-3 py-3 border-t border-white/[0.08] space-y-2.5">

          {/* Barre messages */}
          <div className="bg-white/[0.06] rounded-xl px-3 py-2.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] text-white/35">Messages ce mois</span>
              <span className="text-[10px] font-semibold tabular-nums" style={{ color: isPlanExpired ? "#e24b4a" : "#25D366" }}>
                {user?.plan === "pro" ? "∞" : `${user?.msgUsedThisMonth || 0} / ${user?.msgLimit || 50}`}
              </span>
            </div>
            <div className="h-1 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{
                  width: usagePct + "%",
                  background: isPlanExpired
                    ? "#e24b4a"
                    : usagePct > 80
                    ? "linear-gradient(to right,#f59e0b,#ef4444)"
                    : "linear-gradient(to right,#16a34a,#25D366)",
                }}
              />
            </div>
          </div>

          {/* WhatsApp + thème */}
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-1.5">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#25D366] opacity-60"/>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#25D366]"/>
              </span>
              <span className="text-[10px] text-white/35">WhatsApp actif</span>
            </div>
            {canTheme && (
              <button
                onClick={toggleTheme}
                title={theme === "dark" ? "Mode clair" : "Mode sombre"}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium transition-all ${
                  theme === "dark"
                    ? "bg-amber-400/20 text-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.25)]"
                    : "bg-white/[0.08] text-white/45 hover:bg-white/15 hover:text-white/75"
                }`}
              >
                {theme === "dark" ? <><Sun size={10}/> Clair</> : <><Moon size={10}/> Sombre</>}
              </button>
            )}
          </div>

          {/* Déconnexion */}
          <button
            onClick={() => { logout(); navigate("/auth"); }}
            className="flex items-center gap-2 w-full px-3 py-2 rounded-xl text-[11px] text-white/40 bg-white/[0.05] hover:bg-white/10 hover:text-white/65 transition-all group"
          >
            <LogOut size={12} className="group-hover:translate-x-[-1px] transition-transform"/>
            Déconnexion
          </button>
        </div>
      </aside>

      {/* ═══════════════════ MAIN ═══════════════════ */}
      <main className="flex flex-col bg-[var(--bg)] h-screen overflow-auto lg:ml-[220px]">

        {/* Barre supérieure mobile — cachée sur desktop */}
        <div className="lg:hidden flex-shrink-0 flex items-center gap-3 px-4 py-3 bg-[#0a4d30] sticky top-0 z-30">
          <button
            onClick={() => setSidebarOpen(true)}
            className="text-white/70 hover:text-white transition-colors"
            aria-label="Ouvrir le menu"
          >
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2">
            <div
              style={{
                width: 28, height: 28,
                backgroundImage: "url(/wazibot-icon.png)",
                backgroundSize: "cover",
                borderRadius: 8,
              }}
            />
            <span className="text-white font-bold text-sm">{user?.shopName || "WaziBot"}</span>
          </div>
          <div className="ml-auto flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/[0.07]">
            <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: PLAN_COLOR[user?.plan] || "#888" }} />
            <span className="text-[10px] font-medium" style={{ color: PLAN_COLOR[user?.plan] || "#888" }}>
              {PLAN_LABEL[user?.plan] || "Gratuit"}
            </span>
          </div>
        </div>

        {/* Bannière images non liées */}
        {unlinkedImages.length > 0 && (
          <div className="flex-shrink-0 bg-amber-50 border-b border-amber-200 px-4 py-2.5 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-amber-800 mr-1">🖼️ Image(s) reçue(s) :</span>
            {unlinkedImages.map((img) => {
              const displayPhone = img.clientPhone.replace(/^whatsapp:/i, "").trim();
              return (
                <div key={img.id} className="flex items-center gap-1.5 bg-amber-100 border border-amber-300 rounded-full px-3 py-1 text-xs text-amber-800">
                  <span>📱 <strong>{displayPhone}</strong></span>
                  <span className="text-amber-600 italic">— {img.label}</span>
                  <button
                    onClick={() => navigate("/messages")}
                    className="ml-1 px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold hover:bg-amber-600 transition-colors"
                  >
                    Voir
                  </button>
                  <button
                    onClick={() => setUnlinkedImages((prev) => prev.filter((x) => x.id !== img.id))}
                    className="text-amber-500 hover:text-amber-700 transition-colors"
                  >
                    <X size={12}/>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex-1 overflow-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
