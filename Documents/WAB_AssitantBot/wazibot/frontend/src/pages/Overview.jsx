import { useEffect, useState, useCallback } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import {
  TrendingUp, MessageCircle, ShoppingBag, Users,
  ArrowUpRight, ArrowDownRight, Minus, Package,
  CheckCircle2, Clock, AlertCircle, XCircle, Lock, Zap, QrCode, Truck,
} from "lucide-react";
import { getOverviewStats, getOrders } from "../hooks/useApi";
import Amt from "../components/Amt";
import { useSocket } from "../hooks/useSocket";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";

const STATUS = {
  new:        { label:"Nouveau",  cls:"bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300",       dot:"bg-blue-400"    },
  paid:       { label:"Payé",     cls:"bg-indigo-50 text-indigo-700 dark:bg-indigo-900/20 dark:text-indigo-300", dot:"bg-indigo-400"  },
  processing: { label:"En cours", cls:"bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300",     dot:"bg-amber-400"   },
  delivered:  { label:"Livré",    cls:"bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300", dot:"bg-emerald-400" },
  cancelled:  { label:"Annulé",   cls:"bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-300",             dot:"bg-red-400"     },
};

function fmt(n) {
  if (n >= 1_000_000) return `${(n/1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${Math.round(n/1_000)}k`;
  return String(n);
}


function StatCard({ label, value, sub, icon: Icon, iconBg, iconColor, trend, trendVal }) {
  const TrendIcon = trend === "up" ? ArrowUpRight : trend === "down" ? ArrowDownRight : Minus;
  const trendCls  = trend === "up"
    ? "text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-900/20"
    : trend === "down"
    ? "text-red-500 bg-red-50 dark:text-red-400 dark:bg-red-900/20"
    : "text-gray-400 bg-gray-100 dark:text-gray-500 dark:bg-gray-800";

  return (
    <div className="card-hover bg-[var(--surface)] rounded-2xl border border-[var(--border)] shadow-sm p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${iconBg}`}>
          <Icon size={18} className={iconColor} />
        </div>
        {trendVal !== undefined && (
          <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${trendCls}`}>
            <TrendIcon size={12} />
            {trendVal}
          </span>
        )}
      </div>
      <div>
        <div className="text-2xl font-bold text-gray-900 dark:text-[#e6edf3] tracking-tight">{value}</div>
        <div className="text-xs text-gray-500 dark:text-[#6e7681] mt-0.5">{label}</div>
      </div>
      {sub && <div className="text-xs text-gray-400 dark:text-[#484f58] border-t border-gray-50 dark:border-[#21262d] pt-2">{sub}</div>}
    </div>
  );
}

function PerfBar({ label, pct, empty, color = "#25D366" }) {
  return (
    <div className="mb-3 last:mb-0">
      <div className="flex justify-between items-center mb-1.5">
        <span className="text-xs text-gray-500 dark:text-[#6e7681]">{label}</span>
        <span className={`text-xs font-semibold ${empty ? "text-gray-300 dark:text-[#30363d]" : "text-gray-700 dark:text-[#e6edf3]"}`}>
          {empty ? "—" : `${pct}%`}
        </span>
      </div>
      <div className="h-1.5 bg-gray-100 dark:bg-[#30363d] rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${empty ? 0 : pct}%`, background: color }}
        />
      </div>
    </div>
  );
}

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white dark:bg-[#161b22] border border-gray-100 dark:border-[#30363d] shadow-lg rounded-xl px-3 py-2 text-xs">
      <div className="font-semibold text-gray-700 dark:text-[#e6edf3] mb-1">{label}</div>
      <div className="text-emerald-600 dark:text-emerald-400">{payload[0].value} commande{payload[0].value > 1 ? "s" : ""}</div>
    </div>
  );
};

export default function Overview() {
  const [stats,   setStats]   = useState(null);
  const [orders,  setOrders]  = useState([]);
  const [loading, setLoading] = useState(true);
  const { theme } = useTheme();
  const { user }  = useAuth();
  const isDark = theme === "dark";

  const load = useCallback(async () => {
    try {
      const [sr, or] = await Promise.all([getOverviewStats(), getOrders({ limit: 5 })]);
      setStats(sr.data);
      setOrders(or.data.orders || []);
    } catch { /* silently */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);
  useSocket({ onMessage: load, onOrder: load });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
          <span className="text-xs text-gray-400 dark:text-[#484f58]">Chargement…</span>
        </div>
      </div>
    );
  }

  const s     = stats;
  const noData = !s || (s.messages.today === 0 && s.orders.today === 0 && s.clients.total === 0);

  const msgDiff = s?.messages.diff ?? 0;
  const ordDiff = s?.orders.diff ?? 0;
  const cliDiff = s?.clients.diff ?? 0;

  const revMonth = s?.revenue?.month ?? 0;

  const cards = [
    {
      label:    "Messages aujourd'hui",
      value:    fmt(s?.messages.today ?? 0),
      sub:      msgDiff !== 0 ? `vs hier : ${msgDiff > 0 ? "+" : ""}${msgDiff}` : "Aucun message hier",
      icon:     MessageCircle,
      iconBg:   "bg-brand-50 dark:bg-brand-900/20",
      iconColor:"text-brand-700 dark:text-brand-400",
      trend:    msgDiff > 0 ? "up" : msgDiff < 0 ? "down" : "flat",
      trendVal: msgDiff !== 0 ? `${msgDiff > 0 ? "+" : ""}${msgDiff}` : undefined,
    },
    {
      label:    "Commandes du jour",
      value:    fmt(s?.orders.today ?? 0),
      sub:      ordDiff !== 0 ? `vs hier : ${ordDiff > 0 ? "+" : ""}${ordDiff}` : "Aucune commande hier",
      icon:     ShoppingBag,
      iconBg:   "bg-emerald-50 dark:bg-emerald-900/20",
      iconColor:"text-emerald-600 dark:text-emerald-400",
      trend:    ordDiff > 0 ? "up" : ordDiff < 0 ? "down" : "flat",
      trendVal: ordDiff !== 0 ? `${ordDiff > 0 ? "+" : ""}${ordDiff}` : undefined,
    },
    {
      label:    "Clients enregistrés",
      value:    fmt(s?.clients.total ?? 0),
      sub:      s?.clients.newThisWeek > 0 ? `+${s.clients.newThisWeek} nouveaux cette semaine` : "Aucun nouveau cette semaine",
      icon:     Users,
      iconBg:   "bg-amber-50 dark:bg-amber-900/20",
      iconColor:"text-amber-600 dark:text-amber-400",
      trend:    cliDiff > 0 ? "up" : cliDiff < 0 ? "down" : "flat",
      trendVal: cliDiff !== 0 ? `+${cliDiff}` : undefined,
    },
    {
      label:    "Chiffre d'affaires (mois)",
      value:    <Amt n={revMonth} suffix="CFA" />,
      sub:      "Commandes payées · mois en cours",
      icon:     TrendingUp,
      iconBg:   "bg-blue-50 dark:bg-blue-900/20",
      iconColor:"text-blue-600 dark:text-blue-400",
    },
  ];

  const statusSummary = [
    { key:"new",        label:"Nouveaux",   icon:Clock,        cls:"text-blue-500 dark:text-blue-400"    },
    { key:"processing", label:"En cours",   icon:Package,      cls:"text-amber-500 dark:text-amber-400"  },
    { key:"delivered",  label:"Livrés",     icon:CheckCircle2, cls:"text-emerald-500 dark:text-emerald-400" },
    { key:"cancelled",  label:"Annulés",    icon:XCircle,      cls:"text-red-400 dark:text-red-400"      },
  ];

  const gridStroke    = isDark ? "#21262d" : "#f3f4f6";
  const axisTickColor = isDark ? "#6e7681" : "#9ca3af";
  const chartCursor   = isDark ? "#1c2128" : "#f9fafb";

  return (
    <div className="p-3 sm:p-6 lg:p-8 max-w-7xl mx-auto">

      {/* Header */}
      <div className="mb-5 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-[#e6edf3]">Vue d'ensemble</h1>
          <p className="text-sm text-gray-400 dark:text-[#484f58] mt-0.5 capitalize">
            {new Date().toLocaleDateString("fr-FR", { weekday:"long", day:"numeric", month:"long", year:"numeric" })}
          </p>
        </div>
        {noData && (
          <div className="flex items-center gap-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs rounded-xl px-3 py-2">
            <AlertCircle size={13} />
            <span>Aucune donnée — envoyez un message WhatsApp pour démarrer</span>
          </div>
        )}
      </div>

      {/* Bannière d'accueil — image comptoir + stats clés */}
      <div
        className="mb-6 rounded-2xl overflow-hidden flex items-center justify-between px-4 py-4 sm:px-7 sm:py-5 gap-4"
        style={{ background: "linear-gradient(135deg, #0a4d30 0%, #1a6e45 60%, #25D366 100%)" }}
      >
        <div className="flex flex-col gap-1 min-w-0">
          <p className="welcome-shimmer text-lg font-semibold">Bienvenue sur votre tableau de bord</p>
          <h2 className="text-white text-lg font-bold truncate">{user?.shopName || "Votre boutique"}</h2>
          <div className="flex items-center gap-3 sm:gap-5 mt-3">
            <div className="shrink-0">
              <div className="text-white text-xl sm:text-2xl font-extrabold leading-none">
                <Amt n={revMonth} suffix="CFA" />
              </div>
              <div className="text-white/55 text-[10px] sm:text-[11px] mt-1">CA ce mois</div>
            </div>
            <div className="w-px h-8 bg-white/20 shrink-0"/>
            <div className="shrink-0">
              <div className="text-white text-xl sm:text-2xl font-extrabold leading-none">
                {fmt(s?.messages.today ?? 0)}
              </div>
              <div className="text-white/55 text-[10px] sm:text-[11px] mt-1">Messages/j</div>
            </div>
            <div className="w-px h-8 bg-white/20 shrink-0"/>
            <div className="shrink-0">
              <div className="text-white text-xl sm:text-2xl font-extrabold leading-none">
                {fmt(s?.orders.today ?? 0)}
              </div>
              <div className="text-white/55 text-[10px] sm:text-[11px] mt-1">Commandes/j</div>
            </div>
          </div>
        </div>
        <img
          src="/overview-bg.png"
          alt="Illustration comptoir"
          className="hidden sm:block h-32 w-auto object-contain shrink-0 pointer-events-none select-none rounded-2xl opacity-80"
        />
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {cards.map((c) => <StatCard key={c.label} {...c} />)}
      </div>

      {/* Middle row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-5">

        {/* Bar chart — spans 2 cols */}
        <div className="lg:col-span-2 bg-[var(--surface)] rounded-2xl border border-[var(--border)] shadow-sm p-5">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-sm font-semibold text-gray-800 dark:text-[#e6edf3]">Commandes — 7 derniers jours</h3>
              <p className="text-xs text-gray-400 dark:text-[#484f58] mt-0.5">Nombre de commandes par jour</p>
            </div>
          </div>
          {s?.orders.perDay?.every((d) => d.commandes === 0) ? (
            <div className="h-44 flex flex-col items-center justify-center gap-2">
              <ShoppingBag size={28} className="text-gray-200 dark:text-[#30363d]" />
              <span className="text-xs text-gray-300 dark:text-[#484f58]">Aucune commande cette semaine</span>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={176}>
              <BarChart data={s?.orders.perDay || []} barSize={24} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="jour"
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis hide allowDecimals={false} />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: chartCursor, radius: 6 }} />
                <Bar dataKey="commandes" fill="#25D366" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Bot performance */}
        <div className="bg-[var(--surface)] rounded-2xl border border-[var(--border)] shadow-sm p-5">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-[#e6edf3] mb-1">Performance du bot</h3>
          <p className="text-xs text-gray-400 dark:text-[#484f58] mb-5">Taux calculés sur toute la période</p>

          <PerfBar label="Réponses automatiques" pct={s?.bot.botRate  ?? 0} empty={!s?.bot.botReplies}  color="#25D366" />
          <PerfBar label="Taux de livraison"     pct={s?.bot.satisfRate ?? 0} empty={!s?.orders.today} color="#0a4d30" />
          <PerfBar label="Commandes captées"     pct={s?.bot.capRate  ?? 0} empty={!s?.orders.today}   color="#3b82f6" />

          <div className="grid grid-cols-2 gap-3 mt-5 pt-4 border-t border-gray-50 dark:border-[#21262d]">
            <div className="bg-gray-50 dark:bg-[#1c2128] rounded-xl p-3 text-center">
              <div className="text-xl font-bold text-emerald-500">{s?.bot.botReplies ?? 0}</div>
              <div className="text-[10px] text-gray-400 dark:text-[#484f58] mt-0.5">auto-réponses</div>
            </div>
            <div className="bg-gray-50 dark:bg-[#1c2128] rounded-xl p-3 text-center">
              <div className="text-xl font-bold text-brand-700 dark:text-brand-400">{s?.bot.manualReplies ?? 0}</div>
              <div className="text-[10px] text-gray-400 dark:text-[#484f58] mt-0.5">manuelles</div>
            </div>
          </div>
        </div>
      </div>

      {/* Status summary row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        {statusSummary.map(({ key, label, icon: Icon, cls }) => {
          const count = s?.orders?.byStatus?.[key] ?? "—";
          return (
            <div key={key} className="card-hover bg-[var(--surface)] rounded-2xl border border-[var(--border)] shadow-sm p-4 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gray-50 dark:bg-[#1c2128] flex items-center justify-center flex-shrink-0">
                <Icon size={16} className={cls} />
              </div>
              <div>
                <div className="text-lg font-bold text-gray-900 dark:text-[#e6edf3]">{count}</div>
                <div className="text-xs text-gray-400 dark:text-[#484f58]">{label}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Fonctionnalités à débloquer */}
      {user?.plan !== "pro" && (
        <div className="mb-5">
          <div className="flex items-center gap-2 mb-3">
            <Zap size={14} className="text-amber-500"/>
            <h3 className="text-sm font-semibold text-gray-700 dark:text-[#e6edf3]">
              {user?.plan === "free" ? "Débloquez ces fonctionnalités" : "Fonctionnalités Pro disponibles"}
            </h3>
          </div>
          <div className={`grid gap-3 ${user?.plan === "free" ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1 md:grid-cols-3"}`}>
            {user?.plan === "free" && (
              <div className="bg-[var(--surface)] rounded-2xl border border-blue-100 dark:border-blue-900/30 p-4 flex gap-4 items-start">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center flex-shrink-0">
                  <ShoppingBag size={16} className="text-blue-500"/>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-xs font-semibold text-gray-800 dark:text-[#e6edf3]">Catalogue client partageable</p>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300">STARTER</span>
                  </div>
                  <p className="text-xs text-gray-400 dark:text-[#484f58]">Page catalogue avec QR code, panier et commande en ligne pour vos clients.</p>
                </div>
                <Lock size={13} className="text-blue-400 flex-shrink-0 mt-0.5"/>
              </div>
            )}
            {user?.plan === "free" && (
              <div className="bg-[var(--surface)] rounded-2xl border border-blue-100 dark:border-blue-900/30 p-4 flex gap-4 items-start">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center flex-shrink-0">
                  <Users size={16} className="text-blue-500"/>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-xs font-semibold text-gray-800 dark:text-[#e6edf3]">Fiche client enrichie</p>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300">STARTER</span>
                  </div>
                  <p className="text-xs text-gray-400 dark:text-[#484f58]">Score de fidélité, historique commandes, note moyenne, top produits par client.</p>
                </div>
                <Lock size={13} className="text-blue-400 flex-shrink-0 mt-0.5"/>
              </div>
            )}
            {user?.plan === "free" && (
              <div className="bg-[var(--surface)] rounded-2xl border border-blue-100 dark:border-blue-900/30 p-4 flex gap-4 items-start">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center flex-shrink-0">
                  <MessageCircle size={16} className="text-blue-500"/>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-xs font-semibold text-gray-800 dark:text-[#e6edf3]">Messages groupés</p>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300">STARTER</span>
                  </div>
                  <p className="text-xs text-gray-400 dark:text-[#484f58]">Envoyez une annonce ou promo à vos 15 meilleurs clients en un seul clic.</p>
                </div>
                <Lock size={13} className="text-blue-400 flex-shrink-0 mt-0.5"/>
              </div>
            )}
            {user?.plan === "free" && (
              <div className="bg-[var(--surface)] rounded-2xl border border-blue-100 dark:border-blue-900/30 p-4 flex gap-4 items-start">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center flex-shrink-0">
                  <Package size={16} className="text-blue-500"/>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-xs font-semibold text-gray-800 dark:text-[#e6edf3]">Vente en gros</p>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300">STARTER</span>
                  </div>
                  <p className="text-xs text-gray-400 dark:text-[#484f58]">Prix différent pour les grossistes avec seuil de quantité minimum.</p>
                </div>
                <Lock size={13} className="text-blue-400 flex-shrink-0 mt-0.5"/>
              </div>
            )}
            {user?.plan === "free" && (
              <div className="bg-[var(--surface)] rounded-2xl border border-blue-100 dark:border-blue-900/30 p-4 flex gap-4 items-start">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center flex-shrink-0">
                  <QrCode size={16} className="text-blue-500"/>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-xs font-semibold text-gray-800 dark:text-[#e6edf3]">QR Code boutique</p>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300">STARTER</span>
                  </div>
                  <p className="text-xs text-gray-400 dark:text-[#484f58]">Générez un QR code de votre lien WhatsApp boutique à afficher ou partager.</p>
                </div>
                <Lock size={13} className="text-blue-400 flex-shrink-0 mt-0.5"/>
              </div>
            )}
            {user?.plan === "free" && (
              <div className="bg-[var(--surface)] rounded-2xl border border-blue-100 dark:border-blue-900/30 p-4 flex gap-4 items-start">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center flex-shrink-0">
                  <Truck size={16} className="text-blue-500"/>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-xs font-semibold text-gray-800 dark:text-[#e6edf3]">Espace livreur</p>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300">STARTER</span>
                  </div>
                  <p className="text-xs text-gray-400 dark:text-[#484f58]">Ajoutez vos livreurs avec PIN personnel — 1 avec Starter, 3 avec Pro.</p>
                </div>
                <Lock size={13} className="text-blue-400 flex-shrink-0 mt-0.5"/>
              </div>
            )}
            <div className="bg-[var(--surface)] rounded-2xl border border-orange-100 dark:border-orange-900/30 p-4 flex gap-4 items-start">
              <div className="w-9 h-9 rounded-xl bg-orange-50 dark:bg-orange-900/20 flex items-center justify-center flex-shrink-0">
                <TrendingUp size={16} className="text-orange-500"/>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-xs font-semibold text-gray-800 dark:text-[#e6edf3]">Mode Promotion + Notifications</p>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-orange-100 dark:bg-orange-900/40 text-orange-600 dark:text-orange-300">PRO</span>
                </div>
                <p className="text-xs text-gray-400 dark:text-[#484f58]">Prix promo sur vos produits + notification automatique des clients fidèles via WhatsApp.</p>
              </div>
              <Lock size={13} className="text-orange-400 flex-shrink-0 mt-0.5"/>
            </div>
            <div className="bg-[var(--surface)] rounded-2xl border border-orange-100 dark:border-orange-900/30 p-4 flex gap-4 items-start">
              <div className="w-9 h-9 rounded-xl bg-orange-50 dark:bg-orange-900/20 flex items-center justify-center flex-shrink-0">
                <Users size={16} className="text-orange-500"/>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-xs font-semibold text-gray-800 dark:text-[#e6edf3]">Win-back clients inactifs</p>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-orange-100 dark:bg-orange-900/40 text-orange-600 dark:text-orange-300">PRO</span>
                </div>
                <p className="text-xs text-gray-400 dark:text-[#484f58]">Relance automatique des clients sans commande depuis 21 jours par WhatsApp.</p>
              </div>
              <Lock size={13} className="text-orange-400 flex-shrink-0 mt-0.5"/>
            </div>
            <div className="bg-[var(--surface)] rounded-2xl border border-orange-100 dark:border-orange-900/30 p-4 flex gap-4 items-start">
              <div className="w-9 h-9 rounded-xl bg-orange-50 dark:bg-orange-900/20 flex items-center justify-center flex-shrink-0">
                <CheckCircle2 size={16} className="text-orange-500"/>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-xs font-semibold text-gray-800 dark:text-[#e6edf3]">Avis clients automatique</p>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-orange-100 dark:bg-orange-900/40 text-orange-600 dark:text-orange-300">PRO</span>
                </div>
                <p className="text-xs text-gray-400 dark:text-[#484f58]">Demande d'avis 1-5 ⭐ envoyée automatiquement après chaque livraison.</p>
              </div>
              <Lock size={13} className="text-orange-400 flex-shrink-0 mt-0.5"/>
            </div>
          </div>
          <div className="mt-3 text-right">
            <button
              onClick={() => { window.location.href = "/subscription"; }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0a4d30] dark:text-emerald-400 hover:underline"
            >
              <Zap size={12}/> Voir les plans →
            </button>
          </div>
        </div>
      )}

      {/* Recent orders */}
      <div className="bg-[var(--surface)] rounded-2xl border border-[var(--border)] shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-50 dark:border-[#21262d]">
          <div>
            <h3 className="text-sm font-semibold text-gray-800 dark:text-[#e6edf3]">Dernières commandes</h3>
            <p className="text-xs text-gray-400 dark:text-[#484f58] mt-0.5">5 commandes les plus récentes</p>
          </div>
          <a href="/orders" className="text-xs font-medium text-brand-700 dark:text-brand-400 hover:text-brand-600 transition-colors flex items-center gap-1">
            Voir tout <ArrowUpRight size={12} />
          </a>
        </div>

        {orders.length === 0 ? (
          <div className="py-12 flex flex-col items-center gap-3">
            <ShoppingBag size={32} className="text-gray-200 dark:text-[#30363d]" />
            <p className="text-xs text-gray-400 dark:text-[#484f58] text-center max-w-xs">
              Aucune commande — le bot en créera automatiquement dès que les clients commanderont
            </p>
          </div>
        ) : (
          <>
            {/* Vue mobile — cartes */}
            <div className="sm:hidden divide-y divide-gray-50 dark:divide-[#21262d]">
              {orders.map((o) => {
                const st = STATUS[o.status] || STATUS.new;
                const product = o.items?.[0]?.product || "—";
                const more = (o.items?.length ?? 0) - 1;
                return (
                  <div key={o._id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[10px] font-mono font-semibold text-gray-300 dark:text-[#484f58]">
                          #{(o._id || "").slice(-4).toUpperCase()}
                        </span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${st.cls}`}>
                          <span className={`w-1 h-1 rounded-full ${st.dot}`} />
                          {st.label}
                        </span>
                      </div>
                      <div className="text-xs text-gray-600 dark:text-[#8b949e] truncate">{o.clientPhone}</div>
                      <div className="text-[11px] text-gray-400 dark:text-[#484f58] truncate">
                        {product}{more > 0 && <span className="ml-1">+{more}</span>}
                      </div>
                    </div>
                    <div className="text-sm font-bold text-gray-800 dark:text-[#e6edf3] shrink-0">
                      <Amt n={o.totalAmount || 0} />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Vue desktop — grille */}
            <div className="hidden sm:block divide-y divide-gray-50 dark:divide-[#21262d]">
              {orders.map((o) => {
                const st = STATUS[o.status] || STATUS.new;
                const product = o.items?.[0]?.product || "—";
                const more = (o.items?.length ?? 0) - 1;
                return (
                  <div
                    key={o._id}
                    className="grid items-center gap-3 px-5 py-3.5 hover:bg-gray-50/60 dark:hover:bg-[#1c2128] transition-colors"
                    style={{ gridTemplateColumns: "44px 1fr 1fr 100px 88px" }}
                  >
                    <span className="text-[11px] font-mono font-semibold text-gray-300 dark:text-[#484f58]">
                      #{(o._id || "").slice(-4).toUpperCase()}
                    </span>
                    <span className="text-xs text-gray-600 dark:text-[#8b949e] truncate">{o.clientPhone}</span>
                    <span className="text-xs text-gray-500 dark:text-[#6e7681] truncate">
                      {product}{more > 0 && <span className="text-gray-300 dark:text-[#484f58] ml-1">+{more}</span>}
                    </span>
                    <span className="text-sm font-semibold text-gray-800 dark:text-[#e6edf3]">
                      <Amt n={o.totalAmount || 0} />
                    </span>
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium ${st.cls}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                      {st.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
