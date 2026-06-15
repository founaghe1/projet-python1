import { useState, useEffect, useRef } from "react";
import toast from "react-hot-toast";
import {
  Megaphone, Users, Send, Lock, AlertCircle, CheckCircle, Loader2,
  Target, Clock, ShoppingBag, Sparkles, Crown, UserCheck,
} from "lucide-react";
import { useAuth, API } from "../context/AuthContext";
import { useSocket } from "../hooks/useSocket";

// ─── Segment definitions ──────────────────────────────────────────────────────
const SEGMENTS = [
  {
    type:  "inactive",
    icon:  Clock,
    label: "Clients inactifs",
    desc:  "Relancez les clients qui n'ont pas commandé depuis un moment",
    param: { key: "days", label: "Inactifs depuis (jours)", numDefault: 30, min: 1, max: 365 },
  },
  {
    type:  "product",
    icon:  ShoppingBag,
    label: "Ont commandé un produit",
    desc:  "Ciblez les clients qui ont déjà acheté un article spécifique",
    param: { key: "product", label: "Nom du produit (partiel OK)", isText: true },
  },
  {
    type:  "new",
    icon:  Sparkles,
    label: "Nouveaux clients",
    desc:  "Accueillez les derniers clients ou offrez-leur une promo de bienvenue",
    param: { key: "days", label: "Inscrits depuis (jours)", numDefault: 7, min: 1, max: 90 },
  },
  {
    type:  "vip",
    icon:  Crown,
    label: "Clients VIP",
    desc:  "Récompensez vos meilleurs clients par commandes et montant dépensé",
    param: { key: "top", label: "Nombre de clients VIP", numDefault: 10, min: 1, max: 50 },
  },
];

// ─── Shared message composer (used by both tabs) ───────────────────────────────
function MessageComposer({ message, setMessage, placeholder }) {
  return (
    <div className="bg-[var(--surface)] rounded-2xl border border-[var(--border)] p-5 mb-3">
      <label className="block text-[11px] font-medium text-[var(--text-3)] mb-2 uppercase tracking-wide">
        VOTRE MESSAGE
      </label>
      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        maxLength={1000}
        rows={6}
        placeholder={placeholder}
        className="w-full px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-1)] text-sm resize-y outline-none focus:border-[#25D366] transition-colors font-[inherit] leading-relaxed"
      />
      <div className={`text-[11px] text-right mt-1.5 ${message.length > 900 ? "text-red-500" : "text-[var(--text-4)]"}`}>
        {message.length} / 1000 caractères
      </div>
      {message && (
        <div className="mt-3">
          <div className="text-[11px] font-medium text-[var(--text-3)] mb-1.5 uppercase tracking-wide">APERÇU</div>
          <div className="bg-[#ece5dd] rounded-xl p-3">
            <div className="bg-[#dcf8c6] rounded-xl rounded-br-sm px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap text-[#1a3c1a] max-w-[85%] ml-auto">
              {message}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Shared result/status cards ───────────────────────────────────────────────
function SendingCard() {
  return (
    <div className="mt-4 flex items-center gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-2xl">
      <Loader2 size={16} className="text-[#25D366] animate-spin shrink-0"/>
      <div>
        <div className="text-sm font-medium text-[#0a4d30]">Envoi en cours…</div>
        <div className="text-[11px] text-[var(--text-3)] mt-0.5">Peut prendre quelques minutes</div>
      </div>
    </div>
  );
}

function ResultCard({ result }) {
  return (
    <div className="mt-4 flex items-start gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-2xl">
      <CheckCircle size={16} className="text-[#25D366] shrink-0 mt-0.5"/>
      <div>
        <div className="text-sm font-semibold text-[#0a4d30] mb-1">Envoi terminé</div>
        <div className="text-xs text-[var(--text-2)]">
          ✅ {result.sent} envoyé{result.sent > 1 ? "s" : ""}
          {result.failed > 0 && <span className="text-red-500"> · ❌ {result.failed} échoué{result.failed > 1 ? "s" : ""}</span>}
          <span className="text-[var(--text-4)]"> / {result.total} total</span>
        </div>
      </div>
    </div>
  );
}

// ─── Standard Broadcast ────────────────────────────────────────────────────────
function StandardBroadcast({ broadcastLimit }) {
  const [message,     setMessage]     = useState("");
  const [clientCount, setClientCount] = useState(null);
  const [sending,     setSending]     = useState(false);
  const [result,      setResult]      = useState(null);
  const [confirm,     setConfirm]     = useState(false);

  useEffect(() => {
    API.get("/messages/broadcast-info")
      .then((r) => setClientCount(r.data.clientCount))
      .catch(() => setClientCount(0));
  }, []);

  useSocket({
    onBroadcastDone: (data) => {
      setSending(false);
      setResult(data);
      setMessage("");
      toast.success(`Broadcast terminé — ${data.sent} message${data.sent > 1 ? "s" : ""} envoyé${data.sent > 1 ? "s" : ""}`, { duration: 6000 });
    },
  });

  const handleSend = async () => {
    if (!message.trim()) return;
    setSending(true);
    setResult(null);
    setConfirm(false);
    try {
      await API.post("/messages/broadcast", { message: message.trim() });
    } catch (err) {
      setSending(false);
      toast.error(err.response?.data?.error || "Erreur lors de l'envoi");
    }
  };

  const canSend = message.trim().length > 0 && clientCount > 0 && !sending;

  return (
    <>
      <div className="card-hover bg-[var(--surface)] rounded-2xl border border-[var(--border)] p-4 mb-3 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
          <Users size={16} className="text-[#0a4d30]"/>
        </div>
        <div>
          <div className="text-sm font-semibold text-[var(--text-1)]">
            {clientCount === null ? "Chargement…" : `${clientCount} client${clientCount > 1 ? "s" : ""}`}
          </div>
          <div className="text-[11px] text-[var(--text-3)]">Top {broadcastLimit} meilleurs clients — classés par fidélité</div>
        </div>
        {clientCount !== null && (
          <div className="ml-auto flex items-center gap-1.5 bg-emerald-50 text-[#0a4d30] text-xs font-medium px-3 py-1.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] animate-pulse"/>
            Prêts
          </div>
        )}
      </div>

      <MessageComposer
        message={message}
        setMessage={setMessage}
        placeholder={"🎉 Promo spéciale ce week-end !\n\n-20% sur tous nos produits. Commandez maintenant sur WhatsApp 👇"}
      />

      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 mb-5">
        <AlertCircle size={14} className="text-amber-500 shrink-0 mt-0.5"/>
        <div className="text-[11px] text-amber-700 leading-relaxed">
          Les messages sont envoyés un par un avec un délai entre chaque. L'envoi peut prendre quelques minutes.
          Utilisez cette fonctionnalité avec modération pour éviter d'être signalé comme spam.
        </div>
      </div>

      {confirm ? (
        <div className="bg-[var(--surface)] border border-red-200 rounded-2xl p-5">
          <div className="text-sm font-semibold text-red-700 mb-3">
            ⚠️ Confirmer l'envoi à {clientCount} client{clientCount > 1 ? "s" : ""} ?
          </div>
          <div className="text-xs text-[var(--text-2)] mb-4 p-3 bg-[var(--surface-2)] rounded-xl whitespace-pre-wrap leading-relaxed">
            {message}
          </div>
          <div className="flex gap-2">
            <button onClick={handleSend} className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0a4d30] text-white text-sm font-medium hover:brightness-110 transition-all active:scale-[.97]">
              <Send size={13}/> Confirmer l'envoi
            </button>
            <button onClick={() => setConfirm(false)} className="px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors">
              Modifier
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => canSend && setConfirm(true)}
          disabled={!canSend}
          className={`flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold transition-all ${
            canSend
              ? "bg-gradient-to-r from-[#0a4d30] to-[#25D366] text-white shadow-[0_4px_14px_rgba(37,211,102,0.3)] hover:shadow-[0_6px_20px_rgba(37,211,102,0.4)] active:scale-[.97]"
              : "bg-[var(--border)] text-[var(--text-3)] cursor-not-allowed"
          }`}
        >
          <Send size={14}/>
          Envoyer à {clientCount || 0} client{clientCount > 1 ? "s" : ""}
        </button>
      )}

      {sending && <SendingCard />}
      {result   && <ResultCard result={result} />}
    </>
  );
}

// ─── Segmented Broadcast ───────────────────────────────────────────────────────
function SegmentedBroadcast() {
  const [selectedSeg, setSelectedSeg] = useState(null);
  const [paramValue,  setParamValue]  = useState("");
  const [segCount,    setSegCount]    = useState(null);
  const [message,     setMessage]     = useState("");
  const [sending,     setSending]     = useState(false);
  const [result,      setResult]      = useState(null);
  const [confirm,     setConfirm]     = useState(false);
  const debounceRef = useRef(null);

  useSocket({
    onBroadcastDone: (data) => {
      setSending(false);
      setResult(data);
      setMessage("");
      toast.success(`Broadcast terminé — ${data.sent} envoyé${data.sent > 1 ? "s" : ""}`, { duration: 6000 });
    },
  });

  useEffect(() => {
    if (!selectedSeg) { setSegCount(null); return; }
    const seg = SEGMENTS.find(s => s.type === selectedSeg);
    if (!seg) return;
    if (seg.param.isText && !paramValue.trim()) { setSegCount(null); return; }

    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const params = new URLSearchParams({ type: selectedSeg });
      if (seg.param.key === "product") params.set("product", paramValue.trim());
      else if (seg.param.key === "top")  params.set("top",  paramValue || seg.param.numDefault);
      else                               params.set("days", paramValue || seg.param.numDefault);

      try {
        const r = await API.get(`/messages/segment-info?${params}`);
        setSegCount(r.data.count);
      } catch { setSegCount(0); }
    }, 400);

    return () => clearTimeout(debounceRef.current);
  }, [selectedSeg, paramValue]);

  const handleSelectSeg = (type) => {
    const seg = SEGMENTS.find(s => s.type === type);
    setSelectedSeg(type);
    setParamValue(seg.param.isText ? "" : String(seg.param.numDefault));
    setSegCount(null);
    setResult(null);
    setConfirm(false);
  };

  const handleSend = async () => {
    if (!message.trim() || !selectedSeg) return;
    setSending(true);
    setResult(null);
    setConfirm(false);
    const seg = SEGMENTS.find(s => s.type === selectedSeg);
    const segment = { type: selectedSeg };
    if (seg.param.key === "product") segment.product = paramValue.trim();
    else if (seg.param.key === "top")  segment.top  = parseInt(paramValue) || seg.param.numDefault;
    else                               segment.days = parseInt(paramValue) || seg.param.numDefault;

    try {
      await API.post("/messages/broadcast-segmented", { message: message.trim(), segment });
    } catch (err) {
      setSending(false);
      toast.error(err.response?.data?.error || "Erreur lors de l'envoi");
    }
  };

  const canSend    = message.trim().length > 0 && segCount > 0 && !sending && !!selectedSeg;
  const activeSeg  = SEGMENTS.find(s => s.type === selectedSeg);

  return (
    <>
      {/* Segment cards */}
      <div className="grid grid-cols-2 gap-2 mb-4">
        {SEGMENTS.map((seg) => {
          const Icon   = seg.icon;
          const active = selectedSeg === seg.type;
          return (
            <button
              key={seg.type}
              onClick={() => handleSelectSeg(seg.type)}
              className={`text-left p-3.5 rounded-2xl border transition-all ${
                active
                  ? "border-[#25D366] bg-emerald-50"
                  : "border-[var(--border)] bg-[var(--surface)] hover:border-[#25D366]/40 hover:bg-[var(--surface-2)]"
              }`}
            >
              <div className="flex items-center gap-2 mb-1">
                <Icon size={13} className={active ? "text-[#0a4d30]" : "text-[var(--text-3)]"}/>
                <span className={`text-xs font-semibold ${active ? "text-[#0a4d30]" : "text-[var(--text-2)]"}`}>
                  {seg.label}
                </span>
              </div>
              <div className="text-[10px] text-[var(--text-4)] leading-snug">{seg.desc}</div>
            </button>
          );
        })}
      </div>

      {/* Param input + count */}
      {activeSeg && (
        <div className="bg-[var(--surface)] rounded-2xl border border-[var(--border)] p-4 mb-3">
          <label className="block text-[11px] font-medium text-[var(--text-3)] mb-1.5 uppercase tracking-wide">
            {activeSeg.param.label}
          </label>
          {activeSeg.param.isText ? (
            <input
              type="text"
              value={paramValue}
              onChange={e => { setParamValue(e.target.value); setSegCount(null); }}
              placeholder="ex : Chaussures"
              className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-1)] outline-none focus:border-[#25D366] transition-colors"
            />
          ) : (
            <input
              type="number"
              value={paramValue}
              onChange={e => { setParamValue(e.target.value); setSegCount(null); }}
              min={activeSeg.param.min}
              max={activeSeg.param.max}
              className="w-32 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-1)] outline-none focus:border-[#25D366] transition-colors"
            />
          )}
          {segCount !== null && (
            <div className="mt-2.5 flex items-center gap-2 text-xs text-[var(--text-2)]">
              <Users size={12} className="text-[#25D366]"/>
              {segCount === 0
                ? <span className="text-[var(--text-4)]">Aucun client dans ce segment</span>
                : <span><strong className="text-[#0a4d30]">{segCount}</strong> client{segCount > 1 ? "s" : ""} correspondent à ce segment</span>
              }
            </div>
          )}
        </div>
      )}

      <MessageComposer
        message={message}
        setMessage={setMessage}
        placeholder={"✨ Message pour ce segment…\n\nBonjour,\n\nVous nous manquez ! Revenez et profitez de -10% avec le code RETOUR 🎁"}
      />

      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 mb-5">
        <AlertCircle size={14} className="text-amber-500 shrink-0 mt-0.5"/>
        <div className="text-[11px] text-amber-700 leading-relaxed">
          Les messages sont envoyés un par un avec un délai entre chaque.
          Utilisez cette fonctionnalité avec modération pour éviter d'être signalé comme spam.
        </div>
      </div>

      {confirm ? (
        <div className="bg-[var(--surface)] border border-red-200 rounded-2xl p-5">
          <div className="text-sm font-semibold text-red-700 mb-3">
            ⚠️ Confirmer l'envoi à {segCount} client{segCount > 1 ? "s" : ""} — segment « {activeSeg?.label} » ?
          </div>
          <div className="text-xs text-[var(--text-2)] mb-4 p-3 bg-[var(--surface-2)] rounded-xl whitespace-pre-wrap leading-relaxed">
            {message}
          </div>
          <div className="flex gap-2">
            <button onClick={handleSend} className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0a4d30] text-white text-sm font-medium hover:brightness-110 transition-all active:scale-[.97]">
              <Send size={13}/> Confirmer l'envoi
            </button>
            <button onClick={() => setConfirm(false)} className="px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors">
              Modifier
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <button
            onClick={() => canSend && setConfirm(true)}
            disabled={!canSend}
            className={`flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold transition-all w-fit ${
              canSend
                ? "bg-gradient-to-r from-[#0a4d30] to-[#25D366] text-white shadow-[0_4px_14px_rgba(37,211,102,0.3)] hover:shadow-[0_6px_20px_rgba(37,211,102,0.4)] active:scale-[.97]"
                : "bg-[var(--border)] text-[var(--text-3)] cursor-not-allowed"
            }`}
          >
            <Send size={14}/>
            {segCount > 0
              ? `Envoyer à ${segCount} client${segCount > 1 ? "s" : ""}`
              : "Envoyer le broadcast"
            }
          </button>
          {!canSend && !sending && (
            <p className="text-[11px] text-[var(--text-4)] pl-1">
              {!selectedSeg
                ? "→ Sélectionnez un segment ci-dessus"
                : !message.trim()
                ? "→ Rédigez votre message"
                : segCount === null
                ? "→ Chargement du nombre de destinataires…"
                : segCount === 0
                ? "→ Aucun client dans ce segment"
                : null
              }
            </p>
          )}
        </div>
      )}

      {sending && <SendingCard />}
      {result   && <ResultCard result={result} />}
    </>
  );
}

// ─── Winback Tab ──────────────────────────────────────────────────────────────
function WinbackTab({ shopName }) {
  const [sending,  setSending]  = useState(false);
  const [result,   setResult]   = useState(null);
  const [confirm,  setConfirm]  = useState(false);

  useSocket({
    onWinbackDone: (data) => {
      setSending(false);
      setResult(data);
      toast.success(`Win-back — ${data.sent} message${data.sent !== 1 ? "s" : ""} envoyé${data.sent !== 1 ? "s" : ""}`, { duration: 6000 });
    },
  });

  const handleSend = async () => {
    setSending(true);
    setResult(null);
    setConfirm(false);
    try {
      await API.post("/messages/winback");
    } catch (err) {
      setSending(false);
      toast.error(err.response?.data?.error || "Erreur lors de l'envoi");
    }
  };

  return (
    <>
      {/* Règles */}
      <div className="grid grid-cols-3 gap-2 mb-4">
        {[
          { icon: Clock,     label: "Inactifs depuis", value: "21 à 60 jours" },
          { icon: UserCheck, label: "Cooldown client",  value: "14 jours min" },
          { icon: Users,     label: "Personnalisé",     value: "Prénom + durée" },
        ].map(({ icon: Icon, label, value }) => (
          <div key={label} className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-3 text-center">
            <Icon size={14} className="text-[#25D366] mx-auto mb-1"/>
            <div className="text-[10px] text-[var(--text-4)]">{label}</div>
            <div className="text-xs font-semibold text-[var(--text-1)]">{value}</div>
          </div>
        ))}
      </div>

      {/* Aperçu message */}
      <div className="bg-[var(--surface)] rounded-2xl border border-[var(--border)] p-5 mb-4">
        <div className="text-[11px] font-medium text-[var(--text-3)] mb-2 uppercase tracking-wide">APERÇU DU MESSAGE</div>
        <div className="bg-[#ece5dd] rounded-xl p-3">
          <div className="bg-[#dcf8c6] rounded-xl rounded-br-sm px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap text-[#1a3c1a] max-w-[90%] ml-auto">
            {`👋 Bonjour Ibrahim !\n\nÇa fait 25 jours qu'on ne vous a pas vu 😊\n\nVous nous manquez ! Revenez passer commande chez ${shopName || "votre boutique"}.\n\nRépondez à ce message pour commander 🛒\n\n_${shopName || "votre boutique"}_`}
          </div>
        </div>
        <p className="text-[10px] text-[var(--text-4)] mt-2">Le prénom et le nombre de jours sont personnalisés par client.</p>
      </div>

      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 mb-5">
        <AlertCircle size={14} className="text-amber-500 shrink-0 mt-0.5"/>
        <div className="text-[11px] text-amber-700 leading-relaxed">
          Seuls les clients n'ayant pas reçu de win-back dans les 14 derniers jours seront contactés.
          Un délai de 500ms est appliqué entre chaque envoi.
        </div>
      </div>

      {confirm ? (
        <div className="bg-[var(--surface)] border border-red-200 rounded-2xl p-5">
          <div className="text-sm font-semibold text-red-700 mb-2">⚠️ Lancer la relance clients inactifs ?</div>
          <p className="text-xs text-[var(--text-3)] mb-4">Un message personnalisé sera envoyé à tous les clients inactifs (21-60 jours) de votre boutique, dans la limite du cooldown 14 jours.</p>
          <div className="flex gap-2">
            <button onClick={handleSend} className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0a4d30] text-white text-sm font-medium hover:brightness-110 transition-all active:scale-[.97]">
              <UserCheck size={13}/> Lancer la relance
            </button>
            <button onClick={() => setConfirm(false)} className="px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors">
              Annuler
            </button>
          </div>
        </div>
      ) : !sending && !result && (
        <button
          onClick={() => setConfirm(true)}
          className="flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold bg-gradient-to-r from-[#0a4d30] to-[#25D366] text-white shadow-[0_4px_14px_rgba(37,211,102,0.3)] hover:shadow-[0_6px_20px_rgba(37,211,102,0.4)] active:scale-[.97] transition-all"
        >
          <UserCheck size={14}/> Lancer la relance
        </button>
      )}

      {sending && <SendingCard />}
      {result && (
        <div className="mt-4 flex items-start gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-2xl">
          <CheckCircle size={16} className="text-[#25D366] shrink-0 mt-0.5"/>
          <div>
            <div className="text-sm font-semibold text-[#0a4d30] mb-1">Relance terminée</div>
            <div className="text-xs text-[var(--text-2)]">
              ✅ {result.sent} envoyé{result.sent !== 1 ? "s" : ""}
              {result.skipped > 0 && <span className="text-[var(--text-4)]"> · ⏭ {result.skipped} ignoré{result.skipped !== 1 ? "s" : ""} (cooldown)</span>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── Main export ───────────────────────────────────────────────────────────────
export default function Broadcast() {
  const { user } = useAuth();
  const plan           = user?.plan;
  const isTrialActive  = user?.trialEndsAt ? Date.now() < new Date(user.trialEndsAt).getTime() : false;
  const canBroadcast   = plan === "starter" || plan === "pro";
  const isPro          = plan === "pro" && !isTrialActive;
  const broadcastLimit = isPro ? 30 : 15;

  const [tab, setTab] = useState("standard");

  if (!canBroadcast) {
    return (
      <div className="p-10 max-w-md">
        <div className="bg-[var(--surface)] rounded-2xl border border-[var(--border)] p-8 text-center shadow-sm">
          <div className="w-14 h-14 bg-[var(--surface-2)] rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Lock size={24} className="text-[var(--text-4)]"/>
          </div>
          <h2 className="text-base font-semibold text-[var(--text-1)] mb-2">Messages groupés — Starter & Pro</h2>
          <p className="text-sm text-[var(--text-3)] mb-6 leading-relaxed">
            Envoyez une annonce ou promo à vos meilleurs clients WhatsApp en un seul clic.<br/>
            <strong>Starter</strong> : 15 meilleurs clients · <strong>Pro</strong> : 30 meilleurs clients
          </p>
          <button
            onClick={() => window.location.href = "/subscription"}
            className="px-5 py-2.5 rounded-xl bg-[#0a4d30] text-white text-sm font-medium hover:brightness-110 transition-all active:scale-[.97]"
          >
            Passer à Starter
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      {/* Header */}
      <div className="mb-5">
        <h1 className="text-lg font-semibold text-[var(--text-1)] m-0 flex items-center gap-2">
          <Megaphone size={16} className="text-[#25D366]"/> Messages groupés
        </h1>
        <p className="text-xs text-[var(--text-3)] mt-1">
          Annonces, promotions, nouveautés — atteignez vos clients directement sur WhatsApp
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-[var(--surface-2)] rounded-xl p-1 mb-5">
        {[
          { id: "standard",  label: "Standard",  icon: Users,      proOnly: false },
          { id: "segmented", label: "Ciblé",     icon: Target,     proOnly: true  },
          { id: "winback",   label: "Win-back",  icon: UserCheck,  proOnly: true  },
        ].map(({ id, label, icon: Icon, proOnly }) => {
          const locked  = proOnly && !isPro;
          const active  = tab === id;
          return (
            <button
              key={id}
              onClick={() => !locked && setTab(id)}
              disabled={locked}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-all ${
                active  ? "bg-[var(--surface)] text-[var(--text-1)] shadow-sm"
                : locked ? "text-[var(--text-4)] cursor-not-allowed"
                         : "text-[var(--text-3)] hover:text-[var(--text-2)]"
              }`}
            >
              <Icon size={12}/> {label}
              {proOnly && (isPro
                ? <span className="bg-emerald-100 text-[#0a4d30] text-[10px] px-1.5 py-0.5 rounded-full font-semibold">Pro</span>
                : <span className="bg-[var(--border)] text-[var(--text-4)] text-[10px] px-1.5 py-0.5 rounded-full font-semibold flex items-center gap-0.5"><Lock size={8}/> Pro</span>
              )}
            </button>
          );
        })}
      </div>

      {tab === "standard" && <StandardBroadcast broadcastLimit={broadcastLimit} />}
      {tab === "segmented" && <SegmentedBroadcast />}
      {tab === "winback"   && <WinbackTab shopName={user?.shopName} />}
    </div>
  );
}
