import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Crown, Check, Zap, AlertCircle, RefreshCw, Sparkles, Upload } from "lucide-react";
import { API, useAuth } from "../context/AuthContext";

const PLAN_META = [
  {
    key: "free", label: "Gratuit", price: 0, period: "",
    color: "#888", accent: "#aaa", btnBg: "bg-gray-100", btnText: "text-gray-400",
    disabled: true,
    defaultFeatures: [
      "150 messages / mois",
      "Prise de commandes via WhatsApp",
      "Catalogue produits texte",
      "Règles de réponses automatiques",
      "Signature WaziBot (non personnalisable)",
    ],
  },
  {
    key: "starter", label: "Starter", price: 14500, period: "/ mois",
    color: "#185FA5", accent: "#185FA5", btnBg: "bg-[#185FA5]", btnText: "text-white",
    defaultFeatures: [
      "2 000 messages / mois",
      "Page catalogue client partageable",
      "Vente en gros avec seuil de quantité",
      "Statut commande par WhatsApp",
      "Liens de paiement PayDunya",
      "Gestion et contact livreurs",
      "Votre propre numéro WhatsApp Business",
    ],
  },
  {
    key: "pro", label: "Pro", price: 24500, period: "/ mois",
    color: "#0a4d30", accent: "#25D366", btnBg: "bg-[#25D366]", btnText: "text-white",
    badge: "⭐ Le plus populaire",
    defaultFeatures: [
      "Messages illimités",
      "Tout le plan Starter inclus",
      "Mode promotion avec prix promo",
      "Notification automatique promo clients",
      "IA multi-modèles (Llama + GPT-4o)",
      "Statistiques avancées et rapports PDF",
      "Support prioritaire",
    ],
  },
];

// ─── Modal confirmation essai ─────────────────────────────────────────────────
function TrialConfirmModal({ onClose, onConfirm, loading }) {
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-[var(--surface)] rounded-2xl p-6 max-w-sm w-full shadow-xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="text-center mb-5">
          <div className="text-5xl mb-3">🎁</div>
          <h2 className="text-base font-bold text-[var(--text-1)]">Essai Pro — 7 jours gratuits</h2>
          <p className="text-xs text-[var(--text-3)] mt-2 leading-relaxed">
            Accédez à toutes les fonctionnalités Pro pendant 7 jours,<br/>
            sans engagement et sans carte bancaire.
          </p>
          <div className="mt-3 text-[11px] text-amber-700 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
            ⚠️ Offre <strong>unique</strong> — non renouvelable après expiration.
          </div>
        </div>
        <button
          onClick={onConfirm}
          disabled={loading}
          className="w-full py-2.5 rounded-xl bg-[#0a9e55] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50 transition-all mb-2 shadow-md shadow-emerald-600/20"
        >
          {loading
            ? <><div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"/> Activation…</>
            : "✨ Activer mon essai gratuit"
          }
        </button>
        <button
          onClick={onClose}
          className="w-full py-2 text-xs text-[var(--text-4)] hover:text-[var(--text-2)] transition-colors"
        >
          Annuler
        </button>
      </div>
    </div>
  );
}

// ─── Modal paiement par capture Wave/OM ──────────────────────────────────────
function ScreenshotPayModal({ plan, months, onClose, onSuccess }) {
  const [file,     setFile]     = useState(null);
  const [preview,  setPreview]  = useState(null);
  const [payInfo,  setPayInfo]  = useState(null);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState(null);
  const [done,     setDone]     = useState(null); // résultat succès
  const fileRef = useRef(null);

  const total    = plan.price * months;
  const isAnnual = months === 10;

  useEffect(() => {
    API.get("/subscription/payment-info")
      .then(r => setPayInfo(r.data))
      .catch(() => setPayInfo({}));
  }, []);

  const handleFile = (f) => {
    if (!f || !f.type.startsWith("image/")) return;
    setFile(f);
    setError(null);
    const reader = new FileReader();
    reader.onload = e => setPreview(e.target.result);
    reader.readAsDataURL(f);
  };

  const handleSubmit = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("screenshot", file);
      fd.append("plan", plan.key);
      fd.append("months", String(months));
      const r = await API.post("/subscription/pay-screenshot", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setDone(r.data);
      onSuccess(r.data);
    } catch (err) {
      setError(err.response?.data?.error || "Erreur lors de la vérification");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-[var(--surface)] rounded-2xl p-6 max-w-md w-full shadow-xl max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-[var(--text-1)]">Payer par Wave / Orange Money</h2>
          <button onClick={onClose} className="text-[var(--text-4)] hover:text-[var(--text-2)] text-xl leading-none w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[var(--surface-2)]">×</button>
        </div>

        {done ? (
          /* ── Vue succès ── */
          <div className="text-center py-4">
            <div className="text-5xl mb-3">🎉</div>
            <h3 className="text-base font-bold text-emerald-600 mb-1">Plan {done.planLabel} activé !</h3>
            <p className="text-xs text-[var(--text-3)] mb-4">
              Votre abonnement est actif jusqu'au{" "}
              <strong>{new Date(done.expires).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" })}</strong>.
            </p>
            <button
              onClick={onClose}
              className="px-6 py-2.5 rounded-xl bg-emerald-500 text-white text-sm font-semibold hover:brightness-110 transition-all"
            >
              Parfait, merci !
            </button>
          </div>
        ) : (
          <>
            {/* Montant */}
            <div className="bg-[var(--surface-2)] rounded-xl p-4 mb-4 text-center border border-[var(--border)]">
              <div className="text-xs text-[var(--text-3)] mb-0.5">
                Montant à payer — {plan.label}{isAnnual ? " Annuel" : ""}
              </div>
              <div className="text-2xl font-extrabold text-[var(--text-1)]">
                {total.toLocaleString("fr-FR")}{" "}
                <span className="text-sm font-normal text-[var(--text-3)]">CFA</span>
              </div>
            </div>

            {/* Numéros de paiement */}
            <div className="mb-4">
              <p className="text-xs font-semibold text-[var(--text-2)] mb-2">📲 Envoyez le paiement à :</p>
              {payInfo === null ? (
                <div className="text-xs text-center text-[var(--text-4)] py-2">Chargement…</div>
              ) : (
                <div className="space-y-2">
                  {payInfo.wave && (
                    <div className="flex items-center gap-3 p-3 rounded-xl bg-cyan-50 dark:bg-cyan-950/30 border border-cyan-200 dark:border-cyan-800">
                      <div className="w-8 h-8 rounded-full bg-[#00C3F7] flex items-center justify-center flex-shrink-0">
                        <span className="text-white text-[11px] font-bold">W</span>
                      </div>
                      <div>
                        <div className="text-[11px] text-[var(--text-3)]">Wave</div>
                        <div className="text-sm font-bold text-[var(--text-1)] font-mono">{payInfo.wave}</div>
                      </div>
                    </div>
                  )}
                  {payInfo.orangeMoney && (
                    <div className="flex items-center gap-3 p-3 rounded-xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800">
                      <div className="w-8 h-8 rounded-full bg-[#FF6600] flex items-center justify-center flex-shrink-0">
                        <span className="text-white text-[10px] font-bold">OM</span>
                      </div>
                      <div>
                        <div className="text-[11px] text-[var(--text-3)]">Orange Money</div>
                        <div className="text-sm font-bold text-[var(--text-1)] font-mono">{payInfo.orangeMoney}</div>
                      </div>
                    </div>
                  )}
                  {!payInfo.wave && !payInfo.orangeMoney && (
                    <div className="text-xs text-amber-700 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700 rounded-xl p-3">
                      ⚠️ Numéros non configurés. Contactez le support WaziBot.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Instructions */}
            <p className="text-[11px] text-[var(--text-3)] mb-3 leading-relaxed">
              Après avoir envoyé <strong className="text-[var(--text-2)]">{total.toLocaleString("fr-FR")} CFA</strong>,
              faites une capture d'écran de la confirmation de paiement, puis uploadez-la ci-dessous.
            </p>

            {/* Zone upload */}
            <div
              className="border-2 border-dashed border-[var(--border)] rounded-xl p-4 mb-4 cursor-pointer hover:border-[#185FA5] transition-colors text-center"
              onClick={() => fileRef.current?.click()}
              onDrop={e => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); }}
              onDragOver={e => e.preventDefault()}
            >
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={e => handleFile(e.target.files[0])}
              />
              {preview ? (
                <div>
                  <img src={preview} alt="Aperçu" className="max-h-36 mx-auto rounded-lg object-contain"/>
                  <p className="text-[11px] text-[var(--text-4)] mt-2">{file.name} — Cliquez pour changer</p>
                </div>
              ) : (
                <div className="py-2">
                  <Upload size={22} className="mx-auto mb-2 text-[var(--text-4)]"/>
                  <p className="text-xs text-[var(--text-3)]">Cliquez ou glissez votre capture ici</p>
                  <p className="text-[11px] text-[var(--text-4)] mt-0.5">PNG, JPG, WEBP — max 10 Mo</p>
                </div>
              )}
            </div>

            {/* Erreur */}
            {error && (
              <div className="mb-4 p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl text-xs text-red-600">
                ❌ {error}
              </div>
            )}

            {/* Submit */}
            <button
              onClick={handleSubmit}
              disabled={!file || loading}
              className="w-full py-2.5 rounded-xl bg-[#185FA5] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50 transition-all"
            >
              {loading
                ? <><div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"/> Vérification en cours…</>
                : "✅ Vérifier et activer le plan"
              }
            </button>
            <button onClick={onClose} className="w-full mt-2 py-2 text-xs text-[var(--text-4)] hover:text-[var(--text-2)] transition-colors">
              Annuler
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export default function Subscription() {
  const { user } = useAuth();
  const [me,          setMe]          = useState(user);
  const [loading,     setLoading]     = useState(null);
  const [refreshing,  setRefreshing]  = useState(false);
  const [dynFeatures, setDynFeatures] = useState(null);
  const [trialModal,   setTrialModal]   = useState(false);
  const [trialLoading, setTrialLoading] = useState(false);
  const [billing,      setBilling]      = useState("monthly"); // "monthly" | "annual"
  const [payModal,     setPayModal]     = useState(null); // { plan, months } | null

  const refresh = async () => {
    setRefreshing(true);
    try { const r = await API.get("/auth/me"); setMe(r.data); }
    finally { setRefreshing(false); }
  };

  const handleStartTrial = async () => {
    setTrialLoading(true);
    try {
      await API.post("/subscription/trial");
      toast.success("🎉 Essai Pro activé ! Profitez de 7 jours gratuits.", { duration: 5000 });
      setTrialModal(false);
      await refresh();
    } catch (err) {
      toast.error(err.response?.data?.error || "Erreur lors de l'activation de l'essai");
    } finally {
      setTrialLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    API.get("/subscription/features").then((r) => { if (r.data) setDynFeatures(r.data); }).catch(() => {});
  }, []);

  const PLANS = PLAN_META.map((p) => ({
    ...p,
    features: dynFeatures?.[p.key]?.map((f) => f.text) ?? p.defaultFeatures,
  }));

  const isAnnual = billing === "annual";
  const months   = isAnnual ? 10 : 1;

  const handleScreenshotSuccess = async (data) => {
    toast.success(`🎉 Plan ${data.planLabel} activé !`, { duration: 6000 });
    await refresh();
  };

  const handleSubscribe = async (planKey) => {
    setLoading(planKey);
    try {
      const r = await API.post("/subscription/checkout", { plan: planKey, months });
      if (r.data.mode === "test") {
        toast("🧪 Mode TEST — aucun vrai débit", { duration: 5000, style: { background: "#FFF9E6", color: "#7A6300" } });
      }
      window.open(r.data.paymentUrl, "_blank");
      toast.success("Page de paiement ouverte. Actualisez après le paiement.", { duration: 6000 });
    } catch (err) { toast.error(err.response?.data?.error || "Erreur"); }
    finally { setLoading(null); }
  };

  // Compte à rebours mis à jour chaque minute
  const [now, setNow] = useState(() => new Date());
  const timerRef = useRef(null);
  useEffect(() => {
    timerRef.current = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timerRef.current);
  }, []);

  const current       = me?.plan || "free";
  const isPlanExpired = me?.planExpiresAt && now > new Date(me.planExpiresAt);
  const trialEnd      = me?.trialEndsAt ? new Date(me.trialEndsAt) : null;
  const isTrial       = trialEnd && now < trialEnd;

  // Temps restant pour l'essai
  const trialMsLeft   = isTrial ? trialEnd - now : 0;
  const trialDays     = Math.floor(trialMsLeft / (1000 * 60 * 60 * 24));
  const trialHours    = Math.floor((trialMsLeft % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

  // Date d'expiration à afficher : trialEndsAt si essai actif, sinon planExpiresAt
  const expiryDate    = isTrial ? trialEnd : (me?.planExpiresAt ? new Date(me.planExpiresAt) : null);

  return (
    <div className="p-3 sm:p-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-6">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <Crown size={20} className="text-amber-500"/>
            <h1 className="text-xl font-bold text-[var(--text-1)] m-0">Abonnement WaziBot</h1>
          </div>
          <p className="text-xs text-[var(--text-3)]">Choisissez votre plan. Activation automatique après paiement.</p>
        </div>
        <button
          onClick={refresh}
          disabled={refreshing}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors"
        >
          <RefreshCw size={13} className={refreshing ? "animate-spin" : ""}/>
          Actualiser
        </button>
      </div>

      {/* Plan actuel */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 mb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-emerald-100 rounded-xl flex items-center justify-center">
            <Sparkles size={15} className="text-[#0a4d30]"/>
          </div>
          <div>
            <div className="text-xs text-[var(--text-3)]">Plan actuel</div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-sm font-bold text-[#0a4d30]">
                {PLANS.find((p) => p.key === current)?.label || "Gratuit"}
              </span>
              {isTrial && <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-medium">Essai en cours</span>}
              {isPlanExpired && <span className="text-[10px] bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-medium">⚠️ Expiré</span>}
            </div>
          </div>
        </div>
        <div className="text-right">
          {me?.plan !== "free" && expiryDate && (
            <div className="text-xs text-[var(--text-3)]">
              Expire le {expiryDate.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" })}
            </div>
          )}
          {isTrial && (
            <div className="text-xs font-semibold text-blue-600 mt-0.5">
              ⏱ {trialDays > 0 ? `${trialDays}j ` : ""}{trialHours}h restante{trialHours > 1 ? "s" : ""}
            </div>
          )}
          <div className={`text-xs mt-0.5 ${(me?.msgUsedThisMonth || 0) >= (me?.msgLimit || 150) && me?.plan !== "pro" ? "text-red-500 font-medium" : "text-[var(--text-4)]"}`}>
            {me?.msgUsedThisMonth || 0}{me?.plan !== "pro" ? ` / ${me?.msgLimit || 150}` : ""} messages ce mois
          </div>
        </div>
      </div>

      {/* Bannière test */}
      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 mb-6 text-xs text-amber-700">
        <AlertCircle size={14} className="shrink-0 mt-0.5 text-amber-500"/>
        <span>
          <strong>Mode TEST PayDunya actif</strong> — aucun vrai débit.
          Après paiement test, cliquez <strong>"Actualiser"</strong> pour voir votre nouveau plan.
        </span>
      </div>

      {/* Toggle Mensuel / Annuel */}
      <div className="flex items-center justify-center mb-5">
        <div className="flex items-center gap-1 p-1 bg-[var(--surface-2)] rounded-xl border border-[var(--border)]">
          <button
            onClick={() => setBilling("monthly")}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              isAnnual ? "text-[var(--text-3)] hover:text-[var(--text-2)]" : "bg-[var(--surface)] shadow-sm text-[var(--text-1)]"
            }`}
          >
            Mensuel
          </button>
          <button
            onClick={() => setBilling("annual")}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              isAnnual ? "bg-[var(--surface)] shadow-sm text-[var(--text-1)]" : "text-[var(--text-3)] hover:text-[var(--text-2)]"
            }`}
          >
            Annuel
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400">
              -2 mois offerts
            </span>
          </button>
        </div>
      </div>

      {/* Grille plans */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        {PLANS.map((plan) => {
          const isCurrent = current === plan.key && !isPlanExpired;
          const isLoad    = loading === plan.key;
          const isPopular = plan.key === "pro";

          return (
            <div
              key={plan.key}
              className={`relative bg-[var(--surface)] rounded-2xl border-2 p-5 transition-all duration-300 ${
                isCurrent
                  ? `border-[${plan.accent}] shadow-[0_0_0_3px_${plan.accent}22]`
                  : isPopular
                  ? "border-[#25D366] shadow-[0_8px_30px_rgba(37,211,102,0.15)]"
                  : "border-[var(--border)]"
              } ${!plan.disabled && !isCurrent ? "hover:-translate-y-1 hover:shadow-lg" : ""} card-hover`}
              style={{
                borderColor: isCurrent ? plan.accent : isPopular ? "#25D366" : undefined,
                boxShadow: isCurrent ? `0 0 0 3px ${plan.accent}22` : undefined,
              }}
            >
              {/* Badge populaire */}
              {plan.badge && (
                <div
                  className="absolute -top-3.5 left-1/2 -translate-x-1/2 text-[10px] font-bold px-3 py-1 rounded-full text-white whitespace-nowrap"
                  style={{ background: plan.color }}
                >
                  {plan.badge}
                </div>
              )}
              {/* Badge actif */}
              {isCurrent && (
                <div className="absolute -top-3.5 right-3 text-[10px] font-bold px-3 py-1 rounded-full bg-[#25D366] text-white">
                  ✓ Actif
                </div>
              )}

              {/* Nom + prix */}
              <div className="mb-4">
                <div className="text-sm font-bold mb-2" style={{ color: plan.color }}>{plan.label}</div>
                {plan.price === 0 ? (
                  <div>
                    <span className="text-3xl font-extrabold text-[var(--text-1)]">0</span>
                    <span className="text-xs text-[var(--text-3)] ml-1">CFA</span>
                  </div>
                ) : isAnnual ? (
                  <div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-extrabold text-[var(--text-1)]">{(plan.price * 10).toLocaleString("fr-FR")}</span>
                      <span className="text-xs text-[var(--text-3)]">CFA / an</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-4)] mt-0.5">
                      soit {plan.price.toLocaleString("fr-FR")} CFA / mois
                    </div>
                  </div>
                ) : (
                  <div>
                    <span className="text-3xl font-extrabold text-[var(--text-1)]">{plan.price.toLocaleString("fr-FR")}</span>
                    <span className="text-xs text-[var(--text-3)] ml-1">CFA{plan.period}</span>
                  </div>
                )}
              </div>

              {/* Features */}
              <div className="flex flex-col gap-2 mb-5">
                {plan.features.map((f) => (
                  <div key={f} className="flex items-start gap-2 text-[11px] text-[var(--text-2)]">
                    <Check size={12} className="shrink-0 mt-0.5" style={{ color: plan.color }}/>
                    {f}
                  </div>
                ))}
              </div>

              {/* CTA */}
              <button
                onClick={() => !isCurrent && !plan.disabled && handleSubscribe(plan.key)}
                disabled={isCurrent || plan.disabled || !!loading}
                className={`w-full py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                  isCurrent
                    ? "bg-emerald-50 cursor-default"
                    : plan.disabled
                    ? "bg-gray-100 text-gray-400 cursor-default"
                    : `${plan.btnBg} ${plan.btnText} hover:brightness-110 active:scale-[.97]`
                } ${!!loading && !isLoad ? "opacity-50" : ""}`}
                style={{ color: isCurrent ? plan.color : undefined }}
              >
                {isLoad ? (
                  <><div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"/> Chargement…</>
                ) : isCurrent ? "Plan actuel"
                  : plan.disabled ? "Plan gratuit"
                  : <><Zap size={13}/> Choisir {plan.label}</>
                }
              </button>

              {/* Bouton essai gratuit — Pro uniquement, une seule fois */}
              {plan.key === "pro" && !me?.trialUsed && !isTrial && !isCurrent && (
                <button
                  onClick={() => setTrialModal(true)}
                  disabled={!!loading}
                  className="w-full mt-2 py-1.5 text-[11px] font-medium text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 underline underline-offset-2 transition-colors disabled:opacity-40"
                >
                  🎁 Ou tester gratuitement 7 jours →
                </button>
              )}
              {plan.key === "pro" && me?.trialUsed && !isCurrent && (
                <p className="w-full mt-2 text-center text-[10px] text-[var(--text-4)]">
                  Essai gratuit déjà utilisé
                </p>
              )}

              {/* Bouton paiement Wave/OM — Starter et Pro, pas si plan actif */}
              {plan.key !== "free" && !isCurrent && (
                <button
                  onClick={() => setPayModal({ plan, months })}
                  disabled={!!loading}
                  className="w-full mt-2 py-2 rounded-xl border border-[var(--border)] text-xs font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)] flex items-center justify-center gap-1.5 transition-all disabled:opacity-40"
                >
                  💵 Payer par Wave / Orange Money
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Modal essai gratuit */}
      {trialModal && (
        <TrialConfirmModal
          loading={trialLoading}
          onClose={() => setTrialModal(false)}
          onConfirm={handleStartTrial}
        />
      )}

      {/* Modal paiement Wave/OM par capture */}
      {payModal && (
        <ScreenshotPayModal
          plan={payModal.plan}
          months={payModal.months}
          onClose={() => setPayModal(null)}
          onSuccess={handleScreenshotSuccess}
        />
      )}

    </div>
  );
}
