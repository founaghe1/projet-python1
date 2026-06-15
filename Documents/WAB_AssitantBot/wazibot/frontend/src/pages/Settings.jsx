import { useState, useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { Settings as SettingsIcon, User, CreditCard, Copy, Check, MessageCircle, QrCode, Download, X, Smartphone, CheckCircle, AlertCircle, Eye, EyeOff, Save, Truck, Plus, Trash2, Pencil, Brain, Lock } from "lucide-react";
import { useAuth, API } from "../context/AuthContext";
import QRCodeLib from "qrcode";
import { drawIconOnQR } from "../utils/qrIcon";

// ─── QR Modal typé ────────────────────────────────────────────────────────────
const WAZIBOT_COLOR    = "#0a4d30";
const WAZIBOT_GRADIENT = "linear-gradient(135deg,#0a4d30 0%,#16803c 100%)";

const QR_TYPES = {
  whatsapp: {
    label:    "Boutique WhatsApp",
    sublabel: "Scannez pour commander via WhatsApp",
    emoji:    "💬",
    qrColor:  WAZIBOT_COLOR,
    gradient: WAZIBOT_GRADIENT,
    filename: "qr-boutique-whatsapp",
  },
  catalogue: {
    label:    "Catalogue Produits",
    sublabel: "Scannez pour parcourir nos produits",
    emoji:    "🛍️",
    qrColor:  WAZIBOT_COLOR,
    gradient: WAZIBOT_GRADIENT,
    filename: "qr-catalogue",
  },
  livreur: {
    label:    "Espace Livreur",
    sublabel: "Réservé aux livreurs · accès PIN requis",
    emoji:    "🚚",
    qrColor:  WAZIBOT_COLOR,
    gradient: WAZIBOT_GRADIENT,
    filename: "qr-livreur",
  },
};

function QRModal({ url, type = "whatsapp", shopName = "", onClose }) {
  const canvasRef = useRef(null);
  const cfg = QR_TYPES[type] || QR_TYPES.whatsapp;

  useEffect(() => {
    if (!canvasRef.current) return;
    QRCodeLib.toCanvas(canvasRef.current, url, {
      width: 220, margin: 2,
      errorCorrectionLevel: "H",
      color: { dark: cfg.qrColor, light: "#ffffff" },
    }).then(() => drawIconOnQR(canvasRef.current, type, cfg.qrColor));
  }, [url, cfg.qrColor, type]);

  const handleDownload = () => {
    const link = document.createElement("a");
    link.download = `${cfg.filename}${shopName ? `-${shopName}` : ""}.png`;
    link.href = canvasRef.current.toDataURL("image/png");
    link.click();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[1000] p-4" onClick={onClose}>
      <div className="bg-[var(--surface)] rounded-2xl overflow-hidden shadow-[0_8px_40px_rgba(0,0,0,0.22)] w-full max-w-[300px]" onClick={(e) => e.stopPropagation()}>

        {/* Header coloré */}
        <div style={{ background: cfg.gradient }} className="relative px-6 pt-5 pb-7 flex flex-col items-center gap-1 text-center">
          <button onClick={onClose} className="absolute top-3 right-3 w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white text-base leading-none transition-colors">×</button>
          <span className="text-4xl mb-1 drop-shadow">{cfg.emoji}</span>
          <div className="text-white font-bold text-sm tracking-wide">{cfg.label}</div>
          {shopName && <div className="text-white/70 text-[11px] mt-0.5">{shopName}</div>}
        </div>

        {/* QR + actions */}
        <div className="px-7 py-5 flex flex-col items-center gap-3 -mt-4">
          <div className="bg-white rounded-2xl p-2 shadow-lg border border-[var(--border)]">
            <canvas ref={canvasRef} className="rounded-xl block"/>
          </div>
          <p className="text-[11px] text-[var(--text-3)] text-center">{cfg.sublabel}</p>
          <div className="text-[10px] text-[var(--text-4)] text-center break-all max-w-[240px]">{url}</div>
          <div className="flex gap-2 w-full pt-1">
            <button
              onClick={handleDownload}
              style={{ background: cfg.gradient }}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-white text-sm font-semibold hover:brightness-110 transition-all active:scale-[.97]"
            >
              <Download size={14}/> Télécharger
            </button>
            <button
              onClick={() => { navigator.clipboard.writeText(url); toast.success("Lien copié !"); }}
              className="px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors"
            >
              Copier
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Section wrapper ──────────────────────────────────────────────────────────
function Section({ title, children }) {
  return (
    <div className="bg-[var(--surface)] rounded-2xl border border-[var(--border)] p-5 mb-4">
      <div className="text-xs font-semibold text-[var(--text-1)] uppercase tracking-wide pb-3 mb-4 border-b border-[var(--border-soft)]">
        {title}
      </div>
      {children}
    </div>
  );
}

// ─── Field wrapper ────────────────────────────────────────────────────────────
function Field({ label, children }) {
  return (
    <div className="mb-3">
      <label className="block text-[11px] font-medium text-[var(--text-3)] mb-1.5 uppercase tracking-wide">{label}</label>
      {children}
    </div>
  );
}

const inputCls = "w-full px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-1)] text-sm outline-none focus:border-[#25D366] transition-colors font-[inherit]";

const PLAN_CFG = {
  free:    { label: "Plan Gratuit",  color: "text-gray-500",    limit: null },
  starter: { label: "Plan Starter", color: "text-[#185FA5]",   limit: "2 000 messages/mois" },
  pro:     { label: "Plan Pro",     color: "text-[#25D366]",   limit: "Illimité" },
};

export default function Settings() {
  const { user } = useAuth();
  const [form, setForm] = useState({
    shopName:         user?.shopName         || "",
    ownerName:        user?.ownerName        || "",
    phone:            user?.phone            || "",
    city:             user?.city             || "",
    wavePhone:        user?.wavePhone        || "",
    orangeMoneyPhone: user?.orangeMoneyPhone || "",
  });
  const [metaForm,    setMetaForm]    = useState({ phoneNumberId: user?.metaPhoneNumberId || "", accessToken: "" });
  const [showToken,   setShowToken]   = useState(false);
  const [savingMeta,  setSavingMeta]  = useState(false);
  const [hasMetaConf, setHasMetaConf] = useState(user?.hasMetaConfig || false);
  const [saving,      setSaving]      = useState(false);
  const [copied,       setCopied]       = useState(null);
  const [shopLink,     setShopLink]     = useState(null);
  const [showWaQR,     setShowWaQR]     = useState(false);
  const [showLivQR,    setShowLivQR]    = useState(false);
  // Livreurs
  const [livreurs,     setLivreurs]     = useState(user?.livreurs || []);
  const [livForm,      setLivForm]      = useState({ name: "", phone: "", pin: "" });
  const [editId,       setEditId]       = useState(null);
  const [savingLiv,    setSavingLiv]    = useState(false);

  // Paramètres IA (Pro)
  const [aiCfg,    setAiCfg]    = useState({ model: "auto", temperature: 0.4, tone: "chaleureux" });
  const [savingAi, setSavingAi] = useState(false);

  useEffect(() => {
    API.get("/auth/shop-link").then((r) => setShopLink(r.data)).catch(() => {});
    if (user?.plan === "pro") {
      API.get("/auth/ai-settings").then((r) => { if (r.data) setAiCfg(s => ({ ...s, ...r.data })); }).catch(() => {});
    }
  }, [user?.plan]);

  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    try { await API.patch("/auth/me", form); toast.success("Paramètres enregistrés !"); }
    catch { toast.error("Erreur lors de la sauvegarde"); }
    finally { setSaving(false); }
  };

  const saveMeta = async () => {
    if (!metaForm.phoneNumberId.trim()) return toast.error("Phone Number ID requis");
    setSavingMeta(true);
    try {
      const payload = { metaPhoneNumberId: metaForm.phoneNumberId.trim() };
      if (metaForm.accessToken.trim()) payload.metaAccessToken = metaForm.accessToken.trim();
      const r = await API.patch("/auth/me", payload);
      setHasMetaConf(r.data.hasMetaConfig);
      setMetaForm((f) => ({ ...f, accessToken: "" }));
      toast.success("Configuration WhatsApp Business enregistrée ✅");
    } catch { toast.error("Erreur lors de la sauvegarde"); }
    finally { setSavingMeta(false); }
  };

  const copyToClipboard = (text, key) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 2000);
      toast.success("Copié !", { duration: 1500 });
    });
  };

  const saveAi = async () => {
    setSavingAi(true);
    try {
      await API.put("/auth/ai-settings", aiCfg);
      toast.success("Paramètres IA enregistrés ✅");
    } catch { toast.error("Erreur lors de la sauvegarde"); }
    finally { setSavingAi(false); }
  };

  const plan = PLAN_CFG[user?.plan] || PLAN_CFG.free;

  return (
    <div className="p-3 sm:p-6 max-w-2xl mx-auto">
      {showWaQR && shopLink?.waLink && (user?.plan === "pro" || user?.plan === "starter") && (
        <QRModal url={shopLink.waLink} type="whatsapp" shopName={user?.shopName} onClose={() => setShowWaQR(false)}/>
      )}
      {showLivQR && shopLink?.shopCode && (user?.plan === "pro" || user?.plan === "starter") && (
        <QRModal
          url={`${window.__PUBLIC_URL__ || window.location.origin}/livreur/${shopLink.shopCode}`}
          type="livreur"
          shopName={user?.shopName}
          onClose={() => setShowLivQR(false)}
        />
      )}

      {/* Header */}
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-[var(--text-1)] m-0 flex items-center gap-2">
          <SettingsIcon size={16} className="text-[var(--text-3)]"/> Paramètres
        </h1>
        <p className="text-xs text-[var(--text-3)] mt-1">Boutique · WhatsApp · Paiements · IA · Livreurs</p>
      </div>

      {/* Plan */}
      <Section title={<span className="flex items-center gap-2">Mon plan</span>}>
        <div className="flex items-center justify-between p-3.5 bg-[var(--surface-2)] rounded-xl">
          <div>
            <div className={`text-sm font-semibold ${plan.color}`}>{plan.label}</div>
            <div className="text-xs text-[var(--text-3)] mt-0.5">
              {plan.limit || `${user?.msgLimit || 150} messages/mois`}
            </div>
            {user?.plan !== "pro" && (
              <div className={`text-[11px] mt-1 ${(user?.msgUsedThisMonth || 0) >= (user?.msgLimit || 150) ? "text-red-500" : "text-[var(--text-4)]"}`}>
                {user?.msgUsedThisMonth || 0} / {user?.msgLimit || 150} messages utilisés
              </div>
            )}
          </div>
          {user?.plan !== "pro" && (
            <button
              onClick={() => window.location.href = "/subscription"}
              className="px-4 py-2 rounded-xl bg-[#0a4d30] text-white text-xs font-medium hover:brightness-110 transition-all active:scale-[.97]"
            >
              Passer à Pro
            </button>
          )}
        </div>
      </Section>

      {/* Lien WhatsApp boutique */}
      <Section title={<span className="flex items-center gap-2"><MessageCircle size={12}/>Lien WhatsApp de votre boutique</span>}>
        {shopLink ? (
          <>
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 mb-4 text-xs text-[#085041] leading-relaxed">
              <div className="font-semibold mb-1">📱 Comment ça marche ?</div>
              Partagez ce lien avec vos clients. En cliquant dessus, WhatsApp s'ouvre avec votre code boutique.
              Le bot reconnaît automatiquement votre boutique.
            </div>

            {/* Code boutique */}
            <div className="mb-4">
              <div className="text-[11px] font-medium text-[var(--text-3)] mb-2 uppercase tracking-wide">CODE BOUTIQUE</div>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-lg font-bold tracking-[4px] text-[#0a4d30] text-center">
                  {shopLink.shopCode}
                </code>
                <button
                  onClick={() => copyToClipboard(shopLink.shopCode, "code")}
                  className="flex items-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-[var(--surface)] text-xs font-medium text-[#0a4d30] hover:bg-emerald-50 transition-colors whitespace-nowrap"
                >
                  {copied === "code" ? <><Check size={12} className="text-[#25D366]"/><span className="hidden sm:inline"> Copié !</span></> : <><Copy size={12}/><span className="hidden sm:inline"> Copier</span></>}
                </button>
              </div>
              <div className="text-[11px] text-[var(--text-4)] mt-2">
                Vos clients l'envoient en WhatsApp : <code className="bg-[var(--surface-2)] border border-[var(--border)] px-1.5 py-0.5 rounded text-[11px]">{shopLink.startMessage}</code>
              </div>
            </div>

            {/* Deep link */}
            {shopLink.waLink && (
              <div>
                <div className="text-[11px] font-medium text-[var(--text-3)] mb-2 uppercase tracking-wide">LIEN WHATSAPP (à partager)</div>
                <div className="flex items-center gap-2 mb-3">
                  <code className="flex-1 text-[11px] bg-[var(--surface-2)] px-3 py-2.5 rounded-xl border border-[var(--border)] break-all leading-relaxed text-[var(--text-1)]">
                    {shopLink.waLink}
                  </code>
                  <button
                    onClick={() => copyToClipboard(shopLink.waLink, "walink")}
                    className="flex items-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-[var(--surface)] text-xs font-medium text-[#0a4d30] hover:bg-emerald-50 transition-colors whitespace-nowrap"
                  >
                    {copied === "walink" ? <><Check size={12} className="text-[#25D366]"/><span className="hidden sm:inline"> Copié !</span></> : <><Copy size={12}/><span className="hidden sm:inline"> Copier</span></>}
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2">
                  <a
                    href={shopLink.waLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#25D366] text-white text-xs font-medium hover:brightness-105 transition-all"
                  >
                    <MessageCircle size={12}/> Tester le lien
                  </a>
                  {(user?.plan === "pro" || user?.plan === "starter") ? (
                    <button
                      onClick={() => setShowWaQR(true)}
                      className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#25D366] bg-[var(--surface)] text-[#0a4d30] text-xs font-medium hover:bg-emerald-50 transition-colors"
                    >
                      <QrCode size={12}/> Générer QR Code
                    </button>
                  ) : (
                    <button
                      onClick={() => { window.location.href = "/subscription"; }}
                      className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-900/40 bg-blue-50 dark:bg-blue-900/10 text-blue-500 dark:text-blue-400 text-xs font-medium hover:bg-blue-100 transition-colors"
                      title="Disponible à partir du plan Starter"
                    >
                      <Lock size={12}/> QR Code
                      <span className="text-[9px] font-bold bg-blue-100 dark:bg-blue-900/30 px-1.5 py-0.5 rounded ml-0.5">STARTER</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {!shopLink.waLink && (
              <div className="text-xs text-amber-700 bg-amber-50 rounded-xl p-3 border border-amber-200">
                ⚠️ Configurez <code className="bg-amber-100 px-1 rounded">WHATSAPP_DISPLAY_NUMBER</code> dans <code className="bg-amber-100 px-1 rounded">backend/.env</code> pour générer le lien.
              </div>
            )}
          </>
        ) : (
          <div className="text-xs text-[var(--text-4)] flex items-center gap-2">
            <div className="w-3.5 h-3.5 border-2 border-[var(--border)] border-t-[var(--text-3)] rounded-full animate-spin"/>
            Chargement du lien…
          </div>
        )}
      </Section>

      {/* Profil boutique */}
      <Section title={<span className="flex items-center gap-2"><User size={12}/>Profil boutique</span>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="NOM DE LA BOUTIQUE">
            <input className={inputCls} value={form.shopName} onChange={(e) => upd("shopName", e.target.value)}/>
          </Field>
          <Field label="VOTRE NOM">
            <input className={inputCls} value={form.ownerName} onChange={(e) => upd("ownerName", e.target.value)}/>
          </Field>
          <Field label="TÉLÉPHONE">
            <input className={inputCls} value={form.phone} onChange={(e) => upd("phone", e.target.value)} placeholder="+221 77 000 00 00"/>
          </Field>
          <Field label="VILLE">
            <input className={inputCls} value={form.city} onChange={(e) => upd("city", e.target.value)}/>
          </Field>
        </div>
      </Section>

      {/* WhatsApp Business */}
      {(user?.plan === "pro" || user?.plan === "starter") && (
        <Section title={<span className="flex items-center gap-2"><Smartphone size={12}/>Mon numéro WhatsApp Business</span>}>
          <div className={`flex items-center gap-2.5 p-3 rounded-xl mb-4 ${hasMetaConf ? "bg-emerald-50 border border-emerald-200" : "bg-amber-50 border border-amber-200"}`}>
            {hasMetaConf
              ? <><CheckCircle size={14} className="text-[#25D366] shrink-0"/><span className="text-xs text-[#085041] font-medium">Votre numéro WhatsApp Business est configuré.</span></>
              : <><AlertCircle size={14} className="text-amber-500 shrink-0"/><span className="text-xs text-amber-700">Pas encore configuré — les messages partent depuis le numéro partagé WaziBot.</span></>
            }
          </div>

          <div className="text-xs text-[var(--text-2)] leading-relaxed bg-[var(--surface-2)] rounded-xl p-3.5 mb-4">
            <strong>Comment l'obtenir ?</strong><br/>
            1. Connectez-vous à <strong>Meta Business Manager</strong> → WhatsApp → Paramètres du compte.<br/>
            2. Copiez le <strong>Phone Number ID</strong>.<br/>
            3. Générez un <strong>token permanent</strong> dans Paramètres → Accès système.
          </div>

          <Field label="PHONE NUMBER ID (Meta Business Manager)">
            <input
              className={inputCls}
              value={metaForm.phoneNumberId}
              onChange={(e) => setMetaForm((f) => ({ ...f, phoneNumberId: e.target.value }))}
              placeholder="Ex : 123456789012345"
            />
          </Field>

          <Field label={`ACCESS TOKEN${hasMetaConf ? " (laisser vide pour conserver l'actuel)" : ""}`}>
            <div className="relative">
              <input
                className={`${inputCls} pr-10`}
                type={showToken ? "text" : "password"}
                value={metaForm.accessToken}
                onChange={(e) => setMetaForm((f) => ({ ...f, accessToken: e.target.value }))}
                placeholder={hasMetaConf ? "••••••• (déjà configuré)" : "EAAxxxxxxxxxxxxxxxxx…"}
                autoComplete="new-password"
              />
              <button
                onClick={() => setShowToken((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-4)] hover:text-[var(--text-2)] transition-colors"
              >
                {showToken ? <EyeOff size={14}/> : <Eye size={14}/>}
              </button>
            </div>
          </Field>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
            <button
              onClick={saveMeta}
              disabled={savingMeta}
              className="flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#25D366] text-white text-sm font-medium disabled:bg-gray-300 hover:brightness-105 transition-all active:scale-[.97]"
            >
              <Save size={13}/>{savingMeta ? "Enregistrement…" : "Enregistrer la config WhatsApp"}
            </button>
            {hasMetaConf && (
              <span className="flex items-center gap-1.5 text-xs text-[#25D366]">
                <CheckCircle size={11}/> Actif
              </span>
            )}
          </div>
          <p className="text-[11px] text-[var(--text-4)] mt-2.5">
            ⚠️ Le token n'est jamais affiché après enregistrement pour des raisons de sécurité.
          </p>
        </Section>
      )}

      {/* Paiements mobiles */}
      <Section title={<span className="flex items-center gap-2"><CreditCard size={12}/>Paiements mobiles</span>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="NUMÉRO WAVE">
            <input className={inputCls} value={form.wavePhone} onChange={(e) => upd("wavePhone", e.target.value)} placeholder="+221 77 000 00 00"/>
          </Field>
          <Field label="NUMÉRO ORANGE MONEY">
            <input className={inputCls} value={form.orangeMoneyPhone} onChange={(e) => upd("orangeMoneyPhone", e.target.value)} placeholder="+221 77 000 00 00"/>
          </Field>
        </div>
      </Section>

      {/* Espace livreur — Free (cadenas) · Starter (1) · Pro (3) */}
      {user?.plan === "free" ? (
        <Section title={<span className="flex items-center gap-1.5">🛵 Espace livreur</span>}>
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center">
              <Lock size={16} className="text-blue-400"/>
            </div>
            <div>
              <div className="flex items-center justify-center gap-2 mb-1">
                <p className="text-sm font-semibold text-[var(--text-2)]">Gestion des livreurs</p>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300">STARTER</span>
              </div>
              <p className="text-[11px] text-[var(--text-4)] mt-1 leading-relaxed max-w-xs mx-auto">
                Ajoutez vos livreurs (1 avec Starter, 3 avec Pro). Chacun se connecte avec son PIN personnel sans créer de compte.
              </p>
            </div>
            <button
              onClick={() => { window.location.href = "/subscription"; }}
              className="px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors"
            >
              Passer à Starter
            </button>
          </div>
        </Section>
      ) : (() => {
        const maxLiv   = user.plan === "pro" ? 3 : 1;
        const baseUrl  = window.__PUBLIC_URL__ || window.location.origin;
        const livLink  = shopLink?.shopCode ? `${baseUrl}/livreur/${shopLink.shopCode}` : null;

        const saveLivreur = async () => {
          if (!livForm.name.trim())            return toast.error("Nom requis");
          if (!/^\d{4}$/.test(livForm.pin))    return toast.error("PIN : 4 chiffres");
          setSavingLiv(true);
          try {
            if (editId) {
              const r = await API.patch(`/auth/livreurs/${editId}`, livForm);
              setLivreurs(r.data.livreurs);
              toast.success("Livreur mis à jour !");
            } else {
              const r = await API.post("/auth/livreurs", livForm);
              setLivreurs(r.data.livreurs);
              toast.success("Livreur ajouté !");
            }
            setLivForm({ name: "", phone: "", pin: "" });
            setEditId(null);
          } catch (err) {
            toast.error(err.response?.data?.error || "Erreur");
          } finally { setSavingLiv(false); }
        };

        const deleteLivreur = async (id) => {
          try {
            const r = await API.delete(`/auth/livreurs/${id}`);
            setLivreurs(r.data.livreurs);
            toast.success("Livreur supprimé");
          } catch { toast.error("Erreur"); }
        };

        const startEdit = (l) => {
          setEditId(l._id);
          setLivForm({ name: l.name, phone: l.phone || "", pin: l.pin });
        };

        return (
          <Section title={<span className="flex items-center gap-1.5">🛵 Espace livreur</span>}>
            {/* Compteur plan */}
            <div className="flex items-center justify-between mb-4">
              <p className="text-xs text-[var(--text-3)] leading-relaxed">
                Chaque livreur se connecte avec son PIN — sans créer de compte.
              </p>
              <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${livreurs.length >= maxLiv ? "bg-red-50 text-red-500" : "bg-emerald-50 text-[#0a4d30]"}`}>
                {livreurs.length}/{maxLiv} livreur{maxLiv > 1 ? "s" : ""}
              </span>
            </div>

            {/* Liste livreurs */}
            {livreurs.length > 0 && (
              <div className="flex flex-col gap-2 mb-4">
                {livreurs.map((l) => (
                  <div key={l._id} className="flex items-center gap-3 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                    <div className="w-8 h-8 rounded-xl bg-[#0a4d30]/10 flex items-center justify-center text-[#0a4d30] font-bold text-sm shrink-0">
                      {l.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-1)] truncate">{l.name}</div>
                      <div className="text-[11px] text-[var(--text-3)]">
                        {l.phone && <span className="mr-2">📞 {l.phone}</span>}
                        <span>PIN : {"•".repeat(4)}</span>
                      </div>
                    </div>
                    {livLink && (
                      <button
                        onClick={() => copyToClipboard(`${livLink}`, `lv-${l._id}`)}
                        className="p-1.5 rounded-lg text-[var(--text-3)] hover:text-[#0a4d30] hover:bg-emerald-50 transition-colors"
                        title="Copier le lien"
                      >
                        {copied === `lv-${l._id}` ? <Check size={13} className="text-[#25D366]"/> : <Copy size={13}/>}
                      </button>
                    )}
                    <button onClick={() => startEdit(l)} className="p-1.5 rounded-lg text-[var(--text-3)] hover:text-blue-500 hover:bg-blue-50 transition-colors">
                      <Pencil size={13}/>
                    </button>
                    <button onClick={() => deleteLivreur(l._id)} className="p-1.5 rounded-lg text-[var(--text-3)] hover:text-red-500 hover:bg-red-50 transition-colors">
                      <Trash2 size={13}/>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Formulaire ajout / édition */}
            {(livreurs.length < maxLiv || editId) && (
              <div className="border border-dashed border-[var(--border)] rounded-xl p-4 mb-4">
                <div className="text-[11px] font-semibold text-[var(--text-3)] uppercase tracking-wide mb-3">
                  {editId ? "Modifier le livreur" : "Ajouter un livreur"}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
                  <div>
                    <label className="block text-[11px] text-[var(--text-3)] mb-1">Nom *</label>
                    <input className={inputCls} placeholder="Ex : Moussa" value={livForm.name} onChange={(e) => setLivForm((f) => ({ ...f, name: e.target.value }))}/>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-3)] mb-1">Téléphone</label>
                    <input className={inputCls} placeholder="+221 77…" value={livForm.phone} onChange={(e) => setLivForm((f) => ({ ...f, phone: e.target.value }))}/>
                  </div>
                </div>
                <div className="mb-3">
                  <label className="block text-[11px] text-[var(--text-3)] mb-1">PIN (4 chiffres) *</label>
                  <input
                    type="password" inputMode="numeric" maxLength={4} placeholder="••••"
                    className={`${inputCls} text-center tracking-[8px] text-base font-bold`}
                    value={livForm.pin}
                    onChange={(e) => setLivForm((f) => ({ ...f, pin: e.target.value.replace(/\D/g, "").slice(0, 4) }))}
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={saveLivreur} disabled={savingLiv}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0a4d30] text-white text-xs font-semibold disabled:opacity-40 hover:brightness-110 transition-all active:scale-[.97]"
                  >
                    {editId ? <><Save size={12}/> {savingLiv ? "…" : "Mettre à jour"}</> : <><Plus size={12}/> {savingLiv ? "…" : "Ajouter"}</>}
                  </button>
                  {editId && (
                    <button onClick={() => { setEditId(null); setLivForm({ name: "", phone: "", pin: "" }); }} className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs text-[var(--text-3)] hover:bg-[var(--surface-2)] transition-colors">
                      Annuler
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Lien à partager */}
            {livLink && livreurs.length > 0 && (
              <div>
                <div className="text-[11px] font-medium text-[var(--text-3)] mb-2 uppercase tracking-wide">Lien à partager (même lien pour tous)</div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-[11px] bg-[var(--surface-2)] px-3 py-2.5 rounded-xl border border-[var(--border)] break-all leading-relaxed text-[var(--text-1)]">
                    {livLink}
                  </code>
                  <button
                    onClick={() => copyToClipboard(livLink, "delivery")}
                    className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-[var(--surface)] text-xs font-medium text-[#0a4d30] hover:bg-emerald-50 transition-colors whitespace-nowrap"
                  >
                    {copied === "delivery" ? <><Check size={12} className="text-[#25D366]"/> Copié !</> : <><Copy size={12}/> Copier</>}
                  </button>
                  <button
                    onClick={() => setShowLivQR(true)}
                    className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-blue-200 bg-[var(--surface)] text-xs font-medium text-blue-600 hover:bg-blue-50 transition-colors whitespace-nowrap"
                  >
                    <QrCode size={12}/> QR Code
                  </button>
                </div>
                <p className="text-[11px] text-[var(--text-4)] mt-2">Le livreur scanne le QR code ou ouvre le lien et entre son PIN personnel.</p>
              </div>
            )}
          </Section>
        );
      })()}

      {/* ── Section Paramètres IA ── */}

      <Section title={<span className="flex items-center gap-2"><Brain size={12}/>Paramètres IA</span>}>
        {user?.plan !== "pro" ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <div className="w-10 h-10 rounded-2xl bg-[var(--surface-2)] flex items-center justify-center">
              <Lock size={16} className="text-[var(--text-4)]"/>
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--text-2)]">Réservé au plan Pro</p>
              <p className="text-[11px] text-[var(--text-4)] mt-1">Passez au plan Pro pour personnaliser le comportement de votre IA.</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-5">

            {/* Modèle */}
            <div>
              <p className="text-[11px] font-semibold text-[var(--text-3)] uppercase tracking-wide mb-2">Modèle IA</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  { value: "auto",  label: "Auto",          desc: "Sélection intelligente selon la complexité" },
                  { value: "llama", label: "Llama 3.3 70B", desc: "Puissant, multilingue, idéal pour le wolof"  },
                  { value: "qwen",  label: "Qwen3-32B",     desc: "Rapide, précis pour les questions simples"   },
                ].map(({ value, label, desc }) => (
                  <button
                    key={value}
                    onClick={() => setAiCfg(c => ({ ...c, model: value }))}
                    className={`text-left p-3 rounded-xl border-2 transition-all ${
                      aiCfg.model === value
                        ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/20"
                        : "border-[var(--border)] hover:bg-[var(--surface-2)]"
                    }`}
                  >
                    <p className={`text-[12px] font-bold ${aiCfg.model === value ? "text-emerald-700 dark:text-emerald-400" : "text-[var(--text-1)]"}`}>{label}</p>
                    <p className="text-[10px] text-[var(--text-4)] mt-0.5 leading-relaxed">{desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Ton */}
            <div>
              <p className="text-[11px] font-semibold text-[var(--text-3)] uppercase tracking-wide mb-2">Ton du bot</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: "chaleureux",    label: "😊 Chaleureux",    desc: "Naturel, humain, quelques emojis" },
                  { value: "professionnel", label: "💼 Professionnel", desc: "Poli et précis, peu d'emojis"     },
                  { value: "decontracte",   label: "😄 Décontracté",   desc: "Casual et sympa, emojis libres"   },
                  { value: "formel",        label: "🎩 Formel",        desc: "Vouvoiement, aucun emoji"          },
                ].map(({ value, label, desc }) => (
                  <button
                    key={value}
                    onClick={() => setAiCfg(c => ({ ...c, tone: value }))}
                    className={`text-left p-3 rounded-xl border-2 transition-all ${
                      aiCfg.tone === value
                        ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/20"
                        : "border-[var(--border)] hover:bg-[var(--surface-2)]"
                    }`}
                  >
                    <p className={`text-[12px] font-bold ${aiCfg.tone === value ? "text-emerald-700 dark:text-emerald-400" : "text-[var(--text-1)]"}`}>{label}</p>
                    <p className="text-[10px] text-[var(--text-4)] mt-0.5">{desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Température */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11px] font-semibold text-[var(--text-3)] uppercase tracking-wide">Variété des réponses</p>
                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20 px-2 py-0.5 rounded-lg">
                  {aiCfg.temperature <= 0.3 ? "Constant" : aiCfg.temperature <= 0.6 ? "Équilibré" : "Varié"}
                </span>
              </div>
              <input
                type="range"
                min="0.1" max="1.0" step="0.1"
                value={aiCfg.temperature}
                onChange={e => setAiCfg(c => ({ ...c, temperature: parseFloat(e.target.value) }))}
                className="w-full accent-emerald-600"
              />
              <div className="flex justify-between text-[10px] text-[var(--text-4)] mt-1">
                <span>Constant</span>
                <span>Varié</span>
              </div>
            </div>

            <button
              onClick={saveAi}
              disabled={savingAi}
              className="flex items-center gap-2 self-end px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-md shadow-emerald-600/20"
            >
              <Save size={13}/>{savingAi ? "Enregistrement…" : "Enregistrer les paramètres IA"}
            </button>
          </div>
        )}
      </Section>

      {/* Bouton save */}
      <button
        onClick={save}
        disabled={saving}
        className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#0a4d30] text-white text-sm font-semibold disabled:bg-gray-300 hover:brightness-110 transition-all active:scale-[.97] shadow-[0_4px_14px_rgba(10,77,48,0.25)]"
      >
        <Save size={14}/>{saving ? "Enregistrement…" : "Enregistrer les paramètres"}
      </button>
    </div>
  );
}
