import { useEffect, useState, useCallback, useRef } from "react";
import toast from "react-hot-toast";
import {
  CheckCircle, XCircle, Pencil, X, RefreshCw, Eye, EyeOff,
  AlertTriangle, Users, TrendingUp, Clock, ShieldOff, Wifi, Flame, Search, MessageSquare, Send, BarChart2, Banknote, ChevronDown, ChevronUp, Trash2,
} from "lucide-react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { API } from "../context/AuthContext";
import { io } from "socket.io-client";

const PLAN_CFG = {
  free:    { label: "Gratuit", color: "#888",    price: "0 F/mois",      badge: "bg-gray-100 text-gray-500 dark:bg-gray-800/60 dark:text-gray-400" },
  starter: { label: "Starter", color: "#185FA5", price: "14 500 F/mois", badge: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400" },
  pro:     { label: "Pro",     color: "#0a4d30", price: "24 500 F/mois", badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400" },
};

function fdate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
}

function fquota(used, limit) {
  if (limit === -1) return `${used} / ∞`;
  return `${used} / ${limit}`;
}

// ─── Shared classes ───────────────────────────────────────────────────────────
const selCls = "px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-1)] text-sm outline-none cursor-pointer focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-colors";
const inpCls = "w-full px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-1)] text-sm outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-colors";
const btnSecondary = "px-4 py-2 rounded-xl border border-[var(--border)] text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors";
const btnPrimary   = "px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors";
const labelCls = "block text-[10px] font-semibold tracking-widest uppercase text-[var(--text-3)] mb-1.5";
const overlayWrap = "fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4";
const modalCard   = "bg-[var(--surface)] rounded-2xl p-6 w-full shadow-2xl border border-[var(--border)]";
const modalHead   = "flex items-center justify-between mb-5";
const closeBtn    = "w-7 h-7 flex items-center justify-center rounded-lg text-[var(--text-4)] hover:text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors";

// ─── Modal changement de plan ─────────────────────────────────────────────────
function PlanModal({ client, onClose, onSaved }) {
  const [plan,   setPlan]   = useState(client.plan);
  const [months, setMonths] = useState(1);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const token = localStorage.getItem("wazibot_token_admin");
      await API.patch(`/admin/clients/${client._id}/plan`, { plan, months },
        { headers: { Authorization: `Bearer ${token}` } });
      toast.success(`Plan mis à jour → ${PLAN_CFG[plan]?.label}`);
      onSaved(); onClose();
    } catch (err) { toast.error(err.response?.data?.error || "Erreur"); }
    finally { setSaving(false); }
  };

  return (
    <div className={overlayWrap}>
      <div className={`${modalCard} max-w-sm`}>
        <div className={modalHead}>
          <h3 className="text-sm font-semibold text-[var(--text-1)]">Changer le plan</h3>
          <button onClick={onClose} className={closeBtn}><X size={14} /></button>
        </div>

        <div className="text-xs text-[var(--text-3)] mb-4 p-3 bg-[var(--surface-2)] rounded-xl leading-relaxed">
          Boutique : <span className="font-semibold text-[var(--text-1)]">{client.shopName}</span><br />
          Plan actuel : <span className="font-semibold text-[var(--text-1)]">{PLAN_CFG[client.plan]?.label}</span>
        </div>

        <label className={labelCls}>Nouveau plan</label>
        <select value={plan} onChange={e => setPlan(e.target.value)} className={`${selCls} w-full mb-3`}>
          {Object.entries(PLAN_CFG).map(([k, v]) => <option key={k} value={k}>{v.label} — {v.price}</option>)}
        </select>

        {plan !== "free" && (
          <div className="mb-1">
            <label className={labelCls}>Durée (mois)</label>
            <select value={months} onChange={e => setMonths(Number(e.target.value))} className={`${selCls} w-full`}>
              {[1, 2, 3, 6, 10, 12].map(m => <option key={m} value={m}>{m} mois{m === 10 ? " (annuel — 2 mois offerts)" : m === 12 ? " (1 an)" : ""}</option>)}
            </select>
            <p className="text-[11px] text-[var(--text-4)] mt-1.5">
              Expiration : {(() => { const d = new Date(); d.setMonth(d.getMonth() + months); return fdate(d); })()}
            </p>
          </div>
        )}

        <div className="flex gap-2 justify-end mt-5">
          <button onClick={onClose} className={btnSecondary}>Annuler</button>
          <button onClick={save} disabled={saving} className={btnPrimary}>
            {saving ? "Enregistrement…" : "Appliquer le plan"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal notes ──────────────────────────────────────────────────────────────
function NotesModal({ client, onClose, onSaved }) {
  const [notes, setNotes] = useState(client.adminNotes || "");

  const save = async () => {
    try {
      const token = localStorage.getItem("wazibot_token_admin");
      await API.patch(`/admin/clients/${client._id}/notes`, { notes },
        { headers: { Authorization: `Bearer ${token}` } });
      toast.success("Notes enregistrées");
      onSaved(); onClose();
    } catch { toast.error("Erreur"); }
  };

  return (
    <div className={overlayWrap}>
      <div className={`${modalCard} max-w-md`}>
        <div className={modalHead}>
          <h3 className="text-sm font-semibold text-[var(--text-1)]">Notes — {client.shopName}</h3>
          <button onClick={onClose} className={closeBtn}><X size={14} /></button>
        </div>
        <p className="text-[11px] text-[var(--text-4)] mb-3">Ces notes sont invisibles pour le vendeur.</p>
        <textarea
          value={notes}
          onChange={e => setNotes(e.target.value)}
          rows={5}
          placeholder="ex: Client contacté le 15/01, relancer pour upgrade Pro..."
          className="w-full px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-1)] text-sm outline-none resize-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-colors"
        />
        <div className="flex gap-2 justify-end mt-4">
          <button onClick={onClose} className={btnSecondary}>Annuler</button>
          <button onClick={save} className={btnPrimary}>Sauvegarder</button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal essai Pro ──────────────────────────────────────────────────────────
function TrialModal({ client, onClose, onConfirm }) {
  const [days,   setDays]   = useState(14);
  const [saving, setSaving] = useState(false);

  const trialEnd = new Date();
  trialEnd.setDate(trialEnd.getDate() + Number(days));
  const endStr = trialEnd.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });

  const save = async () => {
    const d = Number(days);
    if (!d || d < 1) return toast.error("Durée invalide (min. 1 jour)");
    setSaving(true);
    try { await onConfirm(d); onClose(); }
    catch { /* géré dans le parent */ }
    finally { setSaving(false); }
  };

  return (
    <div className={overlayWrap}>
      <div className={`${modalCard} max-w-sm`}>
        <div className={modalHead}>
          <h3 className="text-sm font-semibold text-[var(--text-1)]">Activer un essai Pro</h3>
          <button onClick={onClose} className={closeBtn}><X size={14} /></button>
        </div>

        <div className="text-xs text-[var(--text-3)] mb-4 p-3 bg-[var(--surface-2)] rounded-xl leading-relaxed">
          Boutique : <span className="font-semibold text-[var(--text-1)]">{client.shopName}</span><br />
          Plan actuel : <span className="font-semibold text-[var(--text-1)]">{PLAN_CFG[client.plan]?.label}</span>
        </div>

        <label className={labelCls}>Durée de l'essai (jours)</label>
        <input
          type="number"
          min={1}
          max={90}
          value={days}
          onChange={e => setDays(e.target.value)}
          onKeyDown={e => e.key === "Enter" && save()}
          className={`${inpCls} mb-2`}
          autoFocus
        />
        <p className="text-[11px] text-[var(--text-4)] mb-5">
          Fin de l'essai : <span className="font-semibold text-blue-500">{endStr}</span>
        </p>

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className={btnSecondary}>Annuler</button>
          <button onClick={save} disabled={saving}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
            {saving ? "Activation…" : `Activer ${days} jour${Number(days) > 1 ? "s" : ""}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal confirmation rapport mensuel ───────────────────────────────────────
const MONTHS_FR = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];

const MONTHS_SHORT = ["Jan","Fév","Mar","Avr","Mai","Juin","Juil","Aoû","Sep","Oct","Nov","Déc"];

function ReportModal({ onClose, onConfirm, sending }) {
  const now      = new Date();
  const defMonth = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
  const defYear  = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();

  const [month, setMonth] = useState(defMonth);
  const [year,  setYear]  = useState(defYear);

  const years = [now.getFullYear() - 1, now.getFullYear()];

  return (
    <div className={overlayWrap}>
      <div className={`${modalCard} max-w-sm`}>
        <div className={modalHead}>
          <h3 className="text-sm font-semibold text-[var(--text-1)]">Rapports mensuels WhatsApp</h3>
          <button onClick={onClose} className={closeBtn}><X size={14} /></button>
        </div>

        <p className="text-[11px] text-[var(--text-3)] mb-4 leading-relaxed">
          Envoi WhatsApp à tous les vendeurs <strong>Starter &amp; Pro</strong> ayant un numéro configuré.
        </p>

        {/* Année */}
        <label className={labelCls}>Année</label>
        <div className="flex gap-2 mb-4">
          {years.map(y => (
            <button
              key={y}
              onClick={() => setYear(y)}
              className={`flex-1 py-2 rounded-xl text-sm font-semibold border-2 transition-all ${
                year === y
                  ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400"
                  : "border-[var(--border)] text-[var(--text-3)] hover:bg-[var(--surface-2)]"
              }`}
            >
              {y}
            </button>
          ))}
        </div>

        {/* Mois — grille 4×3 */}
        <label className={labelCls}>Mois</label>
        <div className="grid grid-cols-4 gap-1.5 mb-4">
          {MONTHS_SHORT.map((m, i) => (
            <button
              key={i}
              onClick={() => setMonth(i)}
              className={`py-1.5 rounded-lg text-[11px] font-semibold border transition-all ${
                month === i
                  ? "border-indigo-500 bg-indigo-500 text-white shadow-sm"
                  : "border-[var(--border)] text-[var(--text-3)] hover:bg-[var(--surface-2)] hover:text-[var(--text-1)]"
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        {/* Résumé sélection */}
        <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 mb-4">
          <BarChart2 size={14} className="text-indigo-500 shrink-0" />
          <p className="text-[11px] font-medium text-indigo-700 dark:text-indigo-400">
            Rapport de <strong>{MONTHS_FR[month]} {year}</strong>
          </p>
        </div>

        <div className="text-[11px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2 mb-5">
          ⚠️ Les vendeurs sans commande sur cette période seront ignorés.
        </div>

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className={btnSecondary}>Annuler</button>
          <button
            onClick={() => onConfirm(year, month)}
            disabled={sending}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors flex items-center gap-2"
          >
            {sending
              ? <><div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"/> Envoi…</>
              : <><BarChart2 size={13}/> Envoyer les rapports</>
            }
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal credentials Meta ───────────────────────────────────────────────────
function MetaModal({ client, onClose, onSaved }) {
  const [phoneId,   setPhoneId]   = useState(client.metaPhoneNumberId || "");
  const [token,     setToken]     = useState("");
  const [showToken, setShowToken] = useState(false);
  const [saving,    setSaving]    = useState(false);
  const hasConfig = !!(client.metaPhoneNumberId && client.metaAccessToken);

  const save = async () => {
    setSaving(true);
    try {
      const adminToken = localStorage.getItem("wazibot_token_admin");
      const body = { metaPhoneNumberId: phoneId };
      if (token) body.metaAccessToken = token;
      await API.patch(`/admin/clients/${client._id}/meta`, body,
        { headers: { Authorization: `Bearer ${adminToken}` } });
      toast.success("Credentials Meta mis à jour ✅");
      onSaved(); onClose();
    } catch (err) { toast.error(err.response?.data?.error || "Erreur"); }
    finally { setSaving(false); }
  };

  return (
    <div className={overlayWrap}>
      <div className={`${modalCard} max-w-md`}>
        <div className={modalHead}>
          <h3 className="text-sm font-semibold text-[var(--text-1)]">Credentials Meta WhatsApp</h3>
          <button onClick={onClose} className={closeBtn}><X size={14} /></button>
        </div>

        <div className="text-xs text-[var(--text-3)] mb-4 p-3 bg-[var(--surface-2)] rounded-xl leading-relaxed">
          Boutique : <span className="font-semibold text-[var(--text-1)]">{client.shopName}</span><br />
          Statut : <span className={`font-semibold ${hasConfig ? "text-emerald-500" : "text-red-400"}`}>
            {hasConfig ? "✅ Configuré" : "⚠️ Non configuré"}
          </span>
        </div>

        <label className={labelCls}>Phone Number ID</label>
        <input value={phoneId} onChange={e => setPhoneId(e.target.value)}
          placeholder="Ex: 123456789012345" autoComplete="off" className={`${inpCls} mb-3`} />

        <label className={labelCls}>Access Token</label>
        <div className="relative mb-1">
          <input
            type={showToken ? "text" : "password"}
            value={token}
            onChange={e => setToken(e.target.value)}
            placeholder={hasConfig ? "Laisser vide pour ne pas modifier" : "Token d'accès permanent Meta"}
            autoComplete="new-password"
            className={`${inpCls} pr-10`}
          />
          <button type="button" onClick={() => setShowToken(v => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-4)] hover:text-[var(--text-2)] transition-colors">
            {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
        {hasConfig && <p className="text-[11px] text-[var(--text-4)] mb-4">Token actuel masqué — entrez-en un nouveau pour le remplacer.</p>}

        <div className="flex gap-2 justify-end mt-5">
          <button onClick={onClose} className={btnSecondary}>Annuler</button>
          <button onClick={save} disabled={saving || !phoneId.trim()}
            className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 transition-colors">
            {saving ? "Enregistrement…" : "Appliquer"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal chat Admin ↔ Vendeur ───────────────────────────────────────────────
function ChatModal({ client, socketRef, onClose }) {
  const [notes,   setNotes]   = useState([]);
  const [msg,     setMsg]     = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const endRef = useRef(null);
  const token  = localStorage.getItem("wazibot_token_admin");

  useEffect(() => {
    API.get(`/admin/notes/${client._id}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => { setNotes(r.data); setLoading(false); })
      .catch(() => setLoading(false));
  }, [client._id]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [notes]);

  useEffect(() => {
    const socket = socketRef?.current;
    if (!socket) return;
    const onNote = (note) => {
      if (String(note.vendorId) !== String(client._id)) return;
      setNotes(prev => [...prev, note]);
    };
    socket.on("note:new", onNote);
    return () => socket.off("note:new", onNote);
  }, [socketRef, client._id]);

  const send = async () => {
    if (!msg.trim()) return;
    setSending(true);
    try {
      const r = await API.post(`/admin/notes/${client._id}`, { message: msg }, { headers: { Authorization: `Bearer ${token}` } });
      setNotes(prev => [...prev, r.data]);
      setMsg("");
    } catch { toast.error("Erreur d'envoi"); }
    finally { setSending(false); }
  };

  return (
    <div className={overlayWrap}>
      <div className={`${modalCard} max-w-md flex flex-col`} style={{ maxHeight: "560px" }}>
        <div className={modalHead}>
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-1)]">💬 {client.shopName}</h3>
            <p className="text-[11px] text-[var(--text-3)] mt-0.5">Messages privés Admin ↔ Vendeur</p>
          </div>
          <button onClick={onClose} className={closeBtn}><X size={14} /></button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 mb-3 pr-1 min-h-[260px] max-h-[340px]">
          {loading && <p className="text-center text-xs text-[var(--text-4)] mt-8">Chargement…</p>}
          {!loading && notes.length === 0 && <p className="text-center text-xs text-[var(--text-4)] mt-8">Aucun message pour l'instant</p>}
          {notes.map((n, i) => {
            const isAdmin = n.fromRole === "admin";
            return (
              <div key={n._id || i} className={`flex ${isAdmin ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[80%] px-3 py-2 rounded-xl text-xs leading-relaxed ${
                  isAdmin
                    ? "bg-indigo-600 text-white rounded-br-sm"
                    : "bg-[var(--surface-2)] text-[var(--text-1)] border border-[var(--border)] rounded-bl-sm"
                }`}>
                  {!isAdmin && <p className="text-[9px] font-bold text-[var(--text-3)] mb-1">{client.shopName}</p>}
                  <p className="mb-0.5 break-words">{n.message}</p>
                  <p className={`text-[9px] mt-1 ${isAdmin ? "text-white/60" : "text-[var(--text-4)]"} text-right`}>
                    {new Date(n.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>

        <div className="flex gap-2 border-t border-[var(--border)] pt-3">
          <input
            value={msg}
            onChange={e => setMsg(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Écrire un message au vendeur…"
            className={`${inpCls} flex-1`}
          />
          <button onClick={send} disabled={sending || !msg.trim()}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-sm hover:bg-indigo-700 disabled:opacity-50 transition-colors flex items-center gap-1.5 flex-shrink-0">
            <Send size={12} />{sending ? "…" : "Envoyer"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Page principale ──────────────────────────────────────────────────────────
export default function Admin() {
  const [stats,        setStats]        = useState(null);
  const [clients,      setClients]      = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [refreshing,   setRefreshing]   = useState(false);
  const [search,       setSearch]       = useState(""); // valeur debounced (déclenche le fetch)
  const [filterPlan,   setFilterPlan]   = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [planModal,    setPlanModal]    = useState(null);
  const [notesModal,   setNotesModal]   = useState(null);
  const [metaModal,    setMetaModal]    = useState(null);
  const [chatModal,    setChatModal]    = useState(null);
  const [trialModal,    setTrialModal]    = useState(null);
  const [reportModal,   setReportModal]   = useState(false);
  const [sendingReport, setSendingReport] = useState(false);
  const [unreadMap,     setUnreadMap]     = useState({});
  const [expiring,     setExpiring]     = useState([]);
  const [onlineIds,    setOnlineIds]    = useState(new Set());
  const [searchInput,  setSearchInput]  = useState(""); // ce que l'utilisateur tape
  const [subLogs,      setSubLogs]      = useState([]);
  const [subPanelOpen, setSubPanelOpen] = useState(false);
  const [activating,   setActivating]   = useState(null); // id du log en cours
  const socketRef     = useRef(null);
  const loadedOnce    = useRef(false);
  const loadRef       = useRef(null);

  const adminHeaders = () => {
    const token = localStorage.getItem("wazibot_token_admin");
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const load = useCallback(async (showRefresh = false) => {
    // Après le 1er chargement, on n'utilise plus setLoading (qui démonte le DOM et fait perdre le focus)
    if (showRefresh || loadedOnce.current) setRefreshing(true);
    else setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterPlan   !== "all") params.append("plan",   filterPlan);
      if (filterStatus !== "all") params.append("status", filterStatus);
      if (search.trim())          params.append("search", search.trim());

      const [sr, cr, er, slr] = await Promise.all([
        API.get("/admin/stats",                        { headers: adminHeaders() }),
        API.get(`/admin/clients?${params.toString()}`, { headers: adminHeaders() }),
        API.get("/admin/expiring",                     { headers: adminHeaders() }),
        API.get("/admin/sub-payments",                 { headers: adminHeaders() }),
      ]);
      setStats(sr.data);
      setClients(cr.data);
      setExpiring(er.data || []);
      setSubLogs(slr.data || []);
      // Initialiser les IDs online depuis la réponse API (lastActivityAt < 5 min)
      setOnlineIds(new Set(
        (cr.data || []).filter(c => c.isOnline).map(c => String(c._id))
      ));
      loadedOnce.current = true;
      try {
        const ur = await API.get("/admin/notes-unread", { headers: adminHeaders() });
        setUnreadMap(ur.data || {});
      } catch { /* silencieux */ }
    } catch (err) {
      toast.error(err.response?.data?.error || "Erreur de chargement");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filterPlan, filterStatus, search]);

  useEffect(() => { loadRef.current = load; }, [load]);
  useEffect(() => { load(); }, [load]);

  // Debounce : attend 350 ms après la dernière frappe avant de lancer la recherche
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const socketUrl = import.meta.env.VITE_SOCKET_URL || "http://localhost:4000";
    const socket = io(socketUrl, { transports: ["websocket", "polling"] });
    socketRef.current = socket;

    // Rejoindre la room admin pour recevoir les events de présence
    const identify = () => socket.emit("admin:identify");
    socket.on("connect", identify);
    if (socket.connected) identify(); // appel immédiat si déjà connecté

    // Liste initiale socket — fusionnée avec l'état existant (API peut l'avoir déjà peuplé)
    socket.on("vendor:online_list", (ids) => {
      setOnlineIds(prev => new Set([...prev, ...ids.map(String)]));
    });

    // Mises à jour temps réel
    socket.on("vendor:status", ({ userId, online }) => {
      setOnlineIds(prev => {
        const next = new Set(prev);
        if (online) next.add(String(userId));
        else next.delete(String(userId));
        return next;
      });
    });

    socket.on("note:new", (note) => {
      if (note.fromRole !== "vendor") return;
      const vid = String(note.vendorId);
      setUnreadMap(prev => ({ ...prev, [vid]: (prev[vid] || 0) + 1 }));
    });

    socket.on("admin:plan_updated", ({ shopName, plan, paidAt }) => {
      const planLabel = { starter: "Starter", pro: "Pro" }[plan] || plan;
      const dateStr = paidAt ? new Date(paidAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "";
      toast.success(`💳 ${shopName} → Plan ${planLabel} activé${dateStr ? " à " + dateStr : ""}`, { duration: 6000 });
      loadRef.current(true);
    });

    socket.on("admin:sub_screenshot", (log) => {
      setSubLogs(prev => [log, ...prev]);
      setSubPanelOpen(true);
      const planLabel = { starter: "Starter", pro: "Pro" }[log.plan] || log.plan;
      const amt = log.totalAmount?.toLocaleString("fr-FR");
      if (log.status === "approved") {
        toast.success(`✅ ${log.shopName} — capture ${planLabel} (${amt} CFA) VALIDÉE, plan activé.`, { duration: 8000 });
      } else if (log.status === "rejected") {
        toast.error(`❌ ${log.shopName} — capture ${planLabel} REJETÉE. ${log.reason || ""}`, { duration: 10000 });
      } else {
        toast(`⚠️ ${log.shopName} — capture illisible, vérification manuelle requise.`, { duration: 10000, icon: "⚠️" });
      }
    });

    return () => socket.disconnect();
  }, []); // socket créé une seule fois, indépendant des filtres/recherche

  // Polling léger toutes les 30 s — met à jour onlineIds sans recharger toute la page
  useEffect(() => {
    const fetchOnline = async () => {
      try {
        const r = await API.get("/admin/online", { headers: adminHeaders() });
        setOnlineIds(new Set((r.data || []).map(String)));
      } catch { /* silencieux */ }
    };
    const timer = setInterval(fetchOnline, 30_000);
    return () => clearInterval(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const doAction = async (fn, successMsg) => {
    try { await fn(); toast.success(successMsg); load(true); }
    catch (err) { toast.error(err.response?.data?.error || "Erreur"); }
  };

  const handleSuspend = (c) => {
    const reason = window.prompt(`Raison de la suspension de "${c.shopName}" :`);
    if (reason === null) return;
    doAction(
      () => API.patch(`/admin/clients/${c._id}/suspend`, { reason }, { headers: adminHeaders() }),
      "Compte suspendu"
    );
  };

  const handleActivate = (c) =>
    doAction(
      () => API.patch(`/admin/clients/${c._id}/activate`, {}, { headers: adminHeaders() }),
      "Compte réactivé ✅"
    );

  const handleTrial = (c) => setTrialModal(c);

  const confirmTrial = async (days) => {
    await doAction(
      () => API.patch(`/admin/clients/${trialModal._id}/trial`, { days }, { headers: adminHeaders() }),
      `Essai Pro de ${days} jour${days > 1 ? "s" : ""} activé pour ${trialModal.shopName}`
    );
  };

  const handleSendReports = async (year, month) => {
    setSendingReport(true);
    try {
      const r = await API.post("/admin/reports/send-now", { year, month }, { headers: adminHeaders() });
      toast.success(`📊 ${MONTHS_FR[month]} ${year} — ${r.data.sent} envoyés · ${r.data.skipped} ignorés · ${r.data.errors} erreurs`, { duration: 6000 });
      setReportModal(false);
    } catch (err) {
      toast.error(err.response?.data?.error || "Erreur lors de l'envoi des rapports");
    } finally {
      setSendingReport(false);
    }
  };

  // KPI cards config
  const KPI = stats ? [
    { label: "Total vendeurs",  value: stats.totalClients,                               color: "text-[var(--text-1)]", Icon: Users,       iconBg: "bg-slate-100 dark:bg-slate-800" },
    { label: "Comptes actifs",  value: stats.activeClients,                              color: "text-emerald-500",      Icon: CheckCircle, iconBg: "bg-emerald-50 dark:bg-emerald-900/30" },
    { label: "En ligne",        value: onlineIds.size,                                   color: "text-green-400",        Icon: Wifi,        iconBg: "bg-green-50 dark:bg-green-900/30" },
    { label: "Suspendus",       value: stats.suspended,                                  color: "text-red-400",          Icon: ShieldOff,   iconBg: "bg-red-50 dark:bg-red-900/30" },
    { label: "En essai",        value: stats.onTrial,                                    color: "text-blue-500",         Icon: Clock,       iconBg: "bg-blue-50 dark:bg-blue-900/30" },
    { label: "MRR estimé",      value: (stats.mrr || 0).toLocaleString("fr-FR") + " F", color: "text-indigo-500",       Icon: TrendingUp,  iconBg: "bg-indigo-50 dark:bg-indigo-900/30" },
  ] : [];

  const PIE_COLORS = ["#888", "#185FA5", "#0a9e55"];

  return (
    <div className="p-6 max-w-[1400px] mx-auto">

      {/* ── Header ── */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-lg font-bold text-[var(--text-1)] m-0">Gestion des clients</h1>
          <p className="text-xs text-[var(--text-3)] mt-1">{clients.length} vendeur(s) · données en temps réel</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setReportModal(true)}
            disabled={sendingReport}
            title="Envoyer le rapport mensuel WhatsApp à tous les vendeurs Starter+Pro"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--text-2)] hover:bg-[var(--surface-2)] disabled:opacity-50 transition-colors"
          >
            <BarChart2 size={13} />
            Rapports
          </button>
          <button
            onClick={() => load(true)}
            disabled={refreshing}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--text-2)] hover:bg-[var(--surface-2)] disabled:opacity-50 transition-colors"
          >
            <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Actualisation…" : "Actualiser"}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64 text-[var(--text-3)] text-sm gap-3">
          <RefreshCw size={16} className="animate-spin" /> Chargement…
        </div>
      ) : (
        <>
          {/* ── KPI Cards ── */}
          <div className="grid grid-cols-6 gap-3 mb-4">
            {KPI.map(({ label, value, color, Icon, iconBg }) => (
              <div key={label} className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-4 hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] text-[var(--text-3)] font-medium">{label}</span>
                  <div className={`w-7 h-7 rounded-lg ${iconBg} flex items-center justify-center`}>
                    <Icon size={13} className={color} />
                  </div>
                </div>
                <div className={`text-2xl font-bold ${color}`}>{value ?? "—"}</div>
              </div>
            ))}
          </div>

          {/* ── Analytics: Donut + Expirations ── */}
          {stats && (
            <div className="grid gap-3 mb-4" style={{ gridTemplateColumns: "1fr 1.7fr" }}>

              {/* Donut chart */}
              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-4">
                <p className="text-[12px] font-semibold text-[var(--text-1)] mb-2">Répartition des plans</p>
                <ResponsiveContainer width="100%" height={140}>
                  <PieChart>
                    <Pie
                      data={[
                        { name: "Gratuit", value: stats.byPlan?.free    || 0 },
                        { name: "Starter", value: stats.byPlan?.starter || 0 },
                        { name: "Pro",     value: stats.byPlan?.pro     || 0 },
                      ]}
                      cx="50%" cy="50%" innerRadius={38} outerRadius={58} paddingAngle={3} dataKey="value"
                    >
                      {PIE_COLORS.map((c, i) => <Cell key={i} fill={c} />)}
                    </Pie>
                    <Tooltip formatter={(v) => [v + " vendeur(s)", ""]} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex justify-center gap-4 mt-2 flex-wrap">
                  {[
                    { label: "Gratuit", color: "#888",    k: "free" },
                    { label: "Starter", color: "#185FA5", k: "starter" },
                    { label: "Pro",     color: "#0a9e55", k: "pro" },
                  ].map(({ label, color, k }) => (
                    <button key={k} onClick={() => setFilterPlan(k === filterPlan ? "all" : k)}
                      className={`flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full transition-colors ${k === filterPlan ? "ring-2 ring-offset-1 ring-offset-[var(--surface)]" : ""}`}
                      style={{ color, outlineColor: color }}>
                      <span className="w-2 h-2 rounded-full" style={{ background: color }} />
                      {label} <span className="font-bold">{stats.byPlan?.[k] ?? 0}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Expirations proches */}
              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-4">
                <div className="flex items-center gap-2 mb-3">
                  <AlertTriangle size={13} className={expiring.length ? "text-amber-500" : "text-emerald-500"} />
                  <span className="text-[12px] font-semibold text-[var(--text-1)]">Expirations dans les 7 jours</span>
                  {expiring.length > 0 && (
                    <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 font-bold">
                      {expiring.length} client(s)
                    </span>
                  )}
                </div>
                {expiring.length === 0 ? (
                  <div className="flex items-center gap-2 text-emerald-500 text-[12px] py-2">
                    <CheckCircle size={14} /> Aucune expiration dans les 7 prochains jours
                  </div>
                ) : (
                  <div className="overflow-y-auto max-h-44 space-y-0">
                    {expiring.map((c) => {
                      const daysLeft = Math.ceil((new Date(c.planExpiresAt) - new Date()) / 86400000);
                      const urgent = daysLeft <= 2;
                      return (
                        <div key={c._id} className="flex items-center justify-between py-2 border-b border-[var(--border-soft)] last:border-0">
                          <div>
                            <div className="text-[12px] font-medium text-[var(--text-1)]">{c.shopName}</div>
                            <div className="text-[11px] text-[var(--text-4)]">{PLAN_CFG[c.plan]?.label} · {c.ownerName}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                              urgent
                                ? "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400"
                                : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
                            }`}>J-{daysLeft}</span>
                            <button onClick={() => setPlanModal(c)}
                              className="text-[10px] px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 transition-colors">
                              Renouveler
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── Paiements abonnement par capture ── */}
          {subLogs.length > 0 && (() => {
            const pending = subLogs.filter(l => l.status !== "approved" || l.activatedBy === "manual");
            const badge   = subLogs.filter(l => l.status !== "approved").length;
            return (
              <div className="mb-4 bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden">
                <button
                  onClick={() => setSubPanelOpen(o => !o)}
                  className="w-full flex items-center gap-2 px-4 py-3 hover:bg-[var(--surface-2)] transition-colors text-left"
                >
                  <Banknote size={14} className="text-[var(--text-3)] shrink-0" />
                  <span className="text-[12px] font-semibold text-[var(--text-1)]">Paiements abonnement par capture</span>
                  {badge > 0 && (
                    <span className="ml-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 font-bold">
                      {badge} à traiter
                    </span>
                  )}
                  <span className="ml-auto text-[var(--text-4)]">
                    {subPanelOpen ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}
                  </span>
                </button>

                {subPanelOpen && (
                  <div className="border-t border-[var(--border)] divide-y divide-[var(--border)]">
                    {subLogs.map(log => {
                      const planLabel = { starter: "Starter", pro: "Pro" }[log.plan] || log.plan;
                      const amt       = log.totalAmount?.toLocaleString("fr-FR");
                      const captured  = log.extracted?.amount != null ? Number(log.extracted.amount).toLocaleString("fr-FR") : null;
                      const alreadyActivated = log.status === "approved";
                      return (
                        <div key={log._id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3">
                          {/* Statut badge */}
                          <div className="shrink-0">
                            {alreadyActivated ? (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 font-semibold">
                                ✅ Activé {log.activatedBy === "admin" ? "(manuel)" : "(auto)"}
                              </span>
                            ) : log.status === "rejected" ? (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-100 text-red-600 dark:bg-red-900/30 font-semibold">
                                ❌ Rejeté
                              </span>
                            ) : (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 font-semibold">
                                ⚠️ Illisible
                              </span>
                            )}
                          </div>

                          {/* Infos */}
                          <div className="flex-1 min-w-0">
                            <div className="text-[12px] font-semibold text-[var(--text-1)] truncate">
                              {log.shopName}
                              <span className="ml-1.5 font-normal text-[var(--text-3)]">→ {planLabel}</span>
                            </div>
                            <div className="text-[11px] text-[var(--text-3)] mt-0.5 space-x-2">
                              <span>Attendu : <strong>{amt} CFA</strong></span>
                              {captured && <span>· Capturé : <strong className={captured === amt ? "text-emerald-600" : "text-red-500"}>{captured} CFA</strong></span>}
                              {log.extracted?.method && <span>· {log.extracted.method}</span>}
                              {log.extracted?.date && <span>· {log.extracted.date}</span>}
                            </div>
                            {log.reason && (
                              <div className="text-[10px] text-red-500 mt-0.5">{log.reason}</div>
                            )}
                            <div className="text-[10px] text-[var(--text-4)] mt-0.5">
                              {new Date(log.createdAt).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                            </div>
                          </div>

                          {/* Actions */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            {!alreadyActivated && (
                              <button
                                onClick={async () => {
                                  setActivating(log._id);
                                  try {
                                    await API.post(`/admin/sub-payments/${log._id}/activate`, {}, { headers: adminHeaders() });
                                    setSubLogs(prev => prev.map(l => l._id === log._id
                                      ? { ...l, status: "approved", activatedBy: "admin" }
                                      : l
                                    ));
                                    toast.success(`✅ Plan ${planLabel} activé manuellement pour ${log.shopName}`);
                                  } catch (e) {
                                    toast.error(e.response?.data?.error || "Erreur activation");
                                  } finally { setActivating(null); }
                                }}
                                disabled={activating === log._id}
                                className="text-[11px] px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                              >
                                {activating === log._id ? "…" : "Activer le plan"}
                              </button>
                            )}
                            <button
                              onClick={async () => {
                                try {
                                  await API.delete(`/admin/sub-payments/${log._id}`, { headers: adminHeaders() });
                                  setSubLogs(prev => prev.filter(l => l._id !== log._id));
                                } catch {
                                  toast.error("Erreur lors de la suppression");
                                }
                              }}
                              className="p-2 rounded-lg text-[var(--text-3)] hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                              title="Supprimer"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ── Filtres ── */}
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            {/* Plan pills */}
            {stats && Object.entries(PLAN_CFG).map(([k, v]) => (
              <button key={k}
                onClick={() => setFilterPlan(k === filterPlan ? "all" : k)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-all ${
                  k === filterPlan ? "text-white border-transparent shadow-sm" : "border-[var(--border)] text-[var(--text-3)] hover:bg-[var(--surface-2)]"
                }`}
                style={k === filterPlan ? { background: v.color, borderColor: v.color } : {}}
              >
                {v.label} <span>{stats.byPlan?.[k] ?? 0}</span>
              </button>
            ))}

            <div className="ml-auto flex items-center gap-2">
              {/* Champ de recherche avec debounce + bouton clear */}
              <div className="relative">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-4)] pointer-events-none" />
                <input
                  value={searchInput}
                  onChange={e => setSearchInput(e.target.value)}
                  placeholder="Boutique, email, téléphone, ville…"
                  className="pl-8 pr-8 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-1)] text-sm outline-none w-64 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-colors"
                />
                {searchInput && (
                  <button
                    onClick={() => { setSearchInput(""); setSearch(""); }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-4)] hover:text-[var(--text-2)] transition-colors"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className={selCls}>
                <option value="all">Tous statuts</option>
                <option value="active">Actifs</option>
                <option value="suspended">Suspendus</option>
              </select>
            </div>
          </div>

          {stats && (
            <p className="text-[11px] text-[var(--text-4)] mb-3">
              {stats.totalOrders} commandes · {stats.totalMessages} messages envoyés
            </p>
          )}

          {/* ── Table ── */}
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  {["Boutique", "Propriétaire", "Plan", "Statut", "Messages", "Expiration", "Inscrit", "Actions"].map(h => (
                    <th key={h} className="px-4 py-3 text-[10px] font-semibold text-[var(--text-3)] bg-[var(--surface-2)] text-left tracking-wider uppercase border-b border-[var(--border)]">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {clients.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-[var(--text-4)] text-sm">
                      {filterPlan !== "all" || filterStatus !== "all" || searchInput
                        ? `Aucun résultat pour "${searchInput || ""}" — essayez d'autres termes`
                        : "Aucun vendeur — ils apparaissent dès la création d'un compte"}
                    </td>
                  </tr>
                ) : clients.map(c => {
                  const planCfg = PLAN_CFG[c.plan] || PLAN_CFG.free;
                  return (
                    <tr key={c._id} className={`border-t border-[var(--border-soft)] hover:bg-[var(--surface-2)] transition-colors ${!c.isActive ? "opacity-60" : ""}`}>

                      {/* Boutique */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {/* Dot online/offline */}
                          {(() => {
                            const isOnline = onlineIds.has(String(c._id));
                            const lastSeen = c.lastActivityAt
                              ? new Date(c.lastActivityAt).toLocaleString("fr-FR", { day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit" })
                              : null;
                            const tooltip = isOnline
                              ? "🟢 En ligne (actif < 5 min)"
                              : lastSeen ? `⚫ Hors ligne · vu le ${lastSeen}` : "⚫ Jamais connecté";
                            return (
                              <span
                                title={tooltip}
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  isOnline
                                    ? "bg-green-400 shadow-[0_0_6px_rgba(74,222,128,0.7)] animate-pulse"
                                    : "bg-[var(--border)]"
                                }`}
                              />
                            );
                          })()}
                          <div className="text-[13px] font-semibold text-[var(--text-1)]">{c.shopName || "—"}</div>
                          {c.isTopActivity && (
                            <span title="Vendeur le plus actif ce mois" className="text-orange-500">
                              <Flame size={12} />
                            </span>
                          )}
                        </div>
                        {c.city && <div className="text-[11px] text-[var(--text-4)] ml-4">{c.city}</div>}
                        {c.adminNotes && (
                          <div className="text-[10px] text-indigo-500 mt-0.5 ml-4 italic" title={c.adminNotes}>
                            📝 {c.adminNotes.slice(0, 45)}{c.adminNotes.length > 45 ? "…" : ""}
                          </div>
                        )}
                      </td>

                      {/* Propriétaire */}
                      <td className="px-4 py-3">
                        <div className="text-[12px] text-[var(--text-1)]">{c.ownerName}</div>
                        <div className="text-[11px] text-[var(--text-4)]">{c.email}</div>
                        {c.phone && <div className="text-[11px] text-[var(--text-4)]">{c.phone}</div>}
                      </td>

                      {/* Plan */}
                      <td className="px-4 py-3">
                        <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${planCfg.badge}`}>
                          {planCfg.label}
                        </span>
                        {c.isTrialActive && <div className="text-[10px] text-blue-500 mt-1">⏱ Essai actif</div>}
                        {c.isPlanExpired && <div className="text-[10px] text-red-400 mt-1">⚠️ Expiré</div>}
                      </td>

                      {/* Statut */}
                      <td className="px-4 py-3">
                        {c.isActive ? (
                          <span className="flex items-center gap-1.5 text-[11px] text-emerald-500 font-medium">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Actif
                          </span>
                        ) : (
                          <div>
                            <span className="flex items-center gap-1.5 text-[11px] text-red-400 font-medium">
                              <span className="w-1.5 h-1.5 rounded-full bg-red-400" /> Suspendu
                            </span>
                            {c.suspendReason && <div className="text-[10px] text-[var(--text-4)] mt-0.5">{c.suspendReason}</div>}
                          </div>
                        )}
                      </td>

                      {/* Messages */}
                      <td className="px-4 py-3">
                        <div className="text-[12px] font-medium text-[var(--text-1)]">{fquota(c.msgUsedThisMonth || 0, c.msgLimit)}</div>
                        <div className="mt-1 h-1 bg-[var(--surface-2)] rounded-full overflow-hidden w-16 border border-[var(--border-soft)]">
                          <div className="h-full rounded-full transition-all" style={{
                            background: c.msgLimit === -1 ? "#25D366" : "#4f46e5",
                            width: c.msgLimit === -1 ? "30%" : Math.min(100, Math.round((c.msgUsedThisMonth || 0) / c.msgLimit * 100)) + "%",
                          }} />
                        </div>
                      </td>

                      {/* Expiration */}
                      <td className="px-4 py-3">
                        <span className={`text-[11px] ${c.isPlanExpired ? "text-red-400 font-medium" : "text-[var(--text-4)]"}`}>
                          {c.plan === "free" ? "—" : fdate(c.planExpiresAt)}
                        </span>
                        {c.isTrialActive && <div className="text-[10px] text-blue-500">Essai: {fdate(c.trialEndsAt)}</div>}
                      </td>

                      {/* Inscrit */}
                      <td className="px-4 py-3 text-[11px] text-[var(--text-4)]">{fdate(c.createdAt)}</td>

                      {/* Actions */}
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-1">
                          <button onClick={() => setPlanModal(c)}
                            className="text-[10px] px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 transition-colors text-center">
                            Changer plan
                          </button>
                          <button onClick={() => handleTrial(c)}
                            className="text-[10px] px-2.5 py-1 rounded-lg bg-blue-50 text-blue-600 font-medium hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 dark:hover:bg-blue-900/50 transition-colors text-center">
                            Essai Pro
                          </button>
                          {c.isActive ? (
                            <button onClick={() => handleSuspend(c)}
                              className="text-[10px] px-2.5 py-1 rounded-lg bg-red-50 text-red-600 font-medium hover:bg-red-100 dark:bg-red-900/30 dark:text-red-400 transition-colors text-center">
                              Suspendre
                            </button>
                          ) : (
                            <button onClick={() => handleActivate(c)}
                              className="text-[10px] px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-600 font-medium hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400 transition-colors text-center">
                              Réactiver
                            </button>
                          )}
                          <button onClick={() => setNotesModal(c)}
                            className="text-[10px] px-2.5 py-1 rounded-lg border border-[var(--border)] text-[var(--text-3)] font-medium hover:bg-[var(--surface-2)] transition-colors flex items-center justify-center gap-1">
                            <Pencil size={9} /> Notes
                          </button>
                          <button
                            onClick={() => { setChatModal(c); setUnreadMap(prev => ({ ...prev, [c._id]: 0 })); }}
                            className="relative text-[10px] px-2.5 py-1 rounded-lg bg-violet-50 text-violet-700 font-medium hover:bg-violet-100 dark:bg-violet-900/30 dark:text-violet-300 transition-colors flex items-center justify-center gap-1">
                            <MessageSquare size={9} /> Messages
                            {(unreadMap[c._id] || 0) > 0 && (
                              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[8px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center">
                                {unreadMap[c._id]}
                              </span>
                            )}
                          </button>
                          {(c.plan === "starter" || (c.plan === "pro" && !c.isTrialActive)) && (
                            <button onClick={() => setMetaModal(c)}
                              className={`text-[10px] px-2.5 py-1 rounded-lg font-medium transition-colors text-center border ${
                                (c.metaPhoneNumberId && c.metaAccessToken)
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800"
                                  : "border-[var(--border)] text-[var(--text-3)] hover:bg-[var(--surface-2)]"
                              }`}>
                              📱 Meta
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {planModal  && <PlanModal  client={planModal}  onClose={() => setPlanModal(null)}  onSaved={() => load(true)} />}
      {notesModal && <NotesModal client={notesModal} onClose={() => setNotesModal(null)} onSaved={() => load(true)} />}
      {metaModal  && <MetaModal  client={metaModal}  onClose={() => setMetaModal(null)}  onSaved={() => load(true)} />}
      {chatModal  && <ChatModal  client={chatModal}  socketRef={socketRef} onClose={() => setChatModal(null)} />}
      {trialModal   && <TrialModal  client={trialModal} onClose={() => setTrialModal(null)} onConfirm={confirmTrial} />}
      {reportModal  && <ReportModal sending={sendingReport} onClose={() => setReportModal(false)} onConfirm={handleSendReports} />}
    </div>
  );
}
