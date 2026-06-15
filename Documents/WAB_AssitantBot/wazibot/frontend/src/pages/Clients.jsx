import { useEffect, useState } from "react";
import { Users, TrendingUp, UserCheck, Star, Search, ChevronLeft, ChevronRight, X, ShoppingBag, MessageCircle, Award } from "lucide-react";
import Amt from "../components/Amt";
import { getClients } from "../hooks/useApi";
import { useSocket } from "../hooks/useSocket";
import { useAuth } from "../context/AuthContext";
import { API } from "../context/AuthContext";

const AVATAR_COLORS = [
  { bg:"#EAF3DE", c:"#3B6D11" }, { bg:"#E6F1FB", c:"#185FA5" },
  { bg:"#FAEEDA", c:"#854F0B" }, { bg:"#EEEDFE", c:"#534AB7" },
  { bg:"#E1F5EE", c:"#0F6E56" },
];
function avatarColor(phone) {
  return AVATAR_COLORS[(phone||"").charCodeAt((phone||"").length-1) % AVATAR_COLORS.length];
}
function initials(phone) {
  return (phone||"").replace("whatsapp:","").replace("+","").slice(-4,-2).toUpperCase();
}
function fdate(d) {
  return new Date(d).toLocaleDateString("fr-FR",{ day:"2-digit", month:"short", year:"numeric" });
}
function ftime(d) {
  return new Date(d).toLocaleDateString("fr-FR",{ day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit" });
}

const BADGE = {
  vip:    { label:"⭐ VIP",   cls:"bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50" },
  loyal:  { label:"Fidèle",  cls:"bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50" },
  active: { label:"Actif",   cls:"bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300 border border-blue-200 dark:border-blue-800/50" },
  new:    { label:"Nouveau", cls:"bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400 border border-gray-200 dark:border-gray-700" },
};

function getBadge(spent) {
  if (spent >= 100000) return BADGE.vip;
  if (spent >= 30000)  return BADGE.loyal;
  if (spent > 0)       return BADGE.active;
  return BADGE.new;
}

function ClientBadge({ spent }) {
  const b = getBadge(spent);
  return (
    <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${b.cls}`}>
      {b.label}
    </span>
  );
}

const SORTS = [
  { key:"lastActivity", label:"Récents" },
  { key:"totalSpent",   label:"Dépenses" },
  { key:"totalOrders",  label:"Commandes" },
];

const STATUS_LABEL = {
  new: { label: "En attente", cls: "bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300" },
  paid: { label: "Payé", cls: "bg-indigo-50 text-indigo-700 dark:bg-indigo-900/20 dark:text-indigo-300" },
  processing: { label: "En cours", cls: "bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300" },
  delivered: { label: "Livré", cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300" },
  cancelled: { label: "Annulé", cls: "bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-300" },
};

function loyaltyScore(orders, spent) {
  if (spent >= 100000 || orders >= 10) return { label: "⭐ VIP",      bar: 100, color: "bg-amber-400" };
  if (spent >= 50000  || orders >= 5)  return { label: "💎 Fidèle",   bar: 66,  color: "bg-emerald-500" };
  if (spent > 0       || orders >= 1)  return { label: "🔵 Régulier", bar: 33,  color: "bg-blue-500" };
  return                                      { label: "🆕 Nouveau",  bar: 10,  color: "bg-gray-400" };
}

function ClientProfileModal({ clientId, onClose }) {
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    API.get(`/clients/${clientId}`)
      .then(r => setData(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [clientId]);

  const cl       = data?.client;
  const orders   = data?.orders   || [];
  const topProds = data?.topProducts || [];
  const avgRating      = data?.avgRating;
  const ratingCount    = data?.ratingCount || 0;
  const lastBotMessage = data?.lastBotMessage;

  const spent  = cl?.totalSpent  || 0;
  const nOrders = cl?.totalOrders || 0;
  const avg    = nOrders > 0 ? Math.round(spent / nOrders) : 0;
  const loyalty = loyaltyScore(nOrders, spent);
  const { bg, c: col } = cl ? avatarColor(cl.phone) : { bg: "#eee", c: "#888" };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="bg-white dark:bg-[#161b22] rounded-2xl border border-gray-100 dark:border-[#30363d] shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between p-5 border-b border-gray-100 dark:border-[#21262d]">
          <div className="flex items-center gap-3">
            {cl && (
              <div className="w-12 h-12 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0"
                style={{ background: bg, color: col }}>
                {initials(cl.phone)}
              </div>
            )}
            <div>
              <p className="text-sm font-bold text-gray-900 dark:text-[#e6edf3]">{cl?.name || "Client sans nom"}</p>
              <p className="text-xs text-gray-400 dark:text-[#6e7681]">{cl?.phone?.replace("whatsapp:", "") || "—"}</p>
              {cl && <p className="text-[10px] text-gray-400 dark:text-[#484f58] mt-0.5">Client depuis {fdate(cl.createdAt)}</p>}
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 dark:hover:text-[#e6edf3] transition-colors mt-0.5">
            <X size={16} />
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 gap-3">
            <div className="w-5 h-5 rounded-full border-2 border-[#25D366] border-t-transparent animate-spin" />
            <span className="text-xs text-gray-400 dark:text-[#484f58]">Chargement…</span>
          </div>
        ) : (
          <div className="p-5 space-y-5">

            {/* Score de fidélité */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-gray-600 dark:text-[#8b949e] flex items-center gap-1.5">
                  <Award size={12} /> Score de fidélité
                </span>
                <span className="text-xs font-bold text-gray-800 dark:text-[#e6edf3]">{loyalty.label}</span>
              </div>
              <div className="h-1.5 bg-gray-100 dark:bg-[#21262d] rounded-full overflow-hidden">
                <div className={`h-full rounded-full transition-all ${loyalty.color}`} style={{ width: `${loyalty.bar}%` }} />
              </div>
            </div>

            {/* Stat pills */}
            <div className="grid grid-cols-2 gap-3">
              {[
                { icon: ShoppingBag, label: "Commandes",   value: `${nOrders}` },
                { icon: TrendingUp,  label: "Total dépensé", value: <Amt n={spent} /> },
                { icon: UserCheck,   label: "Panier moyen", value: avg > 0 ? <Amt n={avg} /> : "—" },
                { icon: Star,        label: "Note moyenne",
                  value: avgRating ? `${"⭐".repeat(Math.round(avgRating))} ${avgRating}/5` : "—",
                  sub: ratingCount > 0 ? `${ratingCount} avis` : null },
              ].map(({ icon: Icon, label, value, sub }) => (
                <div key={label} className="bg-gray-50 dark:bg-[#1c2128] rounded-xl p-3">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Icon size={11} className="text-gray-400 dark:text-[#6e7681]" />
                    <span className="text-[10px] text-gray-400 dark:text-[#6e7681]">{label}</span>
                  </div>
                  <p className="text-sm font-bold text-gray-800 dark:text-[#e6edf3]">{value}</p>
                  {sub && <p className="text-[10px] text-gray-400 dark:text-[#484f58]">{sub}</p>}
                </div>
              ))}
            </div>

            {/* Top produits */}
            {topProds.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-gray-600 dark:text-[#8b949e] mb-2">Produits favoris</p>
                <div className="flex flex-wrap gap-2">
                  {topProds.map((p, i) => (
                    <span key={p._id} className="text-[11px] px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-100 dark:border-emerald-800/40">
                      {i === 0 ? "🥇" : i === 1 ? "🥈" : "🥉"} {p._id} <span className="opacity-60">×{p.count}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Dernière interaction bot */}
            {lastBotMessage && (
              <div className="flex items-center gap-2 text-xs text-gray-400 dark:text-[#6e7681]">
                <MessageCircle size={12} />
                Dernier message WhatsApp : {ftime(lastBotMessage)}
              </div>
            )}

            {/* Historique commandes */}
            {orders.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-gray-600 dark:text-[#8b949e] mb-2">Dernières commandes</p>
                <div className="space-y-2">
                  {orders.slice(0, 5).map(o => {
                    const s = STATUS_LABEL[o.status] || STATUS_LABEL.new;
                    return (
                      <div key={o._id} className="flex items-center justify-between py-2 border-b border-gray-50 dark:border-[#21262d] last:border-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono text-gray-400 dark:text-[#484f58]">
                            #{o._id.slice(-5).toUpperCase()}
                          </span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${s.cls}`}>{s.label}</span>
                          {o.rating && <span className="text-[10px] text-amber-500">{"⭐".repeat(o.rating)}</span>}
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-semibold text-gray-700 dark:text-[#e6edf3]">
                            <Amt n={o.totalAmount || 0} />
                          </p>
                          <p className="text-[10px] text-gray-400 dark:text-[#484f58]">{fdate(o.createdAt)}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Clients() {
  const { user } = useAuth();
  const isAdvanced = user?.plan === "starter" || user?.plan === "pro";

  const [clients,        setClients]        = useState([]);
  const [loading,        setLoading]        = useState(true);
  const [search,         setSearch]         = useState("");
  const [sortBy,         setSortBy]         = useState("lastActivity");
  const [page,           setPage]           = useState(1);
  const [selectedClient, setSelectedClient] = useState(null);

  const PAGE_SIZE = 10;

  const load = () => {
    setLoading(true);
    getClients().then((r) => setClients(r.data)).catch(()=>{}).finally(()=>setLoading(false));
  };
  useEffect(() => { load(); }, []);
  useSocket({ onOrderUpdated: load, onOrder: load, onPayment: load });

  const filtered = clients
    .filter((c) => !search || c.phone.includes(search) || (c.name||"").toLowerCase().includes(search.toLowerCase()))
    .sort((a,b) => {
      if (sortBy === "totalSpent")  return (b.totalSpent||0)  - (a.totalSpent||0);
      if (sortBy === "totalOrders") return (b.totalOrders||0) - (a.totalOrders||0);
      return new Date(b.lastActivity) - new Date(a.lastActivity);
    });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage   = Math.min(page, totalPages);
  const paginated  = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const goTo = (p) => setPage(Math.max(1, Math.min(p, totalPages)));

  // Reset page when search or sort changes
  useEffect(() => { setPage(1); }, [search, sortBy]);

  const totalClients = clients.length;
  const totalRevenue = clients.reduce((s,c) => s + (c.totalSpent||0), 0);
  const vipCount     = clients.filter((c) => (c.totalSpent||0) >= 100000).length;
  const activeCount  = clients.filter((c) => (c.totalOrders||0) > 0).length;

  const statCards = [
    {
      label:"Total clients",
      value: totalClients,
      sub: `${activeCount} avec commande(s)`,
      icon: Users,
      iconBg:"bg-blue-50 dark:bg-blue-900/20",
      iconColor:"text-blue-600 dark:text-blue-400",
      valueColor:"text-gray-900 dark:text-[#e6edf3]",
    },
    {
      label:"Revenus cumulés",
      value: <Amt n={totalRevenue} />,
      sub:"Commandes livrées",
      icon: TrendingUp,
      iconBg:"bg-emerald-50 dark:bg-emerald-900/20",
      iconColor:"text-emerald-600 dark:text-emerald-400",
      valueColor:"text-emerald-700 dark:text-emerald-400",
    },
    {
      label:"Clients actifs",
      value: activeCount,
      sub:"≥ 1 commande passée",
      icon: UserCheck,
      iconBg:"bg-purple-50 dark:bg-purple-900/20",
      iconColor:"text-purple-600 dark:text-purple-400",
      valueColor:"text-gray-900 dark:text-[#e6edf3]",
    },
    {
      label:"Clients VIP",
      value: vipCount,
      sub:"≥ 100 000 CFA dépensés",
      icon: Star,
      iconBg:"bg-amber-50 dark:bg-amber-900/20",
      iconColor:"text-amber-500 dark:text-amber-400",
      valueColor:"text-amber-600 dark:text-amber-400",
    },
  ];

  return (
    <div className="p-3 sm:p-6 lg:p-8 max-w-7xl mx-auto">

      {/* Header */}
      <div className="mb-7">
        <h1 className="text-xl font-bold text-gray-900 dark:text-[#e6edf3]">Clients</h1>
        <p className="text-sm text-gray-400 dark:text-[#484f58] mt-0.5">
          {totalClients} client(s) enregistré(s) · Mis à jour en temps réel
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {statCards.map(({ label, value, sub, icon: Icon, iconBg, iconColor, valueColor }) => (
          <div
            key={label}
            className="card-hover bg-white dark:bg-[#161b22] rounded-2xl border border-gray-100 dark:border-[#30363d] shadow-sm p-5 flex flex-col gap-3"
          >
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${iconBg}`}>
              <Icon size={18} className={iconColor} />
            </div>
            <div>
              <div className={`text-2xl font-bold tracking-tight ${valueColor}`}>{value}</div>
              <div className="text-xs text-gray-500 dark:text-[#6e7681] mt-0.5">{label}</div>
            </div>
            {sub && (
              <div className="text-xs text-gray-400 dark:text-[#484f58] border-t border-gray-50 dark:border-[#21262d] pt-2">
                {sub}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Search + Sort toolbar */}
      <div className="flex gap-3 mb-4 items-center flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-[#484f58] pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par téléphone ou nom…"
            className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#30363d] bg-white dark:bg-[#161b22] text-sm text-gray-800 dark:text-[#e6edf3] placeholder-gray-400 dark:placeholder-[#484f58] outline-none focus:border-[#25D366] dark:focus:border-[#25D366] transition-colors"
          />
        </div>
        <div className="flex gap-1 bg-gray-100 dark:bg-[#1c2128] rounded-xl p-1 flex-shrink-0">
          {SORTS.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setSortBy(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                sortBy === key
                  ? "bg-white dark:bg-[#161b22] text-gray-800 dark:text-[#e6edf3] shadow-sm"
                  : "text-gray-500 dark:text-[#6e7681] hover:text-gray-700 dark:hover:text-[#8b949e]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Bannière upgrade pour Free */}
      {!isAdvanced && (
        <div className="mb-4 rounded-2xl border border-blue-100 dark:border-blue-900/30 bg-blue-50/70 dark:bg-blue-900/10 px-4 py-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
              <UserCheck size={18} className="text-blue-500"/>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-blue-800 dark:text-blue-300">Fiches clients enrichies — Starter & Pro</p>
              <p className="text-xs text-blue-600/80 dark:text-blue-400/80 mt-0.5">
                Cliquez sur un client pour voir : historique des commandes, score de fidélité, note moyenne, dernier message WhatsApp.
              </p>
            </div>
          </div>
          <button
            onClick={() => { window.location.href = "/subscription"; }}
            className="w-full sm:w-auto flex-shrink-0 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors text-center"
          >
            Passer à Starter
          </button>
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-[#161b22] rounded-2xl border border-gray-100 dark:border-[#30363d] shadow-sm overflow-hidden">

        {/* ── Cartes mobile (< sm) ── */}
        <div className="sm:hidden">
          {loading ? (
            <div className="py-16 flex flex-col items-center gap-3">
              <div className="w-6 h-6 rounded-full border-2 border-[#25D366] border-t-transparent animate-spin" />
              <span className="text-xs text-gray-400 dark:text-[#484f58]">Chargement…</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 flex flex-col items-center gap-3">
              <Users size={28} className="text-gray-300 dark:text-[#30363d]" />
              <p className="text-sm text-gray-400 dark:text-[#484f58] text-center max-w-xs">
                {search ? "Aucun client trouvé" : "Aucun client pour l'instant"}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-50 dark:divide-[#21262d]">
              {paginated.map((c) => {
                const { bg, c: col } = avatarColor(c.phone);
                const spent  = c.totalSpent  || 0;
                const orders = c.totalOrders || 0;
                return (
                  <div
                    key={c._id}
                    onClick={() => isAdvanced && setSelectedClient(c._id)}
                    className={`flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50/60 dark:hover:bg-[#1c2128] transition-colors ${isAdvanced ? "cursor-pointer" : ""}`}
                  >
                    <div className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
                      style={{ background: bg, color: col }}>
                      {initials(c.phone)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-sm font-medium text-gray-800 dark:text-[#e6edf3] truncate">{c.name || "—"}</span>
                        <ClientBadge spent={spent}/>
                      </div>
                      <p className="text-[11px] text-gray-500 dark:text-[#6e7681] truncate">{c.phone.replace("whatsapp:","")}</p>
                      <div className="flex items-center gap-3 mt-0.5">
                        <span className="text-[10px] text-gray-400 dark:text-[#484f58]">{orders} cmd</span>
                        {spent > 0 && <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400"><Amt n={spent} /></span>}
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-[10px] text-gray-400 dark:text-[#484f58]">
                        {c.lastActivity ? ftime(c.lastActivity) : "—"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Table desktop (≥ sm) ── */}
        <div className="hidden sm:block">

        {/* Table header */}
        <div className="grid bg-gray-50 dark:bg-[#1c2128] border-b border-gray-100 dark:border-[#30363d]"
          style={{ gridTemplateColumns:"2fr 1.4fr 0.8fr 1.1fr 0.9fr 0.8fr 1.2fr 1.1fr" }}
        >
          {["Client","Téléphone","Commandes","Total dépensé","Panier moyen","Niveau","Dernière activité","Client depuis"].map((h) => (
            <div key={h} className="px-4 py-3 text-[11px] font-medium text-gray-400 dark:text-[#6e7681] whitespace-nowrap">
              {h}
            </div>
          ))}
        </div>

        {/* Rows */}
        {loading ? (
          <div className="py-16 flex flex-col items-center gap-3">
            <div className="w-6 h-6 rounded-full border-2 border-[#25D366] border-t-transparent animate-spin" />
            <span className="text-xs text-gray-400 dark:text-[#484f58]">Chargement…</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-gray-50 dark:bg-[#1c2128] flex items-center justify-center">
              <Users size={28} className="text-gray-300 dark:text-[#30363d]" />
            </div>
            <p className="text-sm text-gray-400 dark:text-[#484f58] text-center max-w-xs">
              {search
                ? "Aucun client trouvé pour cette recherche"
                : "Aucun client — ils apparaissent dès qu'ils envoient un message WhatsApp"}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-50 dark:divide-[#21262d]">
            {paginated.map((c) => {
              const { bg, c: col } = avatarColor(c.phone);
              const spent  = c.totalSpent  || 0;
              const orders = c.totalOrders || 0;
              const avg    = orders > 0 ? Math.round(spent / orders) : 0;
              return (
                <div
                  key={c._id}
                  onClick={() => isAdvanced && setSelectedClient(c._id)}
                  className={`grid items-center hover:bg-gray-50/60 dark:hover:bg-[#1c2128] transition-colors ${isAdvanced ? "cursor-pointer" : ""}`}
                  style={{ gridTemplateColumns:"2fr 1.4fr 0.8fr 1.1fr 0.9fr 0.8fr 1.2fr 1.1fr" }}
                >
                  <div className="px-4 py-3.5 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0" style={{ background: bg, color: col }}>
                      {initials(c.phone)}
                    </div>
                    <span className="text-sm font-medium text-gray-800 dark:text-[#e6edf3] truncate">{c.name || "—"}</span>
                  </div>
                  <div className="px-4 py-3.5 text-xs text-gray-500 dark:text-[#6e7681] truncate">{c.phone.replace("whatsapp:","")}</div>
                  <div className="px-4 py-3.5 flex items-baseline gap-1">
                    <span className="text-sm font-semibold text-gray-800 dark:text-[#e6edf3]">{orders}</span>
                    <span className="text-[10px] text-gray-400 dark:text-[#484f58]">cmd</span>
                  </div>
                  <div className="px-4 py-3.5">
                    {spent > 0 ? (
                      <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400"><Amt n={spent} /></span>
                    ) : (
                      <span className="text-xs text-gray-300 dark:text-[#484f58]"><Amt n={0} /></span>
                    )}
                  </div>
                  <div className="px-4 py-3.5 text-xs text-gray-500 dark:text-[#6e7681]">{avg > 0 ? <Amt n={avg} /> : "—"}</div>
                  <div className="px-4 py-3.5"><ClientBadge spent={spent} /></div>
                  <div className="px-4 py-3.5 text-[11px] text-gray-400 dark:text-[#484f58]">{c.lastActivity ? ftime(c.lastActivity) : "—"}</div>
                  <div className="px-4 py-3.5 text-[11px] text-gray-400 dark:text-[#484f58]">{c.createdAt ? fdate(c.createdAt) : "—"}</div>
                </div>
              );
            })}
          </div>
        )}

        </div>{/* fin table desktop */}

        {/* Footer pagination */}
        {!loading && filtered.length > 0 && (
          <div className="px-5 py-3 bg-gray-50 dark:bg-[#1c2128] border-t border-gray-100 dark:border-[#30363d] flex items-center justify-between gap-4">
            <span className="text-[11px] text-gray-400 dark:text-[#484f58]">
              {filtered.length === clients.length
                ? `${clients.length} client(s) au total`
                : `${filtered.length} résultat(s) sur ${clients.length}`}
              {totalPages > 1 && ` · Page ${safePage}/${totalPages}`}
            </span>

            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => goTo(safePage - 1)}
                  disabled={safePage === 1}
                  className="w-7 h-7 flex items-center justify-center rounded-lg border border-gray-200 dark:border-[#30363d] bg-white dark:bg-[#161b22] text-gray-500 dark:text-[#6e7681] hover:bg-gray-50 dark:hover:bg-[#1c2128] disabled:opacity-30 disabled:cursor-default transition-colors"
                >
                  <ChevronLeft size={13} />
                </button>

                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
                  .reduce((acc, p, idx, arr) => {
                    if (idx > 0 && p - arr[idx - 1] > 1) acc.push("…");
                    acc.push(p);
                    return acc;
                  }, [])
                  .map((p, i) =>
                    p === "…" ? (
                      <span key={`dots-${i}`} className="px-1 text-xs text-gray-400 dark:text-[#484f58]">…</span>
                    ) : (
                      <button
                        key={p}
                        onClick={() => goTo(p)}
                        className={`w-7 h-7 flex items-center justify-center rounded-lg text-xs font-medium transition-colors ${
                          p === safePage
                            ? "bg-[#0a4d30] text-white"
                            : "border border-gray-200 dark:border-[#30363d] bg-white dark:bg-[#161b22] text-gray-600 dark:text-[#6e7681] hover:bg-gray-50 dark:hover:bg-[#1c2128]"
                        }`}
                      >
                        {p}
                      </button>
                    )
                  )}

                <button
                  onClick={() => goTo(safePage + 1)}
                  disabled={safePage === totalPages}
                  className="w-7 h-7 flex items-center justify-center rounded-lg border border-gray-200 dark:border-[#30363d] bg-white dark:bg-[#161b22] text-gray-500 dark:text-[#6e7681] hover:bg-gray-50 dark:hover:bg-[#1c2128] disabled:opacity-30 disabled:cursor-default transition-colors"
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {selectedClient && (
        <ClientProfileModal clientId={selectedClient} onClose={() => setSelectedClient(null)} />
      )}
    </div>
  );
}
