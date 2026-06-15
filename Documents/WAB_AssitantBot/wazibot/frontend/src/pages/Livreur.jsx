import { useState, useEffect, useCallback } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { Package, CheckCircle2, LogOut, Loader2, Clock, RefreshCw, PackagePlus } from "lucide-react";


const BASE = import.meta.env.VITE_API_URL || "/api";

function api(token) {
  return axios.create({
    baseURL: BASE,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

// ── Écran PIN ─────────────────────────────────────────────────────────────────
function PinScreen({ shopCode: initialCode, onSuccess }) {
  const [shopCode,  setShopCode]  = useState(initialCode || "");
  const [pin,       setPin]       = useState("");
  const [loading,   setLoading]   = useState(false);
  const [shopLabel, setShopLabel] = useState("");

  useEffect(() => {
    if (initialCode) {
      api(null).get(`/delivery/shop-info/${initialCode.toUpperCase()}`)
        .then((r) => setShopLabel(r.data.shopName))
        .catch(() => {});
    }
  }, [initialCode]);

  const handlePinChange = (e) => {
    const val = e.target.value.replace(/\D/g, "").slice(0, 4);
    setPin(val);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!shopCode.trim()) return toast.error("Code boutique requis");
    if (pin.length !== 4) return toast.error("Le PIN doit contenir 4 chiffres");
    setLoading(true);
    try {
      const r = await api(null).post("/delivery/verify-pin", { shopCode, pin });
      sessionStorage.setItem("wazibot_delivery", r.data.token);
      sessionStorage.setItem("wazibot_delivery_shop", r.data.shopName);
      onSuccess(r.data.token, r.data.shopName, r.data.livreurName);
    } catch (err) {
      toast.error(err.response?.data?.error || "PIN incorrect");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-50 flex items-center justify-center p-4 overflow-hidden">
      <div className="w-full max-w-sm">

        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 rounded-3xl bg-[#0a4d30] flex items-center justify-center shadow-lg mb-4 text-3xl">
            🛵
          </div>
          <h1 className="text-xl font-bold text-gray-900">Espace Livreur</h1>
          <p className="text-sm text-gray-400 mt-1">{shopLabel || "Livraisons"}</p>
        </div>

        {/* Carte */}
        <form
          onSubmit={submit}
          className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 flex flex-col gap-5"
        >
          {/* Code boutique */}
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
              Code boutique
            </label>
            <input
              type="text"
              value={shopCode}
              onChange={(e) => setShopCode(e.target.value.toUpperCase())}
              placeholder="Ex : FOUNNA"
              maxLength={10}
              readOnly={!!initialCode}
              className={`w-full px-4 py-3 rounded-2xl border text-center text-lg font-bold tracking-widest outline-none transition-colors
                ${initialCode
                  ? "bg-gray-50 border-gray-200 text-gray-400 cursor-not-allowed"
                  : "border-gray-200 focus:border-[#25D366] text-gray-900"
                }`}
            />
          </div>

          {/* PIN */}
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
              Code PIN (4 chiffres)
            </label>
            <input
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={handlePinChange}
              placeholder="••••"
              maxLength={4}
              className="w-full px-4 py-3 rounded-2xl border border-gray-200 text-center text-2xl font-bold tracking-[12px] outline-none focus:border-[#25D366] transition-colors"
              autoFocus
            />
          </div>

          {/* Bouton */}
          <button
            type="submit"
            disabled={loading || pin.length !== 4}
            className="w-full py-3.5 rounded-2xl bg-[#0a4d30] text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed hover:brightness-110 transition-all active:scale-[.98]"
          >
            {loading
              ? <><Loader2 size={16} className="animate-spin" /> Vérification…</>
              : "Accéder aux livraisons"
            }
          </button>
        </form>

        <p className="text-center text-xs text-gray-300 mt-6">
          Contactez votre responsable pour obtenir le code boutique et le PIN.
        </p>
      </div>
    </div>
  );
}

// ── Carte commande ────────────────────────────────────────────────────────────
function OrderCard({ order, onDeliver, delivering }) {
  const items    = order.items || [];
  const itemsStr = items.map((i) => `${i.product}${i.quantity > 1 ? ` ×${i.quantity}` : ""}`).join(", ");
  const ref      = `#${(order._id || "").slice(-5).toUpperCase()}`;
  const phone    = (order.clientPhone || "").replace("whatsapp:", "");
  const amount   = (order.totalAmount || 0).toLocaleString("fr-FR");
  const date     = new Date(order.createdAt).toLocaleDateString("fr-FR", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
  });

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold font-mono text-gray-300">{ref}</span>
        <span className="flex items-center gap-1 text-[11px] text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full font-medium">
          <Clock size={10} /> En cours
        </span>
      </div>

      {/* Infos */}
      <div>
        <div className="text-sm font-semibold text-gray-800">{phone}</div>
        {order.deliveryAddress && (
          <div className="text-xs text-gray-400 mt-0.5">📍 {order.deliveryAddress}</div>
        )}
        <div className="text-xs text-gray-500 mt-1 leading-relaxed">{itemsStr || "—"}</div>
        {order.notes && (
          <div className="text-xs text-gray-400 mt-1 italic">"{order.notes}"</div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-1 border-t border-gray-50">
        <div>
          <span className="text-base font-bold text-gray-900">{amount} F</span>
          <span className="text-[10px] text-gray-300 ml-2">{date}</span>
        </div>
        <button
          onClick={() => onDeliver(order._id)}
          disabled={delivering === order._id}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 text-white text-xs font-bold disabled:opacity-50 hover:bg-emerald-600 transition-colors active:scale-[.97]"
        >
          {delivering === order._id
            ? <Loader2 size={12} className="animate-spin" />
            : <CheckCircle2 size={12} />
          }
          {delivering === order._id ? "…" : "Livré"}
        </button>
      </div>
    </div>
  );
}

// ── Écran commandes ───────────────────────────────────────────────────────────
function OrdersScreen({ token, shopName, livreurName, onLogout }) {
  const [orders,     setOrders]     = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [delivering, setDelivering] = useState(null);
  const [claimRef,   setClaimRef]   = useState("");
  const [claiming,   setClaiming]   = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api(token).get("/delivery/orders");
      setOrders(r.data.orders || []);
    } catch {
      toast.error("Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const handleClaim = async (e) => {
    e.preventDefault();
    const ref = claimRef.replace(/[^a-zA-Z0-9]/g, "").trim().toUpperCase();
    if (ref.length !== 5) return toast.error("La référence doit faire 5 caractères");
    setClaiming(true);
    try {
      const r = await api(token).post("/delivery/orders/claim", { ref });
      const newOrder = r.data.order;
      setOrders((prev) =>
        prev.find((o) => o._id === newOrder._id) ? prev : [newOrder, ...prev]
      );
      setClaimRef("");
      toast.success(`Commande #${ref} ajoutée à votre liste ✅`);
    } catch (err) {
      toast.error(err.response?.data?.error || "Commande introuvable");
    } finally {
      setClaiming(false);
    }
  };

  const handleDeliver = async (orderId) => {
    setDelivering(orderId);
    try {
      await api(token).patch(`/delivery/orders/${orderId}/deliver`);
      toast.success("Commande marquée livrée ✅");
      setOrders((prev) => prev.filter((o) => o._id !== orderId));
    } catch (err) {
      toast.error(err.response?.data?.error || "Erreur");
    } finally {
      setDelivering(null);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">

      {/* Header */}
      <div className="bg-[#0a4d30] px-4 pt-10 pb-5 text-white">
        <div className="flex items-center justify-between max-w-lg mx-auto">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center text-xl">
              🛵
            </div>
            <div>
              <div className="text-xs text-white/50 font-medium">{shopName}</div>
              <div className="text-sm font-bold leading-tight">{livreurName || "Livreur"}</div>
            </div>
          </div>
          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs text-white/70 transition-colors"
          >
            <LogOut size={12} /> Quitter
          </button>
        </div>
      </div>

      {/* Contenu */}
      <div className="max-w-lg mx-auto px-4 py-5">

        {/* Saisie référence commande */}
        <form onSubmit={handleClaim} className="flex gap-2 mb-5">
          <div className="relative flex-1">
            <PackagePlus size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-300" />
            <input
              type="text"
              value={claimRef}
              onChange={(e) =>
                setClaimRef(e.target.value.replace(/[^a-zA-Z0-9]/g, "").slice(0, 5).toUpperCase())
              }
              placeholder="Réf. colis (ex: A4B2C)"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-mono font-bold tracking-widest outline-none focus:border-[#25D366] transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={claiming || claimRef.length !== 5}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0a4d30] text-white text-xs font-bold disabled:opacity-40 hover:brightness-110 transition-all active:scale-[.97] whitespace-nowrap"
          >
            {claiming ? <Loader2 size={13} className="animate-spin" /> : "Prendre en charge"}
          </button>
        </form>

        {/* Compteur + refresh */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <span className="text-sm font-bold text-gray-800">
              {loading ? "…" : orders.length} commande{orders.length !== 1 ? "s" : ""} à livrer
            </span>
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs text-gray-500 hover:bg-gray-50 transition-colors disabled:opacity-40"
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
            Actualiser
          </button>
        </div>

        {/* Chargement */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <Loader2 size={24} className="animate-spin text-[#25D366]" />
            <span className="text-sm text-gray-400">Chargement…</span>
          </div>
        )}

        {/* Vide */}
        {!loading && orders.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-50 flex items-center justify-center">
              <Package size={28} className="text-emerald-400" />
            </div>
            <div className="text-sm font-semibold text-gray-700">Aucune commande assignée</div>
            <div className="text-xs text-gray-400">Saisissez une référence ci-dessus pour prendre en charge un colis.</div>
          </div>
        )}

        {/* Liste */}
        {!loading && orders.length > 0 && (
          <div className="flex flex-col gap-3">
            {orders.map((o) => (
              <OrderCard
                key={o._id}
                order={o}
                onDeliver={handleDeliver}
                delivering={delivering}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Export principal ──────────────────────────────────────────────────────────
export default function Livreur() {
  const { shopCode }            = useParams();
  const [token,    setToken]    = useState(() => sessionStorage.getItem("wazibot_delivery"));
  const [shopName, setShopName] = useState(() => sessionStorage.getItem("wazibot_delivery_shop") || "");

  const [livreurName, setLivreurName] = useState(() => sessionStorage.getItem("wazibot_delivery_livreur") || "");

  const handleSuccess = (t, name, lName) => {
    setToken(t);
    setShopName(name);
    setLivreurName(lName || "");
    if (lName) sessionStorage.setItem("wazibot_delivery_livreur", lName);
  };

  const handleLogout = () => {
    sessionStorage.removeItem("wazibot_delivery");
    sessionStorage.removeItem("wazibot_delivery_shop");
    sessionStorage.removeItem("wazibot_delivery_livreur");
    setToken(null);
    setShopName("");
    setLivreurName("");
  };

  if (token) {
    return <OrdersScreen token={token} shopName={shopName} livreurName={livreurName} onLogout={handleLogout} />;
  }

  return <PinScreen shopCode={shopCode} onSuccess={handleSuccess} />;
}
