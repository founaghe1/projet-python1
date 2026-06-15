import { useEffect, useState, useRef } from "react";
import toast from "react-hot-toast";
import {
  Package, Plus, Trash2, ImageOff, ToggleLeft, ToggleRight,
  RefreshCw, Zap, QrCode, Download, X, AlertTriangle, Pencil, Eye, Flame, Lock,
} from "lucide-react";
import { API, useAuth } from "../context/AuthContext";
import QRCodeLib from "qrcode";
import { drawIconOnQR } from "../utils/qrIcon";
import Amt from "../components/Amt";

const API_BASE    = import.meta.env.VITE_API_URL?.replace("/api","") || "http://localhost:4000";
const PUBLIC_BASE = window.__PUBLIC_URL__ || import.meta.env.VITE_SOCKET_URL || window.location.origin;

const inputCls = "w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-[#30363d] bg-white dark:bg-[#1c2128] text-sm text-gray-800 dark:text-[#e6edf3] outline-none focus:border-[#25D366] transition-colors placeholder-gray-400 dark:placeholder-[#484f58]";

function Field({ label, children }) {
  return (
    <div>
      <label className="block text-[11px] font-semibold text-gray-400 dark:text-[#6e7681] uppercase tracking-wide mb-1.5">
        {label}
      </label>
      {children}
    </div>
  );
}

// ─── Sélecteur multi-images (max 4) ──────────────────────────────────────────
const MAX_IMG = 4;

function MultiImagePicker({ existingUrls = [], newFiles = [], onAddFiles, onRemoveExisting, onRemoveNew }) {
  const total  = existingUrls.length + newFiles.length;
  const canAdd = total < MAX_IMG;

  const handleChange = (e) => {
    const files   = Array.from(e.target.files).slice(0, MAX_IMG - total);
    const enriched = files.map(f => ({ file: f, preview: URL.createObjectURL(f) }));
    onAddFiles(enriched);
    e.target.value = "";
  };

  return (
    <div className="flex flex-wrap gap-2 mt-1.5">
      {existingUrls.map((url) => (
        <div key={url} className="relative w-16 h-16 flex-shrink-0">
          <img src={`${API_BASE}${url}`} alt="" className="w-full h-full object-cover rounded-xl border border-gray-200 dark:border-[#30363d]"/>
          <button type="button" onClick={() => onRemoveExisting(url)}
            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-500 text-white flex items-center justify-center text-xs font-bold shadow hover:bg-red-600 transition-colors z-10">
            ×
          </button>
        </div>
      ))}
      {newFiles.map(({ preview }, i) => (
        <div key={preview} className="relative w-16 h-16 flex-shrink-0">
          <img src={preview} alt="" className="w-full h-full object-cover rounded-xl border-2 border-[#25D366]/50"/>
          <button type="button" onClick={() => onRemoveNew(i)}
            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-500 text-white flex items-center justify-center text-xs font-bold shadow hover:bg-red-600 transition-colors z-10">
            ×
          </button>
        </div>
      ))}
      {canAdd && (
        <label className="w-16 h-16 rounded-xl border-2 border-dashed border-gray-300 dark:border-[#30363d] flex flex-col items-center justify-center cursor-pointer hover:border-[#25D366] transition-colors flex-shrink-0 gap-0.5">
          <Plus size={16} className="text-gray-400"/>
          <span className="text-[9px] text-gray-400">{total}/{MAX_IMG}</span>
          <input type="file" accept="image/*" multiple onChange={handleChange} className="hidden"/>
        </label>
      )}
    </div>
  );
}

// ─── Modal QR Code typé ───────────────────────────────────────────────────────
const CATALOGUE_GRADIENT = "linear-gradient(135deg,#0a4d30 0%,#16803c 100%)";

function QRModal({ url, shopName, onClose }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    QRCodeLib.toCanvas(canvasRef.current, url, {
      width: 220, margin: 2,
      errorCorrectionLevel: "H",
      color: { dark: "#0a4d30", light: "#ffffff" },
    }).then(() => drawIconOnQR(canvasRef.current, "catalogue", "#0a4d30"));
  }, [url]);

  const handleDownload = () => {
    if (!canvasRef.current) return;
    const link = document.createElement("a");
    link.download = `qr-catalogue-${shopName || "boutique"}.png`;
    link.href = canvasRef.current.toDataURL("image/png");
    link.click();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[1000] p-4" onClick={onClose}>
      <div className="bg-white dark:bg-[#161b22] rounded-2xl overflow-hidden shadow-2xl w-full max-w-[300px]" onClick={(e) => e.stopPropagation()}>

        {/* Header coloré */}
        <div style={{ background: CATALOGUE_GRADIENT }} className="relative px-6 pt-5 pb-7 flex flex-col items-center gap-1 text-center">
          <button onClick={onClose} className="absolute top-3 right-3 w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white text-base leading-none transition-colors">×</button>
          <span className="text-4xl mb-1 drop-shadow">🛒</span>
          <div className="text-white font-bold text-sm tracking-wide">Catalogue Produits</div>
          {shopName && <div className="text-white/70 text-[11px] mt-0.5">{shopName}</div>}
        </div>

        {/* QR + actions */}
        <div className="px-7 py-5 flex flex-col items-center gap-3 -mt-4">
          <div className="bg-white rounded-2xl p-2 shadow-lg border border-gray-100 dark:border-[#30363d]">
            <canvas ref={canvasRef} className="rounded-xl block"/>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-[#484f58] text-center">Scannez pour parcourir nos produits</p>
          <div className="text-[10px] text-gray-400 dark:text-[#6e7681] text-center break-all max-w-[240px]">{url}</div>
          <div className="flex gap-2 w-full pt-1">
            <button
              onClick={handleDownload}
              style={{ background: CATALOGUE_GRADIENT }}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-white text-sm font-semibold hover:brightness-110 transition-all active:scale-[.97]"
            >
              <Download size={14}/> Télécharger
            </button>
            <button
              onClick={() => { navigator.clipboard.writeText(url); toast.success("Lien copié !"); }}
              className="px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#30363d] bg-white dark:bg-[#1c2128] text-sm text-gray-600 dark:text-[#6e7681] hover:bg-gray-50 dark:hover:bg-[#161b22] transition-colors"
            >
              Copier
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Lightbox vendeur multi-images ───────────────────────────────────────────
function VendorLightbox({ images, initialIndex = 0, onClose }) {
  const [idx, setIdx] = useState(initialIndex);
  const touchX        = useRef(null);
  const total         = images.length;
  const hasMult       = total > 1;

  useEffect(() => {
    const h = (e) => {
      if (e.key === "Escape")      onClose();
      if (!hasMult) return;
      if (e.key === "ArrowLeft")  setIdx(i => (i - 1 + total) % total);
      if (e.key === "ArrowRight") setIdx(i => (i + 1) % total);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose, hasMult, total]);

  const prev = (e) => { e.stopPropagation(); setIdx(i => (i - 1 + total) % total); };
  const next = (e) => { e.stopPropagation(); setIdx(i => (i + 1) % total); };

  return (
    <div
      className="fixed inset-0 bg-black/95 flex items-center justify-center z-[2000]"
      onClick={onClose}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touchX.current === null || !hasMult) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (dx < -50) setIdx(i => (i + 1) % total);
        if (dx >  50) setIdx(i => (i - 1 + total) % total);
      }}
    >
      <button onClick={onClose} className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white text-xl hover:bg-white/20 transition-colors z-10">×</button>

      {hasMult && (
        <div className="absolute top-4 left-4 z-10 flex items-center gap-1.5 bg-black/60 backdrop-blur-sm text-white text-xs font-semibold px-3 py-1.5 rounded-full">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-white/80"/>
          {idx + 1} / {total}
        </div>
      )}

      <img
        src={images[idx]} alt={`Photo ${idx + 1}`}
        onClick={(e) => e.stopPropagation()}
        className="max-w-[90vw] max-h-[80vh] object-contain rounded-xl shadow-2xl select-none"
      />

      {hasMult && (
        <>
          <button onClick={prev} className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-white/10 hover:bg-white/25 flex items-center justify-center text-white text-3xl font-light transition-colors select-none">‹</button>
          <button onClick={next} className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-white/10 hover:bg-white/25 flex items-center justify-center text-white text-3xl font-light transition-colors select-none">›</button>
        </>
      )}

      {hasMult && (
        <div className="absolute bottom-5 left-0 right-0 flex justify-center gap-2 z-10">
          {images.map((_, i) => (
            <button key={i} onClick={(e) => { e.stopPropagation(); setIdx(i); }}
              className={`rounded-full transition-all duration-200 ${i === idx ? "w-5 h-2 bg-white" : "w-2 h-2 bg-white/40 hover:bg-white/70"}`}/>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Modal édition produit ────────────────────────────────────────────────────
function EditProductModal({ product, user, onClose, onSaved }) {
  const canPromo     = user?.plan === "pro";
  const canWholesale = ["starter", "pro"].includes(user?.plan);
  const [form, setForm] = useState({
    name:           product.name           || "",
    description:    product.description    || "",
    price:          product.price          ?? "",
    stock:          product.stock          ?? "",
    category:       product.category       || "Général",
    isPromo:        product.isPromo        || false,
    promoPrice:     product.promoPrice     ?? "",
    promoEndDate:   product.promoEndDate   ? new Date(product.promoEndDate).toISOString().slice(0, 10) : "",
    hasWholesale:    product.hasWholesale    || false,
    wholesaleMinQty: product.wholesaleMinQty ?? "",
    wholesalePrice:  product.wholesalePrice  ?? "",
    wholesaleUnit:   product.wholesaleUnit   || "",
  });
  const [existingImages, setExistingImages] = useState(
    product.images?.length > 0 ? product.images : (product.imageUrl ? [product.imageUrl] : [])
  );
  const [removeImages, setRemoveImages] = useState([]);
  const [newFiles,     setNewFiles]     = useState([]);
  const [saving,       setSaving]       = useState(false);

  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.name || !form.price) return toast.error("Nom et prix requis");
    setSaving(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v !== "" && v !== null && v !== undefined) fd.append(k, v);
      });
      newFiles.forEach(({ file }) => fd.append("images", file));
      if (removeImages.length) fd.append("removeImages", JSON.stringify(removeImages));
      await API.patch(`/products/${product._id}`, fd, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success("Produit mis à jour ✅");
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.error || "Erreur");
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[1000] p-4" onClick={onClose}>
      <div className="bg-white dark:bg-[#161b22] rounded-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-6">
          <div className="text-base font-bold text-gray-900 dark:text-[#e6edf3]">Modifier le produit</div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-[#8b949e] transition-colors"><X size={18}/></button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <Field label="Nom du produit *">
            <input className={inputCls} value={form.name} onChange={(e) => upd("name", e.target.value)} placeholder="ex: Boubou wax taille L"/>
          </Field>
          <Field label="Catégorie">
            <input className={inputCls} value={form.category} onChange={(e) => upd("category", e.target.value)} placeholder="ex: Vêtements"/>
          </Field>
          <Field label={form.hasWholesale ? "Prix détail — à l'unité (CFA) *" : "Prix (CFA) *"}>
            <input className={inputCls} type="number" value={form.price} onChange={(e) => upd("price", e.target.value)} placeholder="14000"/>
          </Field>
          <Field label="Stock (vide = illimité)">
            <input className={inputCls} type="number" value={form.stock} onChange={(e) => upd("stock", e.target.value)} placeholder="10"/>
          </Field>
        </div>

        {/* Bloc vente en gros */}
        {canWholesale ? (
          <div className="mb-4 rounded-xl border border-blue-200 dark:border-blue-800/50 bg-blue-50 dark:bg-blue-900/10 p-3.5">
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <Package size={14} className="text-blue-500"/>
                <span className="text-sm font-semibold text-blue-800 dark:text-blue-300">Vente en gros</span>
              </div>
              <button type="button" onClick={() => upd("hasWholesale", !form.hasWholesale)} className="flex-shrink-0">
                {form.hasWholesale
                  ? <ToggleRight size={26} className="text-blue-500"/>
                  : <ToggleLeft  size={26} className="text-gray-300 dark:text-gray-600"/>}
              </button>
            </div>
            <p className="text-xs text-blue-600 dark:text-blue-400 mb-2">
              Proposez un prix différent pour les achats en grande quantité.
            </p>
            {form.hasWholesale && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Qté minimum pour le prix gros *">
                  <input className={inputCls} type="number" min="1" value={form.wholesaleMinQty} onChange={(e) => upd("wholesaleMinQty", e.target.value)} placeholder="ex: 12"/>
                </Field>
                <Field label="Unité en gros *">
                  <input className={inputCls} value={form.wholesaleUnit} onChange={(e) => upd("wholesaleUnit", e.target.value)} placeholder="ex: carton de 12, lot"/>
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Prix en gros (CFA) *">
                    <input className={inputCls} type="number" value={form.wholesalePrice} onChange={(e) => upd("wholesalePrice", e.target.value)} placeholder="ex: 5 000"/>
                  </Field>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="mb-4 rounded-xl border border-blue-100 dark:border-blue-900/30 bg-blue-50/60 dark:bg-blue-900/10 p-3.5">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <Package size={14} className="text-blue-400"/>
                <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">Vente en gros</span>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300">STARTER</span>
              </div>
              <Lock size={13} className="text-blue-400"/>
            </div>
            <p className="text-xs text-blue-600/80 dark:text-blue-400/80 mb-2.5">
              Proposez un prix différent pour les achats en grande quantité. Idéal pour les grossistes et revendeurs.
            </p>
            <button onClick={() => { window.location.href = "/subscription"; }}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
              Passer à Starter →
            </button>
          </div>
        )}

        {/* Bloc promotion */}
        {canPromo ? (
          <div className="mb-4 rounded-xl border border-orange-200 dark:border-orange-800/50 bg-orange-50 dark:bg-orange-900/10 p-3.5">
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <Flame size={14} className="text-orange-500"/>
                <span className="text-sm font-semibold text-orange-800 dark:text-orange-300">Mode Promotion</span>
              </div>
              <button type="button" onClick={() => upd("isPromo", !form.isPromo)} className="flex-shrink-0">
                {form.isPromo
                  ? <ToggleRight size={26} className="text-orange-500"/>
                  : <ToggleLeft  size={26} className="text-gray-300 dark:text-gray-600"/>}
              </button>
            </div>
            <p className="text-xs text-orange-600 dark:text-orange-400 mb-2">
              Active la promo et notifie automatiquement les clients fidèles via WhatsApp.
            </p>
            {form.isPromo && (
              <div className="flex flex-col gap-3 mt-2">
                <Field label="Prix promotionnel (CFA) *">
                  <input className={inputCls} type="number" value={form.promoPrice} onChange={(e) => upd("promoPrice", e.target.value)} placeholder={`Inférieur à ${form.price || "…"}`}/>
                </Field>
                <Field label="Date de fin de promo (optionnel — laisser vide = illimitée)">
                  <input className={inputCls} type="date" value={form.promoEndDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => upd("promoEndDate", e.target.value)}/>
                </Field>
              </div>
            )}
          </div>
        ) : (
          <div className="mb-4 rounded-xl border border-orange-100 dark:border-orange-900/30 bg-orange-50/60 dark:bg-orange-900/10 p-3.5">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <Flame size={14} className="text-orange-400"/>
                <span className="text-sm font-semibold text-orange-600 dark:text-orange-400">Mode Promotion</span>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-orange-100 dark:bg-orange-900/40 text-orange-600 dark:text-orange-300">PRO</span>
              </div>
              <Lock size={13} className="text-orange-400"/>
            </div>
            <p className="text-xs text-orange-600/80 dark:text-orange-400/80 mb-2.5">
              Activez un prix promo et le bot notifie automatiquement vos clients fidèles via WhatsApp.
            </p>
            <button onClick={() => { window.location.href = "/subscription"; }}
              className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline">
              Passer à Pro →
            </button>
          </div>
        )}

        <div className="mb-4">
          <Field label="Description">
            <textarea className={`${inputCls} resize-y`} rows={2} value={form.description} onChange={(e) => upd("description", e.target.value)} placeholder="Description courte du produit…"/>
          </Field>
        </div>

        <div className="mb-6">
          <Field label={`Images produit (${existingImages.length + newFiles.length}/${MAX_IMG})`}>
            <MultiImagePicker
              existingUrls={existingImages}
              newFiles={newFiles}
              onAddFiles={(files) => setNewFiles(p => [...p, ...files])}
              onRemoveExisting={(url) => { setExistingImages(p => p.filter(u => u !== url)); setRemoveImages(p => [...p, url]); }}
              onRemoveNew={(i) => setNewFiles(p => p.filter((_, idx) => idx !== i))}
            />
          </Field>
        </div>

        <div className="flex gap-3 justify-end">
          <button onClick={onClose} className="px-5 py-2.5 rounded-xl border border-gray-200 dark:border-[#30363d] text-sm text-gray-600 dark:text-[#6e7681] hover:bg-gray-50 dark:hover:bg-[#1c2128] transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="px-5 py-2.5 rounded-xl bg-[#0a4d30] text-white text-sm font-semibold disabled:opacity-60 hover:bg-[#0d6040] transition-colors">
            {saving
              ? <span className="flex items-center gap-2"><span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"/>Enregistrement…</span>
              : "Enregistrer"
            }
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Page produits (vendeur) ──────────────────────────────────────────────────
export default function Products() {
  const { user } = useAuth();
  const [products,       setProducts]       = useState([]);
  const [loading,        setLoading]        = useState(true);
  const [showForm,       setShowForm]       = useState(false);
  const [saving,         setSaving]         = useState(false);
  const [syncing,        setSyncing]        = useState(false);
  const [showQR,         setShowQR]         = useState(false);
  const [editProduct,    setEditProduct]    = useState(null);
  const [vendorLightbox, setVendorLightbox] = useState(null);
  const [form, setForm] = useState({ name:"", description:"", price:"", stock:"", category:"Général", isPromo:false, promoPrice:"", promoEndDate:"", hasWholesale:false, wholesaleMinQty:"", wholesalePrice:"", wholesaleUnit:"" });
  const [imageFiles, setImageFiles] = useState([]); // { file, preview }[]

  const catalogUrl = user?.shopCode ? `${PUBLIC_BASE}/catalogue/${user.shopCode}` : null;

  const load = () => {
    setLoading(true);
    API.get("/products")
      .then((r) => setProducts(r.data))
      .catch(() => toast.error("Erreur de chargement"))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.name || !form.price) return toast.error("Nom et prix requis");
    setSaving(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => v && fd.append(k, v));
      imageFiles.forEach(({ file }) => fd.append("images", file));
      await API.post("/products", fd, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success("Produit ajouté ! Règle WhatsApp créée automatiquement ✅");
      setForm({ name:"", description:"", price:"", stock:"", category:"Général", isPromo:false, promoPrice:"", promoEndDate:"", hasWholesale:false, wholesaleMinQty:"", wholesalePrice:"", wholesaleUnit:"" });
      setImageFiles([]); setShowForm(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || "Erreur");
    } finally { setSaving(false); }
  };

  const toggleAvail = async (p) => {
    try {
      await API.patch(`/products/${p._id}`, { isAvailable: !p.isAvailable });
      toast.success(p.isAvailable ? "Produit désactivé — règle suspendue" : "Produit activé");
      load();
    } catch { toast.error("Erreur"); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Supprimer ce produit et sa règle automatique ?")) return;
    try {
      await API.delete(`/products/${id}`);
      toast.success("Produit et règle supprimés");
      load();
    } catch { toast.error("Erreur"); }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const r = await API.post("/products/sync");
      toast.success(r.data.message || "Synchronisation terminée !");
      load();
    } catch { toast.error("Erreur de synchronisation"); }
    finally { setSyncing(false); }
  };

  const lowStock  = products.filter((p) => p.stock !== null && p.stock > 0 && p.stock <= 3);
  const outStock  = products.filter((p) => p.stock !== null && p.stock === 0);
  const available = products.filter((p) => p.isAvailable).length;

  return (
    <div className="p-3 sm:p-6 lg:p-8 max-w-7xl mx-auto">

      {/* Modals */}
      {showQR && catalogUrl && <QRModal url={catalogUrl} shopName={user?.shopName} onClose={() => setShowQR(false)}/>}
      {editProduct && <EditProductModal product={editProduct} user={user} onClose={() => setEditProduct(null)} onSaved={load}/>}
      {vendorLightbox && <VendorLightbox images={vendorLightbox.images} initialIndex={vendorLightbox.index} onClose={() => setVendorLightbox(null)}/>}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between mb-6 gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-[#e6edf3]">Catalogue produits</h1>
          <p className="text-sm text-gray-400 dark:text-[#484f58] mt-0.5">
            {products.length} produit(s) · {available} actif(s) · chaque produit génère une règle WhatsApp
          </p>
        </div>
        <div className="flex gap-2 flex-wrap sm:flex-shrink-0 sm:justify-end">
          {catalogUrl && (
            ["starter","pro"].includes(user?.plan) ? (
              <button
                onClick={() => setShowQR(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#25D366]/40 bg-emerald-50 dark:bg-emerald-900/10 text-[#0a4d30] dark:text-emerald-400 text-xs font-medium hover:bg-emerald-100 dark:hover:bg-emerald-900/20 transition-colors"
              >
                <QrCode size={13}/> QR Catalogue
              </button>
            ) : (
              <button
                onClick={() => { window.location.href = "/subscription"; }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-200 dark:border-blue-900/40 bg-blue-50 dark:bg-blue-900/10 text-blue-500 dark:text-blue-400 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-900/20 transition-colors"
                title="Disponible à partir du plan Starter"
              >
                <Lock size={12}/> QR Catalogue <span className="text-[9px] font-bold bg-blue-100 dark:bg-blue-900/30 px-1 py-0.5 rounded">STARTER</span>
              </button>
            )
          )}
          <button
            onClick={handleSync}
            disabled={syncing}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 dark:border-[#30363d] bg-white dark:bg-[#161b22] text-xs text-gray-500 dark:text-[#6e7681] hover:bg-gray-50 dark:hover:bg-[#1c2128] transition-colors"
          >
            <RefreshCw size={13} className={syncing ? "animate-spin" : ""}/>
            {syncing ? "Sync…" : "Sync règles"}
          </button>
          <button
            onClick={() => setShowForm(!showForm)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0a4d30] text-white text-sm font-semibold hover:bg-[#0d6040] transition-colors"
          >
            <Plus size={14}/> Ajouter
          </button>
        </div>
      </div>

      {/* Alerte stock */}
      {(lowStock.length > 0 || outStock.length > 0) && (
        <div className="flex items-center gap-2.5 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 mb-5 text-xs text-amber-700 dark:text-amber-300">
          <AlertTriangle size={14} className="flex-shrink-0"/>
          <span>
            {outStock.length > 0 && <><strong>{outStock.length} produit(s) épuisé(s)</strong> · </>}
            {lowStock.length > 0 && <><strong>{lowStock.length} en stock bas</strong> (≤ 3) : {lowStock.map(p => p.name).join(", ")}</>}
          </span>
        </div>
      )}

      {/* Formulaire ajout */}
      {showForm && (
        <div className="bg-white dark:bg-[#161b22] rounded-2xl border border-gray-100 dark:border-[#30363d] shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 flex items-center justify-center">
                <Package size={16} className="text-[#25D366]"/>
              </div>
              <div>
                <div className="text-sm font-bold text-gray-900 dark:text-[#e6edf3]">Nouveau produit</div>
                <div className="text-xs text-gray-400 dark:text-[#484f58]">Une règle WhatsApp sera créée automatiquement</div>
              </div>
            </div>
            <button onClick={() => { setShowForm(false); setImageFiles([]); }} className="text-gray-400 hover:text-gray-600 transition-colors"><X size={16}/></button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <Field label="Nom du produit *">
              <input className={inputCls} value={form.name} onChange={(e) => upd("name", e.target.value)} placeholder="ex: Boubou wax taille L"/>
            </Field>
            <Field label="Catégorie">
              <input className={inputCls} value={form.category} onChange={(e) => upd("category", e.target.value)} placeholder="ex: Vêtements"/>
            </Field>
            <Field label={form.hasWholesale ? "Prix détail — à l'unité (CFA) *" : "Prix (CFA) *"}>
              <input className={inputCls} type="number" value={form.price} onChange={(e) => upd("price", e.target.value)} placeholder="14000"/>
            </Field>
            <Field label="Stock (vide = illimité)">
              <input className={inputCls} type="number" value={form.stock} onChange={(e) => upd("stock", e.target.value)} placeholder="10"/>
            </Field>
          </div>

          {/* Bloc vente en gros */}
          {["starter","pro"].includes(user?.plan) ? (
            <div className="mb-4 rounded-xl border border-blue-200 dark:border-blue-800/50 bg-blue-50 dark:bg-blue-900/10 p-3.5">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <Package size={14} className="text-blue-500"/>
                  <span className="text-sm font-semibold text-blue-800 dark:text-blue-300">Vente en gros</span>
                </div>
                <button type="button" onClick={() => upd("hasWholesale", !form.hasWholesale)} className="flex-shrink-0">
                  {form.hasWholesale
                    ? <ToggleRight size={26} className="text-blue-500"/>
                    : <ToggleLeft  size={26} className="text-gray-300 dark:text-gray-600"/>}
                </button>
              </div>
              <p className="text-xs text-blue-600 dark:text-blue-400 mb-2">
                Proposez un prix différent pour les achats en grande quantité.
              </p>
              {form.hasWholesale && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Unité en gros *">
                    <input className={inputCls} value={form.wholesaleUnit} onChange={(e) => upd("wholesaleUnit", e.target.value)} placeholder="ex: carton de 12, lot, douzaine"/>
                  </Field>
                  <Field label="Prix en gros (CFA) *">
                    <input className={inputCls} type="number" value={form.wholesalePrice} onChange={(e) => upd("wholesalePrice", e.target.value)} placeholder="ex: 5 000"/>
                  </Field>
                </div>
              )}
            </div>
          ) : (
            <div className="mb-4 rounded-xl border border-blue-100 dark:border-blue-900/30 bg-blue-50/60 dark:bg-blue-900/10 p-3.5">
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <Package size={14} className="text-blue-400"/>
                  <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">Vente en gros</span>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300">STARTER</span>
                </div>
                <Lock size={13} className="text-blue-400"/>
              </div>
              <p className="text-xs text-blue-600/80 dark:text-blue-400/80 mb-2.5">
                Proposez un prix différent pour les achats en grande quantité. Idéal pour les grossistes et revendeurs.
              </p>
              <button onClick={() => { window.location.href = "/subscription"; }}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                Passer à Starter →
              </button>
            </div>
          )}

          {/* Bloc promotion */}
          {user?.plan === "pro" ? (
            <div className="mb-4 rounded-xl border border-orange-200 dark:border-orange-800/50 bg-orange-50 dark:bg-orange-900/10 p-3.5">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <Flame size={14} className="text-orange-500"/>
                  <span className="text-sm font-semibold text-orange-800 dark:text-orange-300">Mode Promotion</span>
                </div>
                <button type="button" onClick={() => upd("isPromo", !form.isPromo)} className="flex-shrink-0">
                  {form.isPromo
                    ? <ToggleRight size={26} className="text-orange-500"/>
                    : <ToggleLeft  size={26} className="text-gray-300 dark:text-gray-600"/>}
                </button>
              </div>
              <p className="text-xs text-orange-600 dark:text-orange-400 mb-2">
                Active la promo et notifie automatiquement les clients fidèles via WhatsApp.
              </p>
              {form.isPromo && (
                <div className="flex flex-col gap-3 mt-2">
                  <Field label="Prix promotionnel (CFA) *">
                    <input className={inputCls} type="number" value={form.promoPrice} onChange={(e) => upd("promoPrice", e.target.value)} placeholder={`Inférieur à ${form.price || "…"}`}/>
                  </Field>
                  <Field label="Date de fin de promo (optionnel — laisser vide = illimitée)">
                    <input className={inputCls} type="date" value={form.promoEndDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => upd("promoEndDate", e.target.value)}/>
                  </Field>
                </div>
              )}
            </div>
          ) : (
            <div className="mb-4 rounded-xl border border-orange-100 dark:border-orange-900/30 bg-orange-50/60 dark:bg-orange-900/10 p-3.5">
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <Flame size={14} className="text-orange-400"/>
                  <span className="text-sm font-semibold text-orange-600 dark:text-orange-400">Mode Promotion</span>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-orange-100 dark:bg-orange-900/40 text-orange-600 dark:text-orange-300">PRO</span>
                </div>
                <Lock size={13} className="text-orange-400"/>
              </div>
              <p className="text-xs text-orange-600/80 dark:text-orange-400/80 mb-2.5">
                Activez un prix promo et le bot notifie automatiquement vos clients fidèles via WhatsApp.
              </p>
              <button onClick={() => { window.location.href = "/subscription"; }}
                className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline">
                Passer à Pro →
              </button>
            </div>
          )}

          <div className="mb-4">
            <Field label="Description">
              <textarea className={`${inputCls} resize-y`} rows={2} value={form.description} onChange={(e) => upd("description", e.target.value)} placeholder="Description courte du produit…"/>
            </Field>
          </div>

          <div className="mb-4">
            <Field label={`Images produit (${imageFiles.length}/${MAX_IMG})`}>
              <MultiImagePicker
                existingUrls={[]}
                newFiles={imageFiles}
                onAddFiles={(files) => setImageFiles(p => [...p, ...files].slice(0, MAX_IMG))}
                onRemoveExisting={() => {}}
                onRemoveNew={(i) => setImageFiles(p => p.filter((_, idx) => idx !== i))}
              />
            </Field>
          </div>

          {form.name && form.price && (
            <div className="mb-5 p-3.5 bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-800/40 rounded-xl">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0a4d30] dark:text-emerald-400 mb-2">
                <Zap size={11}/> Règle WhatsApp qui sera créée :
              </div>
              <div className="text-xs text-gray-600 dark:text-[#8b949e] mb-1">
                <strong>Mots-clés :</strong>{" "}
                {[form.name.toLowerCase(), ...form.name.toLowerCase().split(" ").filter(w=>w.length>3), form.category.toLowerCase()].filter(Boolean).slice(0,5).join(", ")}
              </div>
              <div className="text-xs text-gray-600 dark:text-[#8b949e]">
                <strong>Réponse :</strong> "📦 {form.name} — 💰 {Number(form.price||0).toLocaleString("fr-FR")} CFA ✅ Disponible…"
              </div>
            </div>
          )}

          <div className="flex gap-3 justify-end">
            <button onClick={() => { setShowForm(false); setImageFiles([]); }} className="px-5 py-2.5 rounded-xl border border-gray-200 dark:border-[#30363d] text-sm text-gray-600 dark:text-[#6e7681] hover:bg-gray-50 dark:hover:bg-[#1c2128] transition-colors">Annuler</button>
            <button onClick={handleSave} disabled={saving} className="px-5 py-2.5 rounded-xl bg-[#0a4d30] text-white text-sm font-semibold disabled:opacity-60 hover:bg-[#0d6040] transition-colors flex items-center gap-2">
              {saving ? <><span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"/>Enregistrement…</> : "Ajouter le produit"}
            </button>
          </div>
        </div>
      )}

      {/* Grille produits */}
      {loading ? (
        <div className="flex flex-col items-center gap-3 py-16">
          <div className="w-7 h-7 rounded-full border-2 border-[#25D366] border-t-transparent animate-spin"/>
          <span className="text-xs text-gray-400 dark:text-[#484f58]">Chargement…</span>
        </div>
      ) : products.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-16 bg-white dark:bg-[#161b22] rounded-2xl border border-dashed border-gray-200 dark:border-[#30363d]">
          <div className="w-16 h-16 rounded-2xl bg-gray-50 dark:bg-[#1c2128] flex items-center justify-center">
            <Package size={28} className="text-gray-300 dark:text-[#30363d]"/>
          </div>
          <div className="text-center">
            <div className="text-sm font-medium text-gray-600 dark:text-[#8b949e]">Aucun produit</div>
            <div className="text-xs text-gray-400 dark:text-[#484f58] mt-1">Ajoutez votre premier produit — une règle WhatsApp sera créée automatiquement</div>
          </div>
          <button onClick={() => setShowForm(true)} className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#25D366] text-white text-sm font-semibold hover:bg-[#1fba57] transition-colors">
            <Plus size={14}/> Ajouter un produit
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {products.map((p) => {
            const isLow = p.stock !== null && p.stock > 0 && p.stock <= 3;
            const isOut = p.stock !== null && p.stock === 0;
            const promoExpired = p.isPromo && p.promoEndDate && new Date(p.promoEndDate) < new Date();
            const daysLeft = p.isPromo && p.promoEndDate
              ? Math.ceil((new Date(p.promoEndDate) - new Date()) / 86400000)
              : null;
            return (
              <div
                key={p._id}
                className={`card-hover bg-white dark:bg-[#161b22] rounded-2xl overflow-hidden border shadow-sm flex flex-col ${
                  isOut  ? "border-red-200 dark:border-red-900/50"
                  : isLow ? "border-amber-200 dark:border-amber-800/50"
                  : "border-gray-100 dark:border-[#30363d]"
                } ${p.isAvailable ? "" : "opacity-60"}`}
              >
                {/* Image */}
                {(() => {
                  const imgs = p.images?.length > 0 ? p.images : (p.imageUrl ? [p.imageUrl] : []);
                  if (imgs.length === 0) return (
                    <div className="w-full h-36 bg-gray-100 dark:bg-[#1c2128] flex items-center justify-center flex-shrink-0">
                      <ImageOff size={26} className="text-gray-300 dark:text-[#30363d]"/>
                    </div>
                  );
                  const allUrls = imgs.map(i => `${API_BASE}${i}`);
                  return (
                    <div
                      className="relative overflow-hidden cursor-zoom-in group flex-shrink-0"
                      onClick={() => setVendorLightbox({ images: allUrls, index: 0 })}
                    >
                      <img
                        src={allUrls[0]}
                        alt={p.name}
                        className="w-full h-36 object-cover block img-zoom group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors duration-500 ease-out flex items-center justify-center">
                        <Eye size={18} className="text-white opacity-0 group-hover:opacity-100 transition-opacity duration-500 ease-out drop-shadow"/>
                      </div>
                      {imgs.length > 1 && (
                        <div className="absolute bottom-1.5 right-1.5 bg-black/60 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1">
                          <span>🖼</span>{imgs.length}
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="p-3 flex flex-col flex-1">
                  {/* Nom + dispo */}
                  <div className="flex items-start justify-between gap-1 mb-1">
                    <span className="text-sm font-semibold text-gray-800 dark:text-[#e6edf3] leading-tight flex-1 line-clamp-2">{p.name}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium flex-shrink-0 ml-1 ${
                      p.isAvailable
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400"
                        : "bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500"
                    }`}>
                      {p.isAvailable ? "Dispo" : "Off"}
                    </span>
                  </div>

                  <div className="text-[10px] text-gray-400 dark:text-[#484f58] mb-1.5">{p.category}</div>

                  {p.isPromo && p.promoPrice && !promoExpired ? (
                    <div className="mb-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-base font-bold text-orange-500">
                          <Amt n={p.promoPrice||0} />
                        </span>
                        <span className="text-xs text-gray-400 line-through"><Amt n={p.price||0} /></span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[9px] font-bold bg-orange-500 text-white px-1.5 py-0.5 rounded-full mt-0.5">
                        <Flame size={8}/> PROMO{daysLeft !== null ? ` · J-${daysLeft}` : ""}
                      </span>
                    </div>
                  ) : (
                    <div className="mb-2">
                      <div className="text-base font-bold text-[#0a4d30] dark:text-emerald-400">
                        <Amt n={p.price||0} />
                      </div>
                      {promoExpired && (
                        <span className="inline-flex items-center gap-1 text-[9px] font-bold bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 rounded-full mt-0.5">
                          Promo expirée
                        </span>
                      )}
                    </div>
                  )}

                  {p.hasWholesale && p.wholesalePrice && p.wholesaleMinQty && (
                    <div className="flex items-center gap-1 text-[10px] text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 px-2 py-0.5 rounded-lg mb-1.5 w-fit">
                      📦 Gros ≥{p.wholesaleMinQty} : <Amt n={p.wholesalePrice} suffix={`F/${p.wholesaleUnit || "lot"}`} />
                    </div>
                  )}

                  {p.stock !== null && (
                    <div className="flex items-center gap-1.5 mb-2">
                      <span className={`text-xs ${isOut ? "text-red-500 dark:text-red-400" : isLow ? "text-amber-600 dark:text-amber-400" : "text-gray-400 dark:text-[#484f58]"}`}>
                        Stock : {p.stock}
                      </span>
                      {isOut && <span className="text-[9px] bg-red-50 text-red-500 dark:bg-red-900/20 dark:text-red-400 px-1.5 py-0.5 rounded-full font-bold">ÉPUISÉ</span>}
                      {isLow && <span className="text-[9px] bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400 px-1.5 py-0.5 rounded-full font-bold">BAS</span>}
                    </div>
                  )}

                  {/* Règle auto */}
                  <div className="mb-auto">
                    {p.autoReplyId ? (
                      <div className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium ${
                        p.autoReplyId.isActive
                          ? "bg-emerald-50 dark:bg-emerald-900/10 text-emerald-700 dark:text-emerald-400"
                          : "bg-gray-100 dark:bg-gray-800 text-gray-400"
                      }`}>
                        <Zap size={9}/>
                        <span>Règle {p.autoReplyId.isActive ? "active" : "suspendue"} · {p.autoReplyId.triggerCount||0}×</span>
                      </div>
                    ) : (
                      <div
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-900/10 text-amber-600 dark:text-amber-400 text-[10px] cursor-pointer hover:bg-amber-100 transition-colors"
                        onClick={handleSync}
                      >
                        <Zap size={9}/>
                        <span>Pas de règle — Sync règles</span>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-gray-50 dark:border-[#21262d]">
                    <button
                      onClick={() => toggleAvail(p)}
                      className={`flex items-center gap-1 text-xs transition-opacity hover:opacity-70 ${p.isAvailable ? "text-[#25D366]" : "text-gray-400 dark:text-[#484f58]"}`}
                    >
                      {p.isAvailable ? <ToggleRight size={16}/> : <ToggleLeft size={16}/>}
                      {p.isAvailable ? "Actif" : "Inactif"}
                    </button>
                    <div className="flex gap-1">
                      <button
                        onClick={() => setEditProduct(p)}
                        className="p-1.5 rounded-lg text-gray-400 dark:text-[#484f58] hover:text-gray-700 dark:hover:text-[#8b949e] hover:bg-gray-100 dark:hover:bg-[#1c2128] transition-colors"
                      >
                        <Pencil size={13}/>
                      </button>
                      <button
                        onClick={() => handleDelete(p._id)}
                        className="p-1.5 rounded-lg text-gray-400 dark:text-[#484f58] hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                      >
                        <Trash2 size={13}/>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
