import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { getAutoReplies, createAutoReply, updateAutoReply, deleteAutoReply, seedAutoReplies } from "../hooks/useApi";
import { Plus, Trash2, Zap, ToggleLeft, ToggleRight, Pencil, X, Save } from "lucide-react";

const EMPTY = { name: "", keywords: "", response: "", priority: 0 };

const inputCls = "w-full px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-1)] text-sm outline-none focus:border-[#25D366] transition-colors font-[inherit]";

function RuleModal({ rule, onClose, onSave }) {
  const isEdit = !!rule._id;
  const [form, setForm] = useState({
    name:     rule.name     || "",
    keywords: Array.isArray(rule.keywords) ? rule.keywords.join(", ") : (rule.keywords || ""),
    response: rule.response || "",
    priority: rule.priority ?? 0,
  });
  const [saving, setSaving] = useState(false);

  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.name || !form.keywords || !form.response) { toast.error("Tous les champs sont requis"); return; }
    setSaving(true);
    try {
      const keywords = form.keywords.split(",").map((k) => k.trim()).filter(Boolean);
      const payload  = { ...form, keywords };
      if (isEdit) { await updateAutoReply(rule._id, payload); toast.success("Règle mise à jour !"); }
      else        { await createAutoReply(payload);            toast.success("Règle créée !"); }
      onSave(); onClose();
    } catch { toast.error("Erreur lors de l'enregistrement"); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[1000] p-4" onClick={onClose}>
      <div
        className="bg-[var(--surface)] rounded-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-[0_20px_60px_rgba(0,0,0,0.3)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 flex items-center justify-center">
              <Zap size={14} className="text-[#3B6D11]"/>
            </div>
            <span className="text-sm font-semibold text-[var(--text-1)]">
              {isEdit ? "Modifier la règle" : "Nouvelle règle"}
            </span>
          </div>
          <button onClick={onClose} className="text-[var(--text-4)] hover:text-[var(--text-2)] transition-colors p-1">
            <X size={18}/>
          </button>
        </div>

        {/* Champs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-3)] mb-1.5 uppercase tracking-wide">NOM DE LA RÈGLE *</label>
            <input className={inputCls} value={form.name} onChange={(e) => upd("name", e.target.value)} placeholder="ex: Question de prix"/>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-3)] mb-1.5 uppercase tracking-wide">PRIORITÉ</label>
            <input className={inputCls} type="number" min={0} max={100} value={form.priority} onChange={(e) => upd("priority", Number(e.target.value))}/>
          </div>
        </div>

        <div className="mb-3">
          <label className="block text-[11px] font-medium text-[var(--text-3)] mb-1.5 uppercase tracking-wide">
            MOTS-CLÉS <span className="font-normal normal-case">(séparés par des virgules)</span>
          </label>
          <input className={inputCls} value={form.keywords} onChange={(e) => upd("keywords", e.target.value)} placeholder="ex: prix, combien, tarif"/>
          {form.keywords && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {form.keywords.split(",").map((k) => k.trim()).filter(Boolean).map((kw) => (
                <span key={kw} className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#3B6D11] font-medium">{kw}</span>
              ))}
            </div>
          )}
        </div>

        <div className="mb-5">
          <label className="block text-[11px] font-medium text-[var(--text-3)] mb-1.5 uppercase tracking-wide">RÉPONSE AUTOMATIQUE *</label>
          <textarea
            className={`${inputCls} resize-y min-h-[110px] leading-relaxed`}
            value={form.response}
            onChange={(e) => upd("response", e.target.value)}
            placeholder={"Bonjour! 👋 Voici nos tarifs:\n• Produit A: 5 000 CFA"}
          />
          <p className="text-[10px] text-[var(--text-4)] mt-1">Utilisez des emojis et sauts de ligne pour un meilleur rendu WhatsApp.</p>
        </div>

        {/* Aperçu WhatsApp */}
        {form.response && (
          <div className="mb-5">
            <div className="text-[11px] font-medium text-[var(--text-3)] mb-2 uppercase tracking-wide">APERÇU WHATSAPP</div>
            <div className="bg-[#ece5dd] rounded-xl p-3">
              <div className="bg-[#dcf8c6] rounded-xl rounded-br-sm px-3 py-2.5 text-xs leading-relaxed whitespace-pre-wrap text-[#1a3c1a] max-w-[85%] ml-auto">
                {form.response}
              </div>
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="px-5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors">
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0a4d30] text-white text-sm font-medium disabled:bg-gray-300 hover:brightness-110 transition-all active:scale-[.97]"
          >
            <Save size={13}/>{saving ? "Enregistrement…" : isEdit ? "Enregistrer" : "Créer la règle"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AutoReplies() {
  const [rules,   setRules]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal,   setModal]   = useState(null);

  const load = () => {
    setLoading(true);
    getAutoReplies()
      .then((r) => setRules(r.data))
      .catch(() => toast.error("Erreur de chargement"))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const handleToggle = async (rule) => {
    try { await updateAutoReply(rule._id, { isActive: !rule.isActive }); load(); }
    catch { toast.error("Erreur"); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Supprimer cette règle ?")) return;
    try { await deleteAutoReply(id); toast.success("Règle supprimée"); load(); }
    catch { toast.error("Erreur"); }
  };

  const handleSeed = async () => {
    if (!window.confirm("Réinitialiser avec les règles par défaut ? (Toutes les règles actuelles seront supprimées)")) return;
    try { await seedAutoReplies(); toast.success("Règles par défaut chargées !"); load(); }
    catch { toast.error("Erreur"); }
  };

  const activeCount = rules.filter((r) => r.isActive).length;

  return (
    <div className="p-3 sm:p-6 max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-1)] m-0">Réponses automatiques</h1>
          <p className="text-xs text-[var(--text-3)] mt-1">
            Règles testées par priorité décroissante ·{" "}
            <span className="text-[#25D366] font-medium">{activeCount}/{rules.length}</span> actives
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleSeed}
            className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors"
          >
            Règles par défaut
          </button>
          <button
            onClick={() => setModal({ ...EMPTY })}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0a4d30] text-white text-sm font-medium hover:brightness-110 transition-all active:scale-[.97]"
          >
            <Plus size={14}/> Nouvelle règle
          </button>
        </div>
      </div>

      {/* Liste */}
      {loading ? (
        <div className="flex items-center justify-center py-16 gap-3 text-[var(--text-4)]">
          <div className="w-5 h-5 border-2 border-[#25D366] border-t-transparent rounded-full animate-spin"/>
          Chargement…
        </div>
      ) : rules.length === 0 ? (
        <div className="bg-[var(--surface)] rounded-2xl border-2 border-dashed border-[var(--border)] p-12 text-center">
          <div className="w-14 h-14 bg-[var(--surface-2)] rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Zap size={24} className="text-[var(--border)]"/>
          </div>
          <div className="text-sm text-[var(--text-4)] mb-4">Aucune règle configurée</div>
          <button
            onClick={handleSeed}
            className="px-5 py-2.5 rounded-xl bg-[#25D366] text-white text-sm font-medium hover:brightness-105 transition-all"
          >
            Charger les règles par défaut
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {[...rules].sort((a, b) => b.priority - a.priority).map((rule) => (
            <div
              key={rule._id}
              className={`bg-[var(--surface)] rounded-2xl border p-4 transition-all duration-200 ${
                rule.isActive ? "border-emerald-200" : "border-[var(--border)] opacity-60"
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 mb-3">
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${rule.isActive ? "bg-emerald-100" : "bg-[var(--surface-2)]"}`}>
                    <Zap size={13} className={rule.isActive ? "text-[#3B6D11]" : "text-[var(--text-4)]"}/>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[var(--text-1)]">{rule.name}</div>
                    <div className="text-[10px] text-[var(--text-4)] mt-0.5">
                      Déclenché {rule.triggerCount} fois · Priorité {rule.priority}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    onClick={() => setModal({ ...rule, keywords: rule.keywords?.join(", ") || "" })}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-xs text-[var(--text-2)] font-medium hover:bg-[var(--border)] transition-colors"
                  >
                    <Pencil size={11}/> Modifier
                  </button>
                  <button
                    onClick={() => handleToggle(rule)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      rule.isActive
                        ? "border-emerald-200 bg-emerald-50 text-[#25D366] hover:bg-emerald-100"
                        : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-4)] hover:bg-[var(--border)]"
                    }`}
                  >
                    {rule.isActive ? <><ToggleRight size={13}/> Actif</> : <><ToggleLeft size={13}/> Inactif</>}
                  </button>
                  <button
                    onClick={() => handleDelete(rule._id)}
                    className="p-1.5 rounded-lg border border-red-100 bg-red-50 text-red-500 hover:bg-red-100 transition-colors"
                  >
                    <Trash2 size={12}/>
                  </button>
                </div>
              </div>

              {/* Mots-clés */}
              <div className="flex flex-wrap gap-1.5 mb-2.5">
                {rule.keywords?.map((kw) => (
                  <span
                    key={kw}
                    className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium ${
                      rule.isActive ? "bg-emerald-100 text-[#3B6D11]" : "bg-[var(--surface-2)] text-[var(--text-4)]"
                    }`}
                  >
                    {kw}
                  </span>
                ))}
              </div>

              {/* Réponse */}
              <div className={`bg-[var(--surface-2)] rounded-xl px-3 py-2.5 text-xs text-[var(--text-2)] leading-relaxed whitespace-pre-wrap border-l-[3px] ${
                rule.isActive ? "border-l-[#25D366]" : "border-l-[var(--border)]"
              }`}>
                {rule.response}
              </div>
            </div>
          ))}
        </div>
      )}

      {modal !== null && <RuleModal rule={modal} onClose={() => setModal(null)} onSave={load}/>}
    </div>
  );
}
