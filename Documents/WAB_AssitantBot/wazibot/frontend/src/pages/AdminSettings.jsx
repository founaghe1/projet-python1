import { useState, useEffect } from "react";
import toast from "react-hot-toast";
import { useAuth, API } from "../context/AuthContext";
import { ShieldCheck, Wifi, Copy, Check, Lock, User, Banknote } from "lucide-react";

const labelCls = "block text-[10px] font-semibold tracking-widest uppercase text-[var(--text-3)] mb-1.5 mt-3";
const inpCls   = "w-full px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-1)] text-sm outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-colors";
const cardCls  = "bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-5 mb-4";

export default function AdminSettings() {
  const { user } = useAuth();
  const [form, setForm] = useState({
    ownerName:      user?.ownerName || "",
    email:          user?.email || "",
    password:       "",
    whatsappMode:   user?.whatsappMode || "twilio",
    whatsappNumber: user?.whatsappNumber || "",
    ngrokUrl: localStorage.getItem("wazibot_ngrok_url") || "https://poncho-equator-viable.ngrok-free.dev",
  });
  const [saving,       setSaving]       = useState(false);
  const [copied,       setCopied]       = useState(null);
  const [payNums,      setPayNums]      = useState({ wave: "", orangeMoney: "" });
  const [savingPayNums, setSavingPayNums] = useState(false);

  useEffect(() => {
    API.get("/admin/payment-numbers")
      .then(r => setPayNums({ wave: r.data.wave || "", orangeMoney: r.data.orangeMoney || "" }))
      .catch(() => {});
  }, []);

  const upd = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        ownerName:      form.ownerName,
        whatsappMode:   form.whatsappMode,
        whatsappNumber: form.whatsappNumber,
      };
      if (form.password) payload.password = form.password;
      await API.patch("/auth/me", payload);
      localStorage.setItem("wazibot_ngrok_url", form.ngrokUrl.replace(/\/$/, ""));
      toast.success("Paramètres mis à jour !");
    } catch { toast.error("Erreur"); }
    finally { setSaving(false); }
  };

  const savePayNums = async () => {
    setSavingPayNums(true);
    try {
      await API.put("/admin/payment-numbers", payNums);
      toast.success("Numéros de paiement mis à jour !");
    } catch { toast.error("Erreur lors de la sauvegarde"); }
    finally { setSavingPayNums(false); }
  };

  const copy = (text, key) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 2000);
      toast.success("URL copiée !", { duration: 1500 });
    });
  };

  const ngrokUrl      = (form.ngrokUrl || "").replace(/\/$/, "");
  const webhookTwilio = `${ngrokUrl}/api/webhook/twilio`;
  const webhookMeta   = `${ngrokUrl}/api/webhook/meta`;

  return (
    <div className="min-h-full p-7 flex flex-col items-center justify-start">
    <div className="w-full max-w-xl">

      {/* ── Header ── */}
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center shrink-0">
          <ShieldCheck size={18} className="text-indigo-600 dark:text-indigo-400" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-[var(--text-1)] m-0">Paramètres Admin</h1>
          <p className="text-xs text-[var(--text-3)] mt-0.5">Compte super administrateur WaziBot</p>
        </div>
      </div>

      {/* ── Carte compte ── */}
      <div className={cardCls}>
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[var(--border)]">
          <User size={13} className="text-[var(--text-3)]" />
          <span className="text-xs font-semibold text-[var(--text-1)]">Informations du compte</span>
        </div>

        <label className={labelCls}>Nom</label>
        <input
          value={form.ownerName}
          onChange={e => upd("ownerName", e.target.value)}
          className={inpCls}
        />

        <label className={labelCls}>Email</label>
        <input
          value={form.email}
          disabled
          className={`${inpCls} opacity-50 cursor-not-allowed`}
        />

        <label className={`${labelCls} flex items-center gap-1.5`}>
          <Lock size={10} /> Nouveau mot de passe
          <span className="text-[var(--text-4)] normal-case font-normal tracking-normal">(laisser vide pour ne pas changer)</span>
        </label>
        <input
          type="password"
          value={form.password}
          onChange={e => upd("password", e.target.value)}
          placeholder="••••••••"
          className={inpCls}
        />
      </div>

      {/* ── Carte WhatsApp ── */}
      <div className={cardCls}>
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[var(--border)]">
          <Wifi size={13} className="text-[var(--text-3)]" />
          <span className="text-xs font-semibold text-[var(--text-1)]">Configuration WhatsApp</span>
        </div>

        {/* Guide WAB + WaziBot */}
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 mb-4">
          <div className="text-[12px] font-semibold text-emerald-800 dark:text-emerald-300 mb-2.5">
            📱 WAB Catalogue + WaziBot — comment ça marche
          </div>
          <div className="grid grid-cols-2 gap-3 mb-2">
            <div>
              <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mb-1">App WhatsApp Business :</div>
              <div className="text-[11px] text-[var(--text-2)] leading-relaxed">
                Ajoutez vos produits avec photos et prix. Les clients cliquent pour envoyer un message de commande.
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mb-1">WaziBot → Catalogue :</div>
              <div className="text-[11px] text-[var(--text-2)] leading-relaxed">
                Le bot lit ces données pour répondre aux questions de prix et créer les commandes automatiquement.
              </div>
            </div>
          </div>
          <div className="text-[11px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-2 rounded-lg">
            ⚠️ Prix WAB modifié ? Mettez-le aussi à jour dans WaziBot Catalogue.
          </div>
        </div>

        <label className={labelCls}>Mode d'intégration</label>
        <select
          value={form.whatsappMode}
          onChange={e => upd("whatsappMode", e.target.value)}
          className={`${inpCls} cursor-pointer`}
        >
          <option value="twilio">Twilio Sandbox (développement)</option>
          <option value="meta">Meta WhatsApp Business API (production)</option>
        </select>

        <label className={labelCls}>Numéro WhatsApp Business</label>
        <input
          value={form.whatsappNumber}
          onChange={e => upd("whatsappNumber", e.target.value)}
          placeholder="+221 77 000 00 00"
          className={inpCls}
        />

        <label className={labelCls}>URL Ngrok (tunnel public)</label>
        <input
          value={form.ngrokUrl}
          onChange={e => upd("ngrokUrl", e.target.value)}
          placeholder="https://xxxx.ngrok-free.app"
          className={`${inpCls} font-mono text-[12px]`}
        />
        <p className="text-[11px] text-[var(--text-4)] mt-1.5 mb-4">
          Lancez{" "}
          <code className="bg-[var(--surface-2)] border border-[var(--border)] px-1.5 py-0.5 rounded text-[11px]">
            ngrok http 4000
          </code>{" "}
          et collez l'URL HTTPS ici.
        </p>

        {/* Webhooks auto-calculés */}
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
          <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mb-3">
            URLs Webhook à configurer :
          </p>
          {[
            { label: "Twilio", sublabel: "When a message comes in → HTTP POST", url: webhookTwilio, key: "twilio" },
            { label: "Meta",   sublabel: "Callback URL → GET + POST",            url: webhookMeta,   key: "meta" },
          ].map(({ label, sublabel, url, key }) => (
            <div key={key} className="mb-3 last:mb-0">
              <div className="flex items-center justify-between mb-1.5">
                <div>
                  <span className="text-[11px] font-semibold text-[var(--text-1)]">{label}</span>
                  <span className="text-[10px] text-[var(--text-4)] ml-2">{sublabel}</span>
                </div>
                <button
                  onClick={() => copy(url, key)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-700 bg-white dark:bg-emerald-950/40 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 transition-colors"
                >
                  {copied === key
                    ? <><Check size={10} className="text-emerald-500" /> Copié</>
                    : <><Copy size={10} /> Copier</>
                  }
                </button>
              </div>
              <code className="block text-[11px] bg-white dark:bg-[var(--surface-2)] border border-[var(--border)] px-3 py-2 rounded-lg text-[var(--text-2)] break-all">
                {url}
              </code>
            </div>
          ))}
        </div>
      </div>

      {/* ── Bouton save compte + WhatsApp ── */}
      <button
        onClick={save}
        disabled={saving}
        className="px-5 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50 transition-all duration-200 hover:brightness-110 active:scale-[0.98] shadow-lg"
        style={{ background: "linear-gradient(135deg, #25D366 0%, #128c4d 100%)", boxShadow: "0 4px 14px rgba(37,211,102,0.3)" }}
      >
        {saving ? "Enregistrement…" : "Enregistrer les paramètres"}
      </button>

      {/* ── Carte paiement abonnement ── */}
      <div className={`${cardCls} mt-6`}>
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[var(--border)]">
          <Banknote size={13} className="text-[var(--text-3)]" />
          <span className="text-xs font-semibold text-[var(--text-1)]">Numéros de paiement abonnement</span>
        </div>
        <p className="text-[11px] text-[var(--text-3)] mb-4 leading-relaxed">
          Numéros Wave et Orange Money sur lesquels les vendeurs envoient leur paiement d'abonnement WaziBot.
          Affichés dans la page Abonnement lors d'un paiement par capture.
        </p>

        <label className={labelCls}>Wave</label>
        <input
          value={payNums.wave}
          onChange={e => setPayNums(n => ({ ...n, wave: e.target.value }))}
          placeholder="+221 77 000 00 00"
          className={inpCls}
        />

        <label className={labelCls}>Orange Money</label>
        <input
          value={payNums.orangeMoney}
          onChange={e => setPayNums(n => ({ ...n, orangeMoney: e.target.value }))}
          placeholder="+221 76 000 00 00"
          className={inpCls}
        />

        <button
          onClick={savePayNums}
          disabled={savingPayNums}
          className="mt-4 px-5 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50 transition-all hover:brightness-110 active:scale-[0.98]"
          style={{ background: "linear-gradient(135deg, #185FA5 0%, #0d3d6e 100%)" }}
        >
          {savingPayNums ? "Enregistrement…" : "Enregistrer les numéros"}
        </button>
      </div>

      {/* ── Info rôle ── */}
      <div className="mt-4 p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 text-[12px] text-indigo-700 dark:text-indigo-400">
        <strong>Rôle :</strong> Super Admin — accès complet à tous les comptes vendeurs WaziBot.
        Ce compte ne peut pas passer de commandes ni utiliser les fonctionnalités vendeur.
      </div>
    </div>
    </div>
  );
}
