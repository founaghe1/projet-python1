import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { CreditCard, ExternalLink, CheckCircle2, RefreshCw, Trash2, ChevronLeft, ChevronRight, AlertTriangle, X } from "lucide-react";
import { getPayments, getOrders, sendWaveLink, sendOrangeLink, verifyPayment, deletePayment } from "../hooks/useApi";
import { useSocket } from "../hooks/useSocket";
import Amt from "../components/Amt";

const PAGE_SIZE = 5;

// ─── Modal de confirmation suppression ────────────────────────────────────────
function DeleteModal({ payment, onConfirm, onClose }) {
  const mt = METHOD_CFG[payment.method] || METHOD_CFG.unknown;
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[1000] p-4" onClick={onClose}>
      <div
        className="bg-[var(--surface)] rounded-2xl p-6 w-full max-w-sm shadow-[0_20px_60px_rgba(0,0,0,0.3)]"
        style={{ animation: "fadeUp 0.2s ease both" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-4">
          <div className="w-10 h-10 bg-red-50 rounded-xl flex items-center justify-center shrink-0">
            <AlertTriangle size={18} className="text-red-500"/>
          </div>
          <button onClick={onClose} className="text-[var(--text-4)] hover:text-[var(--text-2)] transition-colors p-1">
            <X size={18}/>
          </button>
        </div>

        <h3 className="text-sm font-semibold text-[var(--text-1)] mb-1">Supprimer ce paiement ?</h3>
        <p className="text-xs text-[var(--text-3)] mb-4 leading-relaxed">
          Cette action est irréversible. Le paiement sera définitivement supprimé de l'historique.
        </p>

        {/* Récap paiement */}
        <div className="bg-[var(--surface-2)] rounded-xl p-3 mb-5 flex items-center gap-3">
          {mt.Logo ? <mt.Logo size={20}/> : <span className="text-base">💵</span>}
          <div>
            <div className="text-xs font-semibold text-[var(--text-1)]">
              <Amt n={payment.amount || 0} /> · {mt.label}
            </div>
            <div className="text-[11px] text-[var(--text-4)]">
              {payment.payerPhone || payment.order?.clientPhone || "Client inconnu"}
            </div>
          </div>
          <span className={`ml-auto text-[10px] px-2 py-0.5 rounded-full font-medium ${(STATUS_CFG[payment.status] || STATUS_CFG.pending).tw}`}>
            {(STATUS_CFG[payment.status] || STATUS_CFG.pending).label}
          </span>
        </div>

        <div className="flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-500 text-white text-sm font-semibold hover:bg-red-600 transition-colors active:scale-[.97]"
          >
            <Trash2 size={13}/> Supprimer
          </button>
        </div>
      </div>
    </div>
  );
}

const STATUS_CFG = {
  pending:   { label: "En attente", tw: "bg-amber-50 text-amber-700",   icon: "⏳" },
  completed: { label: "Payé",       tw: "bg-emerald-50 text-emerald-700", icon: "✅" },
  failed:    { label: "Échoué",     tw: "bg-red-50 text-red-600",        icon: "❌" },
  refunded:  { label: "Remboursé",  tw: "bg-violet-50 text-violet-700",  icon: "↩️" },
};

// ─── Icône Wave Sénégal — pingouin sur fond cyan ──────────────────────────────
function WaveLogo({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" fill="none">
      {/* Fond cyan Wave */}
      <rect width="44" height="44" rx="22" fill="#17C9EA"/>
      {/* Corps noir */}
      <ellipse cx="22" cy="30" rx="11" ry="13" fill="#111"/>
      {/* Ventre blanc */}
      <ellipse cx="22" cy="31" rx="7" ry="9" fill="white"/>
      {/* Tête */}
      <circle cx="22" cy="14" r="9" fill="#111"/>
      {/* Yeux */}
      <circle cx="18.5" cy="13" r="2.4" fill="white"/>
      <circle cx="25.5" cy="13" r="2.4" fill="white"/>
      <circle cx="19"   cy="13" r="1.1" fill="#111"/>
      <circle cx="26"   cy="13" r="1.1" fill="#111"/>
      {/* Bec orange */}
      <ellipse cx="22" cy="18" rx="3.5" ry="2.2" fill="#FF8C00"/>
      {/* Pattes orange */}
      <ellipse cx="17.5" cy="42" rx="4.5" ry="2.2" fill="#FF8C00"/>
      <ellipse cx="26.5" cy="42" rx="4.5" ry="2.2" fill="#FF8C00"/>
    </svg>
  );
}

// ─── Icône Orange Money — deux flèches parallèles décalées (transfert) ───────
function OrangeMoneyLogo({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" fill="none">
      <circle cx="22" cy="22" r="22" fill="white"/>
      <circle cx="22" cy="22" r="21" stroke="#ddd" strokeWidth="1.5"/>
      {/* Flèche noire ↖ — tige + pointe en angle haut-gauche */}
      <line x1="37" y1="31" x2="17" y2="11" stroke="#111" strokeWidth="5.5" strokeLinecap="round"/>
      <polygon points="11,5 11,17 23,5" fill="#111"/>
      {/* Flèche orange ↘ — tige + pointe en angle bas-droit */}
      <line x1="7" y1="13" x2="27" y2="33" stroke="#FF6200" strokeWidth="5.5" strokeLinecap="round"/>
      <polygon points="33,39 33,27 21,39" fill="#FF6200"/>
    </svg>
  );
}

const METHOD_CFG = {
  wave:         { label: "Wave",         Logo: WaveLogo,         textColor: "text-[#17C9EA]" },
  orange_money: { label: "Orange Money", Logo: OrangeMoneyLogo,  textColor: "text-[#FF6200]" },
  cash:         { label: "Espèces",      Logo: null,             textColor: "text-[#3B6D11]" },
  unknown:      { label: "—",            Logo: null,             textColor: "text-gray-400"  },
};

export default function Payments() {
  const [payments,      setPayments]      = useState([]);
  const [orders,        setOrders]        = useState([]);
  const [selectedOrder, setSelectedOrder] = useState("");
  const [sending,       setSending]       = useState(null);
  const [loading,       setLoading]       = useState(true);
  const [lastSent,      setLastSent]      = useState(null);
  const [verifying,     setVerifying]     = useState(null);
  const [deleteTarget,  setDeleteTarget]  = useState(null); // paiement à supprimer
  const [deleting,      setDeleting]      = useState(null); // id en cours de suppression
  const [page,          setPage]          = useState(1);

  const load = async () => {
    try {
      const [pr, allOrders] = await Promise.all([getPayments(), getOrders({ limit: 100 })]);
      setPayments(pr.data);
      setOrders((allOrders.data.orders || []).filter((o) => ["new", "paid", "processing"].includes(o.status)));
    } catch {
      toast.error("Erreur de chargement");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);
  useSocket({ onPayment: () => { load(); } });

  const handleSend = async (method) => {
    if (!selectedOrder) return toast.error("Sélectionnez une commande");
    setSending(method);
    setLastSent(null);
    try {
      const fn = method === "wave" ? sendWaveLink : sendOrangeLink;
      const r  = await fn(selectedOrder);
      setLastSent({ method, ...r.data });
      toast.success(`Lien ${method === "wave" ? "Wave" : "Orange Money"} envoyé ! 🎉`);
      setSelectedOrder("");
      load();
    } catch (err) {
      const msg = err.response?.data?.error || "Erreur PayDunya";
      toast.error(msg);
      if (msg.includes("manquantes")) toast("👉 Configurez PAYDUNYA_* dans backend/.env", { icon: "⚙️", duration: 6000 });
    } finally { setSending(null); }
  };

  const handleVerify = async (payment) => {
    setVerifying(payment._id);
    try {
      const r = await verifyPayment(payment._id);
      if (r.data.confirmed) { toast.success("✅ Paiement confirmé !"); load(); }
      else if (r.data.already) { toast("Déjà marqué comme payé.", { icon: "ℹ️" }); load(); }
      else toast(`Non confirmé par PayDunya (${r.data.pdStatus})`, { icon: "⏳", duration: 5000 });
    } catch (err) { toast.error(err.response?.data?.error || "Erreur de vérification"); }
    finally { setVerifying(null); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget._id;
    setDeleteTarget(null);
    setDeleting(id);
    try {
      await deletePayment(id);
      toast.success("Paiement supprimé");
      setPayments((prev) => prev.filter((p) => p._id !== id));
    } catch { toast.error("Erreur de suppression"); }
    finally { setDeleting(null); }
  };

  const totalPaid   = payments.filter((p) => p.status === "completed").reduce((s, p) => s + (p.amount || 0), 0);
  const totalPages  = Math.max(1, Math.ceil(payments.length / PAGE_SIZE));
  const safePage    = Math.min(page, totalPages);
  const paginated   = payments.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const stats = [
    { label: "Total encaissé",  value: <Amt n={totalPaid} />, color: "text-[#0a4d30]",  bg: "bg-emerald-50",  Logo: null },
    { label: "Paiements Wave",  value: payments.filter((p) => p.method === "wave" && p.status === "completed").length, color: "text-[#17C9EA]", bg: "bg-cyan-50",    Logo: WaveLogo },
    { label: "Orange Money",    value: payments.filter((p) => p.method === "orange_money" && p.status === "completed").length, color: "text-[#FF6200]", bg: "bg-orange-50", Logo: OrangeMoneyLogo },
    { label: "En attente",      value: payments.filter((p) => p.status === "pending").length, color: "text-amber-700", bg: "bg-amber-50",   Logo: null },
  ];

  return (
    <div className="p-3 sm:p-6 max-w-5xl mx-auto">
      {deleteTarget && (
        <DeleteModal
          payment={deleteTarget}
          onConfirm={handleDelete}
          onClose={() => setDeleteTarget(null)}
        />
      )}
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-[var(--text-1)] m-0">Paiements</h1>
        <p className="text-xs text-[var(--text-3)] mt-1">
          Propulsé par <strong>PayDunya</strong> · Wave · Orange Money
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {stats.map(({ label, value, color, bg, Logo }) => (
          <div key={label} className={`card-hover rounded-xl p-4 border border-[var(--border)] bg-[var(--surface)]`}>
            <div className={`w-8 h-8 ${bg} rounded-lg flex items-center justify-center mb-2`}>
              {Logo ? <Logo size={20}/> : <CreditCard size={14} className={color}/>}
            </div>
            <div className="text-[11px] text-[var(--text-3)] mb-1">{label}</div>
            <div className={`text-xl font-bold ${color}`}>{value}</div>
          </div>
        ))}
      </div>

      {/* Envoi paiement */}
      <div className="bg-[var(--surface)] rounded-xl border border-[var(--border)] p-4 sm:p-5 mb-4">
        <div className="flex items-center gap-2 mb-4 text-sm font-medium text-[var(--text-1)]">
          <CreditCard size={15} className="text-[#25D366]"/>
          Envoyer un lien de paiement au client
        </div>

        {/* Sélecteur commande */}
        <div className="w-full overflow-hidden mb-3">
          <select
            value={selectedOrder}
            onChange={(e) => { setSelectedOrder(e.target.value); setLastSent(null); }}
            className="w-full max-w-full px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-1)] text-sm outline-none"
          >
            <option value="">{orders.length === 0 ? "Aucune commande active" : `— Choisir parmi ${orders.length} commande(s) —`}</option>
            {orders.map((o) => {
              const amt  = o.totalAmount || 0;
              const ref  = (o._id || "").slice(-5).toUpperCase();
              const warn = amt < 200 ? " ⚠️" : "";
              const phone = (o.clientPhone || "").replace(/^whatsapp:\+?/i, "").slice(-8);
              const statusLabels = { new: "Nouveau", paid: "Payé", processing: "En cours" };
              const status = statusLabels[o.status] || o.status || "";
              return (
                <option key={o._id} value={o._id}>
                  #{ref} · {amt.toLocaleString("fr-FR")} F · {phone} · {status}{warn}
                </option>
              );
            })}
          </select>
        </div>

        {/* Boutons envoi */}
        <div className="grid grid-cols-2 gap-2 mb-3">
          <button
            onClick={() => handleSend("wave")}
            disabled={!!sending || !selectedOrder}
            className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all ${
              !sending && selectedOrder ? "bg-[#17C9EA] text-white hover:brightness-105 active:scale-[.97]" : "bg-[var(--border)] text-[var(--text-3)] cursor-not-allowed"
            }`}
          >
            {sending === "wave"
              ? <><div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"/> Envoi…</>
              : <><WaveLogo size={18}/> Wave</>}
          </button>

          <button
            onClick={() => handleSend("orange")}
            disabled={!!sending || !selectedOrder}
            className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all ${
              !sending && selectedOrder ? "bg-[#FF6200] text-white hover:brightness-105 active:scale-[.97]" : "bg-[var(--border)] text-[var(--text-3)] cursor-not-allowed"
            }`}
          >
            {sending === "orange"
              ? <><div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"/> Envoi…</>
              : <><OrangeMoneyLogo size={18}/> Orange Money</>}
          </button>
        </div>

        {/* Résultat */}
        {lastSent && (
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 overflow-hidden">
            <CheckCircle2 size={15} className="text-[#25D366] shrink-0 mt-0.5"/>
            <div className="flex-1 min-w-0 text-xs text-[#0a4d30]">
              <div className="font-medium mb-1 flex flex-wrap items-center gap-1">
                Lien {lastSent.method === "wave" ? "Wave" : "Orange Money"} envoyé via WhatsApp !
                {lastSent.mode === "test" && <span className="bg-amber-100 text-amber-700 text-[10px] px-2 py-0.5 rounded-full font-medium">MODE TEST</span>}
              </div>
              <div className="break-all text-[var(--text-2)] text-[11px] leading-relaxed">{lastSent.paymentLink}</div>
              <a href={lastSent.paymentLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 mt-1.5 text-[#0a4d30] font-medium hover:underline">
                <ExternalLink size={10}/> Tester
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Historique */}
      <div className="bg-[var(--surface)] rounded-xl border border-[var(--border)] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-soft)]">
          <span className="text-sm font-medium text-[var(--text-1)]">Historique des paiements ({payments.length})</span>
          {loading && <span className="text-[11px] text-[var(--text-4)]">Chargement…</span>}
        </div>

        {/* ── Cartes mobile (< sm) ── */}
        <div className="sm:hidden">
          {payments.length === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--text-4)]">
              Aucun paiement — envoyez un lien à un client pour commencer
            </p>
          ) : paginated.map((p) => {
            const st  = STATUS_CFG[p.status]  || STATUS_CFG.pending;
            const mt  = METHOD_CFG[p.method]  || METHOD_CFG.unknown;
            const isPending  = p.status === "pending";
            const isChecking = verifying === p._id;
            const isDeleting = deleting === p._id;
            return (
              <div key={p._id} className="flex items-start gap-3 px-4 py-3.5 border-t border-[var(--border-soft)] hover:bg-[var(--surface-2)] transition-colors">
                <div className="w-8 h-8 rounded-lg bg-[var(--surface-2)] flex items-center justify-center flex-shrink-0">
                  {mt.Logo ? <mt.Logo size={20}/> : <span className="text-base">💵</span>}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <span className="text-xs font-semibold text-[var(--text-1)] truncate">
                      <Amt n={p.amount || 0} />
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${st.tw}`}>
                      {st.icon} {st.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-3)] truncate">{p.payerPhone || p.order?.clientPhone || "—"}</p>
                  <div className="flex items-center justify-between mt-1.5 gap-2">
                    <span className="text-[10px] text-[var(--text-4)]">
                      {new Date(p.createdAt).toLocaleDateString("fr-FR", { day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit" })}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {isPending && (
                        <button onClick={() => handleVerify(p)} disabled={isChecking}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-blue-700 text-[10px] font-medium disabled:opacity-60">
                          <RefreshCw size={10} className={isChecking ? "animate-spin" : ""}/>
                          {isChecking ? "Vérif…" : "Vérifier"}
                        </button>
                      )}
                      <button onClick={() => setDeleteTarget(p)} disabled={isDeleting}
                        className="p-1.5 rounded-lg bg-red-50 text-red-500 disabled:opacity-60">
                        {isDeleting
                          ? <div className="w-3 h-3 border-2 border-red-400 border-t-transparent rounded-full animate-spin"/>
                          : <Trash2 size={12}/>}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Tableau desktop (≥ sm) ── */}
        <div className="hidden sm:block overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-[var(--surface-2)]">
              {["Client", "Montant", "Méthode", "Statut", "Référence", "Date", ""].map((h) => (
                <th key={h} className="px-3 py-2.5 text-left text-[11px] font-medium text-[var(--text-3)]">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {payments.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-sm text-[var(--text-4)]">
                  Aucun paiement — envoyez un lien à un client pour commencer
                </td>
              </tr>
            ) : paginated.map((p) => {
              const st  = STATUS_CFG[p.status]  || STATUS_CFG.pending;
              const mt  = METHOD_CFG[p.method]  || METHOD_CFG.unknown;
              const isPending  = p.status === "pending";
              const isChecking = verifying === p._id;
              const isDeleting = deleting === p._id;
              return (
                <tr key={p._id} className="border-t border-[var(--border-soft)] hover:bg-[var(--surface-2)] transition-colors">
                  <td className="px-3 py-2.5 text-xs text-[var(--text-1)]">{p.payerPhone || p.order?.clientPhone || "—"}</td>
                  <td className="px-3 py-2.5 text-xs font-semibold text-[var(--text-1)]"><Amt n={p.amount || 0} /></td>
                  <td className="px-3 py-2.5">
                    <div className={`flex items-center gap-1.5 text-xs font-medium ${mt.textColor}`}>
                      {mt.Logo ? <mt.Logo size={16}/> : "💵"}
                      {mt.label}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className={`text-[11px] px-2.5 py-1 rounded-full font-medium ${st.tw}`}>
                      {st.icon} {st.label}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-[11px] text-[var(--text-4)] font-mono">{p.externalRef || "—"}</td>
                  <td className="px-3 py-2.5 text-[11px] text-[var(--text-4)]">
                    {new Date(p.createdAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-1.5">
                      {isPending && (
                        <button onClick={() => handleVerify(p)} disabled={isChecking} title="Vérifier via PayDunya"
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-[11px] font-medium hover:bg-blue-100 transition-colors disabled:opacity-60">
                          <RefreshCw size={11} className={isChecking ? "animate-spin" : ""}/>
                          {isChecking ? "Vérif…" : "Vérifier"}
                        </button>
                      )}
                      <button onClick={() => setDeleteTarget(p)} disabled={isDeleting} title="Supprimer"
                        className="flex items-center p-1.5 rounded-lg bg-red-50 text-red-500 hover:bg-red-100 transition-colors disabled:opacity-60">
                        {isDeleting
                          ? <div className="w-3 h-3 border-2 border-red-400 border-t-transparent rounded-full animate-spin"/>
                          : <Trash2 size={12}/>}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>{/* fin tableau desktop */}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--border-soft)]">
            <span className="text-[11px] text-[var(--text-4)]">
              {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, payments.length)} sur {payments.length}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="p-1.5 rounded-lg hover:bg-[var(--surface-2)] disabled:opacity-30 transition-colors"
              >
                <ChevronLeft size={14}/>
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  onClick={() => setPage(n)}
                  className={`w-7 h-7 rounded-lg text-xs font-medium transition-colors ${
                    n === safePage ? "bg-[#0a4d30] text-white" : "hover:bg-[var(--surface-2)] text-[var(--text-2)]"
                  }`}
                >
                  {n}
                </button>
              ))}
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                className="p-1.5 rounded-lg hover:bg-[var(--surface-2)] disabled:opacity-30 transition-colors"
              >
                <ChevronRight size={14}/>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
