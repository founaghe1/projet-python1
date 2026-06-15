import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  Pencil, Check, X, AlertCircle, Truck, XCircle, RotateCcw,
  Clock, CheckCircle, Banknote, LayoutList, Columns, Camera,
  ShoppingBag, Package, ChevronLeft, ChevronRight, Trash2,
} from "lucide-react";
import {
  getOrders, updateOrderStatus, updateOrderAmount,
  toggleOrderPayment, deleteOrder, confirmScreenshotPayment, fetchScreenshotBlob,
  getProducts,
} from "../hooks/useApi";
import { useSocket } from "../hooks/useSocket";
import { useAuth } from "../context/AuthContext";
import Amt from "../components/Amt";

// ─── Config statuts ───────────────────────────────────────────────────────────
const STATUS = {
  new:        { label:"Nouveau",  cls:"bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300",           dot:"bg-blue-400"    },
  paid:       { label:"Payé",     cls:"bg-sky-50 text-sky-700 dark:bg-sky-900/20 dark:text-sky-300",               dot:"bg-sky-400"     },
  processing: { label:"En cours", cls:"bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300",       dot:"bg-amber-400"   },
  delivered:  { label:"Livré",    cls:"bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300",dot:"bg-emerald-400" },
  cancelled:  { label:"Annulé",   cls:"bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-300",               dot:"bg-red-400"     },
};

const TRANSITIONS = {
  new:        ["processing", "cancelled"],
  paid:       ["processing", "cancelled"],
  processing: ["delivered",  "cancelled"],
  delivered:  ["cancelled"],
  cancelled:  ["new"],
};

const TRANSITION_BTN = {
  paid:       { label:"Marquer payé", icon: CheckCircle, cls:"bg-sky-50 text-sky-700 hover:bg-sky-100 dark:bg-sky-900/20 dark:text-sky-300"       },
  processing: { label:"Confirmer",    icon: Clock,       cls:"bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/20 dark:text-amber-300" },
  delivered:  { label:"Livré ✅",     icon: Truck,       cls:"bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-300" },
  cancelled:  { label:"Annuler",      icon: XCircle,     cls:"bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-300"         },
  new:        { label:"Réouvrir",     icon: RotateCcw,   cls:"bg-green-50 text-green-700 hover:bg-green-100 dark:bg-green-900/20 dark:text-green-300" },
};

const KANBAN_COLS = [
  { id:"new",        label:"En attente", emoji:"🕐", statuses:["new","paid"],    titleCls:"text-blue-700 dark:text-blue-300",    badgeCls:"bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300",    overCls:"bg-blue-50/60 dark:bg-blue-900/10 border-blue-300 dark:border-blue-700"     },
  { id:"processing", label:"En cours",   emoji:"⚙️", statuses:["processing"],    titleCls:"text-amber-700 dark:text-amber-300",  badgeCls:"bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300", overCls:"bg-amber-50/60 dark:bg-amber-900/10 border-amber-300 dark:border-amber-700" },
  { id:"delivered",  label:"Livré",      emoji:"✅", statuses:["delivered"],     titleCls:"text-emerald-700 dark:text-emerald-300", badgeCls:"bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300", overCls:"bg-emerald-50/60 dark:bg-emerald-900/10 border-emerald-300 dark:border-emerald-700" },
  { id:"cancelled",  label:"Annulé",     emoji:"❌", statuses:["cancelled"],     titleCls:"text-red-600 dark:text-red-300",      badgeCls:"bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-300",         overCls:"bg-red-50/60 dark:bg-red-900/10 border-red-300 dark:border-red-700"         },
];

// ─── AmountCell ───────────────────────────────────────────────────────────────
function AmountCell({ order, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [amount,  setAmount]  = useState(String(order.totalAmount || ""));
  const [product, setProduct] = useState(order.items?.[0]?.product || "");
  const [saving,  setSaving]  = useState(false);
  const isZero      = !order.totalAmount || order.totalAmount < 200;
  const isDelivered = order.status === "delivered";

  const save = async () => {
    const parsed = Number(amount);
    if (!parsed || parsed < 1) return toast.error("Montant invalide");
    setSaving(true);
    try {
      await updateOrderAmount(order._id, parsed, product);
      toast.success("Montant mis à jour !");
      setEditing(false);
      onSaved();
    } catch (err) {
      toast.error(err.response?.data?.error || "Erreur");
    } finally { setSaving(false); }
  };

  if (editing) {
    return (
      <div className="flex flex-col gap-1 min-w-[160px]">
        <input
          autoFocus type="text" value={product}
          onChange={(e) => setProduct(e.target.value)}
          placeholder="Nom produit"
          className="px-2 py-1 rounded-lg border border-[var(--border)] text-[11px] outline-none bg-[var(--surface)] text-[var(--text-1)]"
        />
        <div className="flex gap-1">
          <input
            type="number" value={amount} min="1"
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEditing(false); }}
            placeholder="Montant FCFA"
            className="flex-1 px-2 py-1 rounded-lg border border-[#25D366] text-xs font-medium outline-none bg-[var(--surface)] text-[var(--text-1)]"
          />
          <button onClick={save} disabled={saving}
            className="bg-[#25D366] border-0 rounded-lg px-2 cursor-pointer flex items-center justify-center">
            {saving
              ? <div className="w-2.5 h-2.5 border-2 border-white border-t-transparent rounded-full animate-spin"/>
              : <Check size={11} className="text-white"/>}
          </button>
          <button onClick={() => setEditing(false)}
            className="bg-[var(--surface-2)] border-0 rounded-lg px-2 cursor-pointer">
            <X size={11} className="text-[var(--text-3)]"/>
          </button>
        </div>
      </div>
    );
  }

  if (isDelivered) {
    return (
      <span className="text-[13px] font-semibold text-[var(--text-1)]">
        {order.totalAmount ? <Amt n={order.totalAmount} /> : "—"}
      </span>
    );
  }

  return (
    <button
      onClick={() => { setAmount(String(order.totalAmount || "")); setProduct(order.items?.[0]?.product || ""); setEditing(true); }}
      className="flex items-center gap-1.5 bg-transparent border-0 p-0 cursor-pointer group"
    >
      {isZero
        ? <span className="flex items-center gap-1 text-red-500 font-medium text-[12px]"><AlertCircle size={12}/> Définir</span>
        : <span className="text-[13px] font-semibold text-[var(--text-1)]"><Amt n={order.totalAmount} /></span>
      }
      <Pencil size={10} className={`${isZero ? "text-red-400" : "text-[var(--text-4)] opacity-0 group-hover:opacity-100"} transition-opacity`}/>
    </button>
  );
}

// ─── PaymentBadge ─────────────────────────────────────────────────────────────
function PaymentBadge({ order, onToggled }) {
  const [loading, setLoading] = useState(false);
  const paid = order.isPaid;

  const toggle = async (e) => {
    e.stopPropagation();
    setLoading(true);
    try { await toggleOrderPayment(order._id); onToggled(); }
    catch { /**/ }
    finally { setLoading(false); }
  };

  return (
    <div>
      <button
        onClick={toggle} disabled={loading}
        title={paid ? "Cliquer pour marquer non payé" : "Cliquer pour marquer payé"}
        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border-0 cursor-pointer text-[11px] font-semibold transition-colors
          ${paid ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300" : "bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-300"}
          ${loading ? "opacity-60" : ""}`}
      >
        <Banknote size={10}/>{paid ? "Payé ✅" : "Non payé"}
      </button>
      {paid && order.paidAt && (
        <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
          {new Date(order.paidAt).toLocaleDateString("fr-FR", { day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit" })}
        </p>
      )}
    </div>
  );
}

// ─── StatusActions ────────────────────────────────────────────────────────────
function StatusActions({ order, onUpdated }) {
  const [loading, setLoading] = useState(null);
  const transitions = TRANSITIONS[order.status] || [];
  if (transitions.length === 0) return <span className="text-xs text-[var(--text-4)]">—</span>;

  const doTransition = async (newStatus) => {
    setLoading(newStatus);
    try {
      await updateOrderStatus(order._id, newStatus);
      const labels = { paid:"Commande marquée payée", delivered:"✅ Commande livrée", cancelled:"Commande annulée", processing:"En cours de traitement", new:"Commande réouverte" };
      toast.success(labels[newStatus] || "Statut mis à jour");
      onUpdated();
    } catch (err) {
      toast.error(err.response?.data?.error || "Erreur");
    } finally { setLoading(null); }
  };

  return (
    <div className="flex gap-1 flex-wrap">
      {transitions.map((t) => {
        const cfg = TRANSITION_BTN[t];
        const Icon = cfg.icon;
        const isLoading = loading === t;
        return (
          <button key={t} onClick={() => doTransition(t)} disabled={!!loading}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border-0 text-[11px] font-medium cursor-pointer transition-colors
              ${cfg.cls} ${loading && !isLoading ? "opacity-50" : ""}`}>
            {isLoading
              ? <div className="w-2.5 h-2.5 border border-current border-t-transparent rounded-full animate-spin"/>
              : <Icon size={10}/>}
            {cfg.label}
          </button>
        );
      })}
    </div>
  );
}

// ─── ScreenshotModal ──────────────────────────────────────────────────────────
function ScreenshotModal({ orderId, orderRef, onClose, onConfirmed }) {
  const [imgSrc,     setImgSrc]     = useState(null);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let objectUrl = null;
    fetchScreenshotBlob(orderId)
      .then((r) => { objectUrl = URL.createObjectURL(r.data); setImgSrc(objectUrl); })
      .catch(() => setError("Impossible de charger la capture."))
      .finally(() => setLoading(false));
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [orderId]);

  const download = () => {
    if (!imgSrc) return;
    const a = document.createElement("a");
    a.href = imgSrc; a.download = `capture_${orderRef}.jpg`; a.click();
  };

  const confirm = async () => {
    setConfirming(true);
    try {
      await confirmScreenshotPayment(orderId);
      toast.success("✅ Paiement confirmé, client notifié !");
      onConfirmed(); onClose();
    } catch { toast.error("Erreur lors de la confirmation"); }
    finally { setConfirming(false); }
  };

  return (
    <div onClick={onClose} className="fixed inset-0 bg-black/65 z-[1000] flex items-center justify-center p-4">
      <div onClick={(e) => e.stopPropagation()} className="bg-[var(--surface)] rounded-2xl max-w-[520px] w-full p-6 shadow-[0_8px_40px_rgba(0,0,0,.3)]">
        <div className="flex justify-between items-center mb-4">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-1)]">Capture de paiement</h3>
            <p className="text-[11px] text-[var(--text-3)]">Commande #{orderRef}</p>
          </div>
          <button onClick={onClose} className="bg-transparent border-0 cursor-pointer text-[var(--text-4)] hover:text-[var(--text-2)] transition-colors">
            <X size={18}/>
          </button>
        </div>
        <div className="bg-[var(--surface-2)] rounded-xl min-h-[200px] flex items-center justify-center mb-4 overflow-hidden">
          {loading && (
            <div className="flex flex-col items-center gap-2 text-[var(--text-4)]">
              <div className="w-6 h-6 border-[3px] border-[#25D366] border-t-transparent rounded-full animate-spin"/>
              <span className="text-xs">Chargement…</span>
            </div>
          )}
          {error && <span className="text-xs text-red-500">{error}</span>}
          {imgSrc && <img src={imgSrc} alt="Capture paiement" className="max-w-full max-h-[380px] object-contain rounded-lg"/>}
        </div>
        <div className="flex gap-2 justify-end">
          {imgSrc && (
            <button onClick={download} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border-0 text-[var(--text-2)] text-xs font-medium cursor-pointer hover:bg-[var(--border)] transition-colors">
              ⬇ Télécharger
            </button>
          )}
          <button onClick={onClose} className="px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-3)] text-xs cursor-pointer hover:bg-[var(--surface-2)] transition-colors">
            Fermer
          </button>
          <button onClick={confirm} disabled={confirming}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl border-0 text-white text-xs font-semibold cursor-pointer transition-colors
              ${confirming ? "bg-gray-400 cursor-not-allowed" : "bg-[#25D366] hover:bg-[#1fba57]"}`}>
            {confirming
              ? <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"/>
              : <Check size={12}/>}
            Confirmer le paiement
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── ScreenshotActions ────────────────────────────────────────────────────────
function ScreenshotActions({ order, onConfirmed }) {
  const [showModal,  setShowModal]  = useState(false);
  const [confirming, setConfirming] = useState(false);
  if (!order.paymentScreenshotUrl) return null;

  const isMetaImage = order.paymentScreenshotUrl.startsWith("meta_image:");
  const orderRef    = (order._id || "").slice(-5).toUpperCase();

  const confirmDirect = async (e) => {
    e.stopPropagation();
    setConfirming(true);
    try {
      await confirmScreenshotPayment(order._id);
      toast.success("✅ Paiement confirmé, client notifié !");
      onConfirmed();
    } catch { toast.error("Erreur lors de la confirmation"); }
    finally { setConfirming(false); }
  };

  return (
    <>
      <div className="flex gap-1 items-center flex-wrap">
        <span className="text-[10px] bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded font-semibold flex items-center gap-0.5">
          <Camera size={9}/> Capture
        </span>
        {isMetaImage ? (
          <span className="text-[10px] text-[var(--text-4)]">Meta</span>
        ) : (
          <button onClick={(e) => { e.stopPropagation(); setShowModal(true); }}
            className="flex items-center gap-0.5 px-2 py-0.5 rounded border-0 bg-sky-50 dark:bg-sky-900/20 text-sky-700 dark:text-sky-300 text-[11px] font-medium cursor-pointer">
            <Camera size={9}/> Voir
          </button>
        )}
        <button onClick={confirmDirect} disabled={confirming}
          className={`flex items-center gap-0.5 px-2 py-0.5 rounded border-0 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium cursor-pointer ${confirming ? "opacity-60" : ""}`}>
          {confirming
            ? <div className="w-2 h-2 border border-emerald-700 dark:border-emerald-300 border-t-transparent rounded-full animate-spin"/>
            : <Check size={9}/>}
          Confirmer
        </button>
      </div>
      {showModal && (
        <ScreenshotModal orderId={order._id} orderRef={orderRef} onClose={() => setShowModal(false)} onConfirmed={onConfirmed}/>
      )}
    </>
  );
}

// ─── InfoModal ────────────────────────────────────────────────────────────────
function InfoModal({ title, content, onClose }) {
  return (
    <div onClick={onClose} className="fixed inset-0 bg-black/50 z-[1000] flex items-center justify-center p-4">
      <div onClick={e => e.stopPropagation()} className="bg-[var(--surface)] rounded-2xl max-w-[440px] w-full p-6 shadow-[0_8px_40px_rgba(0,0,0,.25)]">
        <div className="flex justify-between items-center mb-4">
          <span className="text-sm font-semibold text-[var(--text-1)]">{title}</span>
          <button onClick={onClose} className="bg-transparent border-0 cursor-pointer text-[var(--text-4)] hover:text-[var(--text-2)] transition-colors">
            <X size={16}/>
          </button>
        </div>
        <p className="text-[13px] text-[var(--text-2)] leading-relaxed whitespace-pre-wrap">{content}</p>
      </div>
    </div>
  );
}

// ─── ConfirmDeleteModal ───────────────────────────────────────────────────────
function ConfirmDeleteModal({ onConfirm, onClose }) {
  return (
    <div onClick={onClose} className="fixed inset-0 bg-black/50 z-[1000] flex items-center justify-center p-4">
      <div onClick={e => e.stopPropagation()} className="bg-[var(--surface)] rounded-2xl max-w-[360px] w-full p-8 shadow-[0_8px_40px_rgba(0,0,0,.25)] text-center">
        <div className="w-14 h-14 bg-red-50 dark:bg-red-900/20 rounded-full flex items-center justify-center mx-auto mb-4">
          <XCircle size={28} className="text-red-500"/>
        </div>
        <h3 className="text-sm font-semibold text-[var(--text-1)] mb-2">Supprimer cette commande ?</h3>
        <p className="text-xs text-[var(--text-3)] mb-6">Cette action est irréversible.</p>
        <div className="flex gap-2 justify-center">
          <button onClick={onClose}
            className="px-5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm cursor-pointer text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors">
            Annuler
          </button>
          <button onClick={onConfirm}
            className="px-5 py-2.5 rounded-xl border-0 bg-red-500 hover:bg-red-600 text-white text-sm font-medium cursor-pointer transition-colors">
            Supprimer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── OrderDetailModal (Pro) ───────────────────────────────────────────────────
function OrderDetailModal({ order, onClose }) {
  const [imageMap,    setImageMap]    = useState({});
  const [loadingImgs, setLoadingImgs] = useState(true);

  useEffect(() => {
    getProducts()
      .then(r => {
        const map = {};
        for (const p of r.data || []) {
          if (p.imageUrl) map[p.name.toLowerCase()] = p.imageUrl;
        }
        setImageMap(map);
      })
      .catch(() => {})
      .finally(() => setLoadingImgs(false));
  }, []);

  const ref5  = (order._id || "").slice(-5).toUpperCase();
  const items = order.items || [];

  return (
    <div onClick={onClose} className="fixed inset-0 bg-black/50 z-[1000] flex items-center justify-center p-4">
      <div onClick={e => e.stopPropagation()} className="bg-[var(--surface)] rounded-2xl max-w-[480px] w-full p-6 shadow-[0_8px_40px_rgba(0,0,0,.25)] max-h-[90vh] flex flex-col">
        <div className="flex justify-between items-center mb-4 flex-shrink-0">
          <div>
            <span className="text-sm font-semibold text-[var(--text-1)]">Produits — #{ref5}</span>
            <p className="text-[11px] text-[var(--text-3)] mt-0.5">{items.length} article{items.length > 1 ? "s" : ""}</p>
          </div>
          <button onClick={onClose} className="bg-transparent border-0 cursor-pointer text-[var(--text-4)] hover:text-[var(--text-2)] transition-colors">
            <X size={16}/>
          </button>
        </div>

        <div className="overflow-y-auto space-y-3 flex-1">
          {items.map((item, i) => {
            const imgUrl = imageMap[item.product?.toLowerCase()];
            return (
              <div key={i} className="flex items-center gap-3 p-3 bg-[var(--surface-2)] rounded-xl border border-[var(--border)]">
                <div className="w-12 h-12 rounded-lg overflow-hidden flex-shrink-0 bg-[var(--border)] flex items-center justify-center">
                  {loadingImgs ? (
                    <div className="w-4 h-4 border-2 border-[#25D366] border-t-transparent rounded-full animate-spin"/>
                  ) : imgUrl ? (
                    <img src={imgUrl} alt={item.product} className="w-full h-full object-cover"/>
                  ) : (
                    <Package size={16} className="text-[var(--text-4)]"/>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-[var(--text-1)] truncate">{item.product}</p>
                  {item.detail && <p className="text-[11px] text-[var(--text-3)] truncate">↳ {item.detail}</p>}
                  <p className="text-[11px] text-[var(--text-4)]">× {item.quantity}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-sm font-semibold text-[#0a4d30]">
                    <Amt n={item.quantity * (item.unitPrice || 0)} />
                  </p>
                  <p className="text-[10px] text-[var(--text-4)]"><Amt n={item.unitPrice || 0} suffix="F/u" /></p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 pt-3 border-t border-[var(--border)] flex justify-between items-center flex-shrink-0">
          <span className="text-xs text-[var(--text-3)]">Total commande</span>
          <span className="text-base font-bold text-[var(--text-1)]"><Amt n={order.totalAmount || 0} /></span>
        </div>
      </div>
    </div>
  );
}

// ─── KanbanCard ───────────────────────────────────────────────────────────────
function KanbanCard({ order, onDragStart, onUpdated }) {
  return (
    <div
      draggable
      onDragStart={() => onDragStart(order)}
      className="card-hover bg-[var(--surface)] rounded-xl border border-[var(--border)] p-3 cursor-grab select-none shadow-sm mb-2 active:scale-[.98] active:cursor-grabbing"
    >
      <div className="flex justify-between items-start mb-2">
        <span className="text-[10px] font-semibold text-[var(--text-4)] font-mono">
          #{(order._id || "").slice(-5).toUpperCase()}
          {order.paymentScreenshotUrl && <span className="ml-1">📸</span>}
        </span>
        <PaymentBadge order={order} onToggled={onUpdated}/>
      </div>
      <p className="text-[12px] font-medium text-[var(--text-1)] mb-0 truncate">
        {order.items?.[0]?.product || "—"}
      </p>
      {order.items?.[0]?.detail && (
        <p className="text-[10px] text-[var(--text-3)] truncate mb-0">↳ {order.items[0].detail}</p>
      )}
      <p className="text-[11px] text-[var(--text-3)] mb-2 mt-0.5">
        {order.client?.name && <span className="font-medium text-[var(--text-2)]">{order.client.name} · </span>}
        {(order.clientPhone || "").replace("whatsapp:", "")}
      </p>
      <div className="flex justify-between items-center">
        <span className="text-[13px] font-bold text-[#0a4d30]">
          {order.totalAmount
            ? <Amt n={order.totalAmount} />
            : <span className="text-red-500 text-[11px] font-normal">Montant ?</span>}
        </span>
        <span className="text-[10px] text-[var(--text-4)]">
          {new Date(order.createdAt).toLocaleDateString("fr-FR", { day:"2-digit", month:"short" })}
        </span>
      </div>
      {order.notes && (
        <p className="mt-1.5 text-[10px] text-[var(--text-4)] border-t border-[var(--border-soft)] pt-1.5 truncate">
          {order.notes.slice(0, 55)}{order.notes.length > 55 ? "…" : ""}
        </p>
      )}
      {order.status === "delivered" && order.livreur?.name && (
        <p className="mt-1.5 text-[10px] text-emerald-600 border-t border-[var(--border-soft)] pt-1.5 flex items-center gap-1">
          🛵 <span className="font-medium">{order.livreur.name}</span>
          {order.livreur.phone && <span className="text-[var(--text-4)]">· {order.livreur.phone}</span>}
        </p>
      )}
      {order.status === "delivered" && order.rating && (
        <p className="mt-1.5 text-[10px] border-t border-[var(--border-soft)] pt-1.5 flex items-center gap-1 text-amber-500">
          {"⭐".repeat(order.rating)}
          <span className="text-[var(--text-4)]">{order.rating}/5</span>
        </p>
      )}
    </div>
  );
}

// ─── KanbanView ───────────────────────────────────────────────────────────────
function KanbanView({ orders, onUpdated }) {
  const [dragging, setDragging] = useState(null);
  const [dragOver, setDragOver] = useState(null);

  const handleDrop = async (colId) => {
    if (!dragging || dragging.status === colId) { setDragging(null); setDragOver(null); return; }
    const allowed = TRANSITIONS[dragging.status] || [];
    if (!allowed.includes(colId)) {
      toast.error(`Transition "${STATUS[dragging.status]?.label} → ${STATUS[colId]?.label}" non autorisée`);
      setDragging(null); setDragOver(null); return;
    }
    try {
      await updateOrderStatus(dragging._id, colId);
      toast.success(`Commande déplacée → ${STATUS[colId]?.label}`);
      onUpdated();
    } catch (err) {
      toast.error(err.response?.data?.error || "Erreur");
    }
    setDragging(null); setDragOver(null);
  };

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 items-start">
      {KANBAN_COLS.map((col) => {
        const colOrders = orders.filter((o) => col.statuses.includes(o.status));
        const isOver    = dragOver === col.id;
        return (
          <div
            key={col.id}
            onDragOver={(e) => { e.preventDefault(); setDragOver(col.id); }}
            onDragLeave={() => setDragOver(null)}
            onDrop={() => handleDrop(col.id)}
            className={`rounded-2xl p-3 min-h-[220px] border-2 border-dashed transition-all duration-150
              ${isOver ? col.overCls : "bg-[var(--surface-2)] border-[var(--border)]"}`}
          >
            <div className="flex justify-between items-center mb-3">
              <div className="flex items-center gap-1.5">
                <span className="text-sm">{col.emoji}</span>
                <span className={`text-[12px] font-bold ${col.titleCls}`}>{col.label}</span>
              </div>
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${col.badgeCls}`}>
                {colOrders.length}
              </span>
            </div>
            {colOrders.length === 0 ? (
              <p className="text-center py-6 text-[11px] text-[var(--text-4)]">Aucune commande</p>
            ) : (
              colOrders.map((o) => (
                <KanbanCard key={o._id} order={o} onDragStart={setDragging} onUpdated={onUpdated}/>
              ))
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Page principale ──────────────────────────────────────────────────────────
const PAGE_SIZE = 10;

export default function Orders() {
  const { user }                        = useAuth();
  const isPro                           = user?.plan === "pro";
  const [orders,       setOrders]       = useState([]);
  const [filter,       setFilter]       = useState("all");
  const [view,         setView]         = useState("list");
  const [loading,      setLoading]      = useState(true);
  const [page,         setPage]         = useState(1);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [infoModal,    setInfoModal]    = useState(null);
  const [detailModal,  setDetailModal]  = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const params = filter !== "all" ? { status: filter } : {};
      const r = await getOrders(params);
      setOrders(r.data.orders || []);
    } catch { toast.error("Erreur de chargement"); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); setPage(1); }, [filter]);
  useSocket({ onOrder: load, onOrderUpdated: load });

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try { await deleteOrder(deleteTarget); toast.success("Commande supprimée"); load(); }
    catch { toast.error("Erreur"); }
    finally { setDeleteTarget(null); }
  };

  const countByStatus = Object.fromEntries(
    Object.keys(STATUS).map(k => [k, orders.filter(o => o.status === k).length])
  );
  const countZero  = orders.filter((o) => !o.totalAmount || o.totalAmount < 200).length;
  const totalPages = Math.ceil(orders.length / PAGE_SIZE);
  const pageOrders = orders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const STAT_CARDS = [
    { key:"new",        label:"Nouveaux",  icon:Clock,       iconCls:"text-blue-500",    bg:"bg-blue-50 dark:bg-blue-900/20"    },
    { key:"paid",       label:"Payés",     icon:Banknote,    iconCls:"text-sky-500",     bg:"bg-sky-50 dark:bg-sky-900/20"      },
    { key:"processing", label:"En cours",  icon:Package,     iconCls:"text-amber-500",   bg:"bg-amber-50 dark:bg-amber-900/20"  },
    { key:"delivered",  label:"Livrés",    icon:CheckCircle, iconCls:"text-emerald-500", bg:"bg-emerald-50 dark:bg-emerald-900/20" },
    { key:"cancelled",  label:"Annulés",   icon:XCircle,     iconCls:"text-red-400",     bg:"bg-red-50 dark:bg-red-900/20"      },
  ];

  const FILTER_TABS = [
    { key:"all",        label:"Tout",     count: orders.length          },
    { key:"new",        label:"Nouveau",  count: countByStatus.new || 0 },
    { key:"paid",       label:"Payé",     count: countByStatus.paid || 0 },
    { key:"processing", label:"En cours", count: countByStatus.processing || 0 },
    { key:"delivered",  label:"Livré",    count: countByStatus.delivered || 0 },
    { key:"cancelled",  label:"Annulé",   count: countByStatus.cancelled || 0 },
  ];

  return (
    <div className="p-3 sm:p-6 lg:p-8 max-w-[1400px] mx-auto">

      {/* ── Header ── */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-1)] mb-0.5">Commandes</h1>
          <p className="text-sm text-[var(--text-3)]">{orders.length} commande{orders.length > 1 ? "s" : ""}</p>
        </div>
        <div className="flex items-center gap-1 bg-[var(--surface-2)] rounded-xl p-1 border border-[var(--border)]">
          {[
            { id:"list",   label:"Liste",  Icon:LayoutList },
            { id:"kanban", label:"Kanban", Icon:Columns    },
          ].map(({ id, label, Icon }) => (
            <button key={id} onClick={() => setView(id)}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium border-0 transition-all cursor-pointer
                ${view === id ? "bg-[#0a4d30] text-white shadow-sm" : "bg-transparent text-[var(--text-2)] hover:text-[var(--text-1)]"}`}>
              <Icon size={13}/> <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Stat cards ── */}
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 sm:gap-3 mb-5">
        {STAT_CARDS.map(({ key, label, icon: Icon, iconCls, bg }) => (
          <button key={key} onClick={() => setFilter(key)}
            className={`card-hover flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 p-2.5 sm:p-3.5 rounded-2xl border cursor-pointer text-left
              ${filter === key
                ? "bg-[var(--surface)] border-[#0a4d30] shadow-md ring-1 ring-[#0a4d30]/20"
                : "bg-[var(--surface)] border-[var(--border)] hover:border-[var(--text-4)]"}`}>
            <div className={`w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl ${bg} flex items-center justify-center flex-shrink-0`}>
              <Icon size={13} className={iconCls}/>
            </div>
            <div>
              <p className="text-lg sm:text-xl font-bold text-[var(--text-1)] leading-none">{countByStatus[key] || 0}</p>
              <p className="text-[10px] sm:text-[11px] text-[var(--text-3)] mt-0.5 leading-tight">{label}</p>
            </div>
          </button>
        ))}
      </div>

      {/* ── Filtres tabs (list only) ── */}
      {view === "list" && (
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          {FILTER_TABS.map(({ key, label, count }) => (
            <button key={key} onClick={() => setFilter(key)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-all
                ${filter === key
                  ? "bg-[#0a4d30] text-white border-[#0a4d30]"
                  : "bg-[var(--surface)] text-[var(--text-2)] border-[var(--border)] hover:border-[var(--text-4)]"}`}>
              {label}
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${filter === key ? "bg-white/20" : "bg-[var(--surface-2)]"}`}>
                {count}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* ── Kanban hint ── */}
      {view === "kanban" && (
        <div className="flex items-center gap-2 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-2.5 mb-4 text-xs text-emerald-700 dark:text-emerald-300">
          <Truck size={13}/>
          <span className="hidden sm:inline">Glissez une commande d'une colonne à l'autre pour changer son statut.</span>
          <span className="sm:hidden">Appuyez sur les boutons d'action pour changer le statut.</span>
        </div>
      )}

      {/* ── Montants manquants ── */}
      {countZero > 0 && (
        <div className="flex items-center gap-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 mb-4 text-xs text-amber-700 dark:text-amber-300">
          <AlertCircle size={14} className="flex-shrink-0"/>
          <span><strong>{countZero} commande(s)</strong> sans montant — cliquez <strong>"Définir"</strong> avant d'envoyer un lien PayDunya (min. 200 FCFA).</span>
        </div>
      )}

      {/* ── Flux statuts ── */}
      {view === "list" && (
        <div className="hidden sm:flex items-center gap-2 bg-[var(--surface-2)] border border-[var(--border)] rounded-xl px-4 py-2.5 mb-4 flex-wrap">
          <span className="text-[11px] text-[var(--text-3)] mr-1">Flux :</span>
          {["new","paid","processing","delivered"].map((s, i) => (
            <span key={s} className="flex items-center gap-1.5">
              <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium ${STATUS[s].cls}`}>{STATUS[s].label}</span>
              {i < 3 && <span className="text-[var(--text-4)] text-xs">→</span>}
            </span>
          ))}
          <span className="text-[11px] text-[var(--text-4)] ml-2">· Notification WhatsApp à chaque étape</span>
        </div>
      )}

      {/* ── Contenu principal ── */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <div className="w-8 h-8 border-2 border-[#25D366] border-t-transparent rounded-full animate-spin"/>
          <span className="text-xs text-[var(--text-4)]">Chargement…</span>
        </div>

      ) : view === "kanban" ? (
        <KanbanView orders={orders} onUpdated={load}/>

      ) : (
        /* ── Vue liste ── */
        <div className="bg-[var(--surface)] rounded-2xl border border-[var(--border)] overflow-hidden shadow-sm">

          {/* ── Cartes mobile (< sm) ── */}
          <div className="sm:hidden divide-y divide-[var(--border-soft)]">
            {pageOrders.length === 0 ? (
              <div className="py-16 flex flex-col items-center gap-3">
                <ShoppingBag size={32} className="text-[var(--border)]"/>
                <p className="text-sm text-[var(--text-4)]">Aucune commande</p>
              </div>
            ) : pageOrders.map((o) => {
              const s = STATUS[o.status] || STATUS.new;
              const PM_LABEL = { wave:"Wave", orange_money:"Orange Money", cash:"Espèces" };
              const infoParts = [
                o.deliveryAddress && `📍 ${o.deliveryAddress}`,
                PM_LABEL[o.paymentMethod] && `💵 ${PM_LABEL[o.paymentMethod]}`,
                o.notes && !o.notes.includes("Annulé par le client") && o.notes,
              ].filter(Boolean);
              return (
                <div key={o._id} className="p-4 space-y-3">

                  {/* ── Ligne 1 : ref + statut + date + suppr ── */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-mono font-bold text-[var(--text-4)]">
                        #{(o._id||"").slice(-5).toUpperCase()}
                      </span>
                      <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold ${s.cls}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`}/>{s.label}
                      </span>
                      {o.notes?.includes("Annulé par le client") && (
                        <span className="text-[9px] bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded font-medium">← Client</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-[10px] text-[var(--text-4)]">
                        {new Date(o.createdAt).toLocaleDateString("fr-FR", { day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit" })}
                      </span>
                      <button onClick={() => setDeleteTarget(o._id)}
                        className="text-red-400 hover:text-red-600 bg-red-50 dark:bg-red-900/20 rounded-lg p-1.5 border-0 cursor-pointer transition-colors">
                        <Trash2 size={12}/>
                      </button>
                    </div>
                  </div>

                  {/* ── Ligne 2 : client + montant ── */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      {o.client?.name && (
                        <p className="text-sm font-semibold text-[var(--text-1)] truncate">{o.client.name}</p>
                      )}
                      <p className="text-xs text-[var(--text-3)]">{(o.clientPhone||"").replace("whatsapp:", "")}</p>
                    </div>
                    <div className="flex-shrink-0">
                      <AmountCell order={o} onSaved={load}/>
                    </div>
                  </div>

                  {/* ── Ligne 3 : produit(s) ── */}
                  <div className="bg-[var(--surface-2)] rounded-xl px-3 py-2.5">
                    {isPro ? (
                      <button onClick={() => setDetailModal(o)}
                        className="bg-transparent border-0 cursor-pointer text-[#0a4d30] font-semibold text-sm text-left p-0 w-full hover:underline">
                        {o.items?.[0]?.product || "—"}
                        {o.items?.[0]?.quantity > 1 && <span className="font-normal text-[var(--text-3)]"> × {o.items[0].quantity}</span>}
                        {(o.items?.length||0) > 1 && <span className="text-[var(--text-4)] ml-1.5 text-xs font-normal">+{o.items.length - 1} article(s)</span>}
                      </button>
                    ) : (
                      <p className="text-sm font-semibold text-[var(--text-1)]">
                        {o.items?.[0]?.product || "—"}
                        {o.items?.[0]?.quantity > 1 && <span className="font-normal text-[var(--text-3)]"> × {o.items[0].quantity}</span>}
                        {(o.items?.length||0) > 1 && <span className="text-[var(--text-4)] ml-1.5 text-xs font-normal">+{o.items.length - 1}</span>}
                      </p>
                    )}
                    {o.items?.[0]?.detail && (
                      <p className="text-xs text-[var(--text-3)] mt-0.5">↳ {o.items[0].detail}</p>
                    )}
                  </div>

                  {/* ── Infos client (adresse, mode paiement, notes) ── */}
                  {infoParts.length > 0 && (
                    <div className="text-[11px] text-[var(--text-3)] space-y-0.5">
                      {infoParts.map((info, i) => (
                        <p key={i} className="truncate">{info}</p>
                      ))}
                    </div>
                  )}

                  {/* ── Paiement + capture ── */}
                  <div className="flex flex-wrap items-center gap-2">
                    <PaymentBadge order={o} onToggled={load}/>
                    {o.paymentScreenshotUrl && <ScreenshotActions order={o} onConfirmed={load}/>}
                  </div>

                  {/* ── Actions statut ── */}
                  <div className="pt-1">
                    <StatusActions order={o} onUpdated={load}/>
                  </div>

                  {/* ── Note si livré avec évaluation ── */}
                  {o.status === "delivered" && o.rating && (
                    <p className="text-[11px] text-amber-500">{"⭐".repeat(o.rating)} {o.rating}/5</p>
                  )}
                </div>
              );
            })}
          </div>

          {/* ── Tableau desktop (≥ sm) ── */}
          <div className="hidden sm:block overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-[var(--surface-2)]">
                {["#", "Client", "Produit", "Montant", "Paiement", "Capture", "Infos client", "Statut", "Actions", "Date", ""].map((h) => (
                  <th key={h} className="px-3.5 py-3 text-[11px] text-[var(--text-3)] font-semibold text-left whitespace-nowrap tracking-wide uppercase">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageOrders.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-20 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <ShoppingBag size={36} className="text-[var(--border)]"/>
                      <p className="text-sm text-[var(--text-4)]">Aucune commande</p>
                    </div>
                  </td>
                </tr>
              ) : pageOrders.map((o) => {
                const s          = STATUS[o.status] || STATUS.new;
                const PM_LABEL = { wave:"Wave", orange_money:"Orange Money", cash:"Espèces" };
                const infoParts = [
                  o.deliveryAddress && `📍 ${o.deliveryAddress}`,
                  PM_LABEL[o.paymentMethod] && `💵 ${PM_LABEL[o.paymentMethod]}`,
                  o.notes && o.notes,
                ].filter(Boolean);
                const infoFull  = infoParts.join("\n") || "—";
                const notesLong = o.notes && o.notes.length > 40;
                const itemsList  = (o.items || []).map(i => `${i.product}${i.quantity > 1 ? ` × ${i.quantity}` : ""}${i.detail ? `\n  ↳ ${i.detail}` : ""}`).join("\n");
                const multiItems = (o.items || []).length > 1;
                return (
                  <tr key={o._id} className="border-t border-[var(--border-soft)] hover:bg-[var(--surface-2)]/60 transition-colors">

                    <td className="px-3.5 py-3 text-[11px] text-[var(--text-4)] font-semibold font-mono">
                      #{(o._id || "").slice(-5).toUpperCase()}
                      {o.notes?.includes("Annulé par le client") && (
                        <span className="ml-1.5 text-[9px] bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded font-medium">← Client</span>
                      )}
                    </td>

                    <td className="px-3.5 py-3 text-xs text-[var(--text-1)] font-medium">
                      {o.client?.name && <span className="block text-[var(--text-2)] font-semibold">{o.client.name}</span>}
                      <span className="text-[var(--text-3)]">{(o.clientPhone || "").replace("whatsapp:", "")}</span>
                    </td>

                    <td className="px-3.5 py-3 max-w-[140px]">
                      {isPro ? (
                        <button
                          onClick={() => setDetailModal(o)}
                          className="bg-transparent border-0 cursor-pointer text-[#0a4d30] font-semibold text-sm text-left p-0 hover:underline leading-snug">
                          {o.items?.[0]?.product || "—"}
                          {o.items?.[0]?.quantity > 1 && <span className="font-normal text-[var(--text-3)] text-xs"> × {o.items[0].quantity}</span>}
                          {multiItems && <span className="text-[var(--text-4)] ml-1 text-xs font-normal">+{o.items.length - 1}</span>}
                          {o.items?.[0]?.detail && <span className="block text-[11px] text-[var(--text-3)] truncate max-w-[160px]">↳ {o.items[0].detail}</span>}
                        </button>
                      ) : multiItems ? (
                        <button
                          onClick={() => setInfoModal({ title:`Produits — #${(o._id||"").slice(-5).toUpperCase()}`, content: itemsList })}
                          className="bg-transparent border-0 cursor-pointer text-[#0a4d30] font-semibold text-sm text-left p-0 hover:underline leading-snug">
                          {o.items[0].product}{o.items[0].quantity > 1 && <span className="font-normal text-[var(--text-3)] text-xs"> × {o.items[0].quantity}</span>}
                          <span className="text-[var(--text-4)] ml-1 text-xs font-normal">+{o.items.length - 1}</span>
                        </button>
                      ) : (
                        <span className="text-sm font-semibold text-[var(--text-1)] leading-snug">
                          {o.items?.[0]?.product || "—"}
                          {o.items?.[0]?.detail && <span className="block text-[11px] font-normal text-[var(--text-3)] truncate max-w-[160px]">↳ {o.items[0].detail}</span>}
                        </span>
                      )}
                    </td>

                    <td className="px-3.5 py-2"><AmountCell order={o} onSaved={load}/></td>
                    <td className="px-3.5 py-2"><PaymentBadge order={o} onToggled={load}/></td>
                    <td className="px-3.5 py-2"><ScreenshotActions order={o} onConfirmed={load}/></td>

                    <td className="px-3.5 py-3 max-w-[160px]">
                      {infoParts.length === 0 ? (
                        <span className="text-[11px] text-[var(--text-4)]">—</span>
                      ) : (
                        <div className="space-y-0.5">
                          {infoParts.map((part, i) => {
                            const isNote = i === infoParts.length - 1 && o.notes && part === o.notes;
                            return isNote && notesLong ? (
                              <button key={i}
                                onClick={() => setInfoModal({ title:`Note — #${(o._id||"").slice(-5).toUpperCase()}`, content: o.notes })}
                                className="block bg-transparent border-0 cursor-pointer text-[11px] text-[var(--text-3)] text-left p-0 hover:text-[var(--text-1)] truncate max-w-full transition-colors">
                                {o.notes.slice(0, 40)}…
                              </button>
                            ) : (
                              <p key={i} className="text-[11px] text-[var(--text-3)] truncate">{part}</p>
                            );
                          })}
                        </div>
                      )}
                    </td>

                    <td className="px-3.5 py-3">
                      <span className={`inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full font-medium whitespace-nowrap ${s.cls}`}>
                        <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${s.dot}`}/>
                        {s.label}
                      </span>
                      {o.status === "delivered" && o.deliveredAt && (
                        <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                          {new Date(o.deliveredAt).toLocaleDateString("fr-FR", { day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit" })}
                        </p>
                      )}
                      {o.status === "delivered" && o.rating && (
                        <p className="text-[10px] text-amber-500 mt-0.5">
                          {"⭐".repeat(o.rating)} <span className="text-[var(--text-4)]">{o.rating}/5</span>
                        </p>
                      )}
                    </td>

                    <td className="px-3.5 py-2"><StatusActions order={o} onUpdated={load}/></td>

                    <td className="px-3.5 py-3 text-[11px] text-[var(--text-4)] whitespace-nowrap">
                      {new Date(o.createdAt).toLocaleDateString("fr-FR", { day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit" })}
                    </td>

                    <td className="px-3.5 py-3">
                      <button onClick={() => setDeleteTarget(o._id)}
                        className="text-[11px] text-red-400 hover:text-red-600 bg-transparent border-0 cursor-pointer transition-colors">
                        Suppr.
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          </div>{/* fin tableau desktop */}

          {/* ── Pagination ── */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--border-soft)]">
              <span className="text-xs text-[var(--text-4)]">
                {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, orders.length)} / {orders.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs transition-colors
                    ${page === 1 ? "border-[var(--border)] text-[var(--text-4)] cursor-not-allowed" : "border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)] cursor-pointer"}`}>
                  <ChevronLeft size={13}/> <span className="hidden sm:inline">Préc.</span>
                </button>
                {/* Numéros — masqués sur mobile */}
                <div className="hidden sm:flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(n => (
                    <button key={n} onClick={() => setPage(n)}
                      className={`w-8 h-8 rounded-lg border-0 text-xs cursor-pointer font-medium transition-colors
                        ${n === page ? "bg-[#0a4d30] text-white" : "bg-[var(--surface-2)] text-[var(--text-2)] hover:bg-[var(--border)]"}`}>
                      {n}
                    </button>
                  ))}
                </div>
                {/* Page actuelle sur mobile */}
                <span className="sm:hidden text-xs font-medium text-[var(--text-2)] px-2">
                  {page} / {totalPages}
                </span>
                <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs transition-colors
                    ${page === totalPages ? "border-[var(--border)] text-[var(--text-4)] cursor-not-allowed" : "border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)] cursor-pointer"}`}>
                  <span className="hidden sm:inline">Suiv.</span> <ChevronRight size={13}/>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Modals ── */}
      {deleteTarget && <ConfirmDeleteModal onConfirm={handleDelete} onClose={() => setDeleteTarget(null)}/>}
      {infoModal    && <InfoModal title={infoModal.title} content={infoModal.content} onClose={() => setInfoModal(null)}/>}
      {detailModal  && <OrderDetailModal order={detailModal} onClose={() => setDetailModal(null)}/>}
    </div>
  );
}
