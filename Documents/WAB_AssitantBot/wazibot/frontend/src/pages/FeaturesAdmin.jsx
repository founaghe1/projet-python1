import { useEffect, useState, useRef } from "react";
import toast from "react-hot-toast";
import { Plus, Trash2, Save, GripVertical, RefreshCw } from "lucide-react";
import { API } from "../context/AuthContext";

const PLAN_CFG = {
  free: {
    label:     "Gratuit",
    price:     "0 F / mois",
    color:     "#888",
    header:    "bg-gray-50 dark:bg-gray-900/50",
    border:    "border-gray-200 dark:border-gray-700",
    text:      "text-gray-500 dark:text-gray-400",
    badge:     "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400",
    dashed:    "border-gray-300 dark:border-gray-600 text-gray-400 dark:text-gray-500",
    dashedHov: "hover:bg-gray-50 dark:hover:bg-gray-800/40",
  },
  starter: {
    label:     "Starter",
    price:     "14 500 F / mois",
    color:     "#185FA5",
    header:    "bg-blue-50 dark:bg-blue-950/30",
    border:    "border-blue-200 dark:border-blue-800",
    text:      "text-blue-700 dark:text-blue-400",
    badge:     "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-400",
    dashed:    "border-blue-300 dark:border-blue-700 text-blue-500 dark:text-blue-400",
    dashedHov: "hover:bg-blue-50 dark:hover:bg-blue-950/20",
  },
  pro: {
    label:     "Pro",
    price:     "24 500 F / mois",
    color:     "#0a9e55",
    header:    "bg-emerald-50 dark:bg-emerald-950/30",
    border:    "border-emerald-200 dark:border-emerald-800",
    text:      "text-emerald-700 dark:text-emerald-400",
    badge:     "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400",
    dashed:    "border-emerald-300 dark:border-emerald-700 text-emerald-500 dark:text-emerald-400",
    dashedHov: "hover:bg-emerald-50 dark:hover:bg-emerald-950/20",
  },
};

function uid() { return Math.random().toString(36).slice(2, 9); }

// ─── Ligne de fonctionnalité éditable ────────────────────────────────────────
function FeatureRow({ item, onUpdate, onDelete, cfg }) {
  const [editing, setEditing] = useState(false);
  const [draft,   setDraft]   = useState(item.text);
  const inputRef = useRef(null);

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== item.text) onUpdate({ ...item, text: trimmed });
    else setDraft(item.text);
    setEditing(false);
  };

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  return (
    <div className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg group transition-all ${
      editing
        ? "bg-[var(--surface)] border border-[var(--border)] shadow-sm"
        : "border border-transparent hover:bg-[var(--surface-2)]"
    }`}>
      <GripVertical size={12} className="text-[var(--text-4)] shrink-0 cursor-grab" />

      {editing ? (
        <input
          ref={inputRef}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={e => {
            if (e.key === "Enter")  commit();
            if (e.key === "Escape") { setDraft(item.text); setEditing(false); }
          }}
          className="flex-1 border-none outline-none text-[13px] bg-transparent text-[var(--text-1)] font-inherit"
        />
      ) : (
        <span
          onClick={() => setEditing(true)}
          title="Cliquer pour modifier"
          className="flex-1 text-[13px] text-[var(--text-2)] cursor-text leading-relaxed select-none"
        >
          {item.text}
        </span>
      )}

      <button
        onClick={() => onDelete(item.id)}
        className="shrink-0 p-1 rounded text-[var(--text-4)] opacity-0 group-hover:opacity-100 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all"
      >
        <Trash2 size={12} />
      </button>
    </div>
  );
}

// ─── Colonne d'un plan ────────────────────────────────────────────────────────
function PlanColumn({ planKey, items, onChange }) {
  const cfg = PLAN_CFG[planKey];

  const updateItem = (updated) => onChange(items.map(i => i.id === updated.id ? updated : i));
  const deleteItem = (id)      => onChange(items.filter(i => i.id !== id));
  const addItem    = ()        => onChange([...items, { id: uid(), text: "Nouvelle fonctionnalité…" }]);

  return (
    <div className={`flex flex-col bg-[var(--surface)] rounded-2xl border-2 ${cfg.border} overflow-hidden shadow-sm`}>

      {/* Header */}
      <div className={`px-4 py-3.5 ${cfg.header} border-b ${cfg.border}`}>
        <div className="flex items-center justify-between">
          <span className={`text-[13px] font-bold uppercase tracking-wider ${cfg.text}`}>
            {cfg.label}
          </span>
          <span className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full ${cfg.badge}`}>
            {cfg.price}
          </span>
        </div>
        <div className="text-[11px] text-[var(--text-4)] mt-1">
          {items.length} fonctionnalité{items.length > 1 ? "s" : ""}
        </div>
      </div>

      {/* Liste */}
      <div className="flex-1 p-2 overflow-y-auto min-h-[120px]">
        {items.length === 0 && (
          <p className="text-center text-[var(--text-4)] text-[12px] mt-5">
            Aucune fonctionnalité
          </p>
        )}
        {items.map(item => (
          <FeatureRow
            key={item.id}
            item={item}
            cfg={cfg}
            onUpdate={updateItem}
            onDelete={deleteItem}
          />
        ))}
      </div>

      {/* Bouton ajouter */}
      <div className={`p-2.5 border-t ${cfg.border}`}>
        <button
          onClick={addItem}
          className={`flex items-center gap-2 w-full px-3 py-2 rounded-xl border-2 border-dashed ${cfg.dashed} ${cfg.dashedHov} text-[12px] font-medium transition-colors`}
        >
          <Plus size={12} /> Ajouter une fonctionnalité
        </button>
      </div>
    </div>
  );
}

// ─── Page principale ──────────────────────────────────────────────────────────
export default function FeaturesAdmin() {
  const [features, setFeatures] = useState({ free: [], starter: [], pro: [] });
  const [loading,  setLoading]  = useState(true);
  const [saving,   setSaving]   = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const r = await API.get("/admin/features");
      setFeatures(r.data);
    } catch {
      toast.error("Impossible de charger les fonctionnalités");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const save = async () => {
    setSaving(true);
    try {
      await API.put("/admin/features", features);
      toast.success("Fonctionnalités sauvegardées !");
    } catch {
      toast.error("Erreur lors de la sauvegarde");
    } finally {
      setSaving(false);
    }
  };

  const updatePlan = (planKey, items) => setFeatures(f => ({ ...f, [planKey]: items }));

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full gap-3 text-[var(--text-3)] text-sm">
        <RefreshCw size={16} className="animate-spin" />
        Chargement…
      </div>
    );
  }

  return (
    <div className="p-7 max-w-[1100px] mx-auto">

      {/* ── Header ── */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-lg font-bold text-[var(--text-1)] m-0">Fonctionnalités par plan</h1>
          <p className="text-xs text-[var(--text-3)] mt-1">
            Cliquez sur une fonctionnalité pour la modifier. Entrée ou clic extérieur pour valider.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={load}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors"
          >
            <RefreshCw size={13} /> Réinitialiser
          </button>
          <button
            onClick={save}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-md shadow-emerald-600/20"
          >
            <Save size={14} /> {saving ? "Sauvegarde…" : "Sauvegarder"}
          </button>
        </div>
      </div>

      {/* ── Conseil ── */}
      <div className="flex items-center gap-2.5 mb-5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[12px] text-amber-700 dark:text-amber-400">
        💡 <span>
          <strong>Astuce :</strong> Cliquez directement sur le texte d'une fonctionnalité pour l'éditer.
          Ces fonctionnalités s'affichent sur la page Abonnement des vendeurs.
        </span>
      </div>

      {/* ── 3 colonnes ── */}
      <div className="grid grid-cols-3 gap-4">
        {["free", "starter", "pro"].map(planKey => (
          <PlanColumn
            key={planKey}
            planKey={planKey}
            items={features[planKey] || []}
            onChange={items => updatePlan(planKey, items)}
          />
        ))}
      </div>

      {/* ── Footer ── */}
      <p className="mt-5 text-center text-[11px] text-[var(--text-4)]">
        Les modifications ne sont appliquées qu'après avoir cliqué sur "Sauvegarder".
      </p>
    </div>
  );
}
