import { useState, useEffect, useCallback, useRef } from "react";
import { useParams } from "react-router-dom";

const API_BASE = import.meta.env.VITE_API_URL?.replace("/api", "") || "http://localhost:4000";

// ─── Helpers ──────────────────────────────────────────────────────────────────
function normalizeCartKey(shopCode) { return `wazibot_cart_${shopCode}`; }
function loadCart(shopCode)  { try { return JSON.parse(localStorage.getItem(normalizeCartKey(shopCode)) || "[]"); } catch { return []; } }
function saveCart(shopCode, cart) { localStorage.setItem(normalizeCartKey(shopCode), JSON.stringify(cart)); }

// ─── Logo Wave ────────────────────────────────────────────────────────────────
function WaveLogo({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" fill="none">
      <rect width="44" height="44" rx="22" fill="#17C9EA"/>
      <ellipse cx="22" cy="30" rx="11" ry="13" fill="#111"/>
      <ellipse cx="22" cy="31" rx="7" ry="9" fill="white"/>
      <circle cx="22" cy="14" r="9" fill="#111"/>
      <circle cx="18.5" cy="13" r="2.4" fill="white"/>
      <circle cx="25.5" cy="13" r="2.4" fill="white"/>
      <circle cx="19"   cy="13" r="1.1" fill="#111"/>
      <circle cx="26"   cy="13" r="1.1" fill="#111"/>
      <ellipse cx="22" cy="18" rx="3.5" ry="2.2" fill="#FF8C00"/>
      <ellipse cx="17.5" cy="42" rx="4.5" ry="2.2" fill="#FF8C00"/>
      <ellipse cx="26.5" cy="42" rx="4.5" ry="2.2" fill="#FF8C00"/>
    </svg>
  );
}

// ─── Logo Orange Money ────────────────────────────────────────────────────────
function OrangeMoneyLogo({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" fill="none">
      <circle cx="22" cy="22" r="22" fill="white"/>
      <circle cx="22" cy="22" r="21" stroke="#ddd" strokeWidth="1.5"/>
      <line x1="37" y1="31" x2="17" y2="11" stroke="#111" strokeWidth="5.5" strokeLinecap="round"/>
      <polygon points="11,5 11,17 23,5" fill="#111"/>
      <line x1="7" y1="13" x2="27" y2="33" stroke="#FF6200" strokeWidth="5.5" strokeLinecap="round"/>
      <polygon points="33,39 33,27 21,39" fill="#FF6200"/>
    </svg>
  );
}

// ─── Icône WhatsApp ───────────────────────────────────────────────────────────
function WaIcon({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
    </svg>
  );
}

// ─── Modal saisie numéro WhatsApp ────────────────────────────────────────────
function PhoneModal({ onConfirm, onClose }) {
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");

  const handle = () => {
    if (!/^[+\d\s]{8,15}$/.test(phone.trim())) {
      setError("Numéro invalide (ex: +221 77 000 00 00)");
      return;
    }
    onConfirm(phone.trim());
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/60 flex items-end sm:items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden">
        <div className="px-6 pt-6 pb-5">
          <div className="text-3xl text-center mb-3">📲</div>
          <h3 className="text-base font-bold text-center text-gray-900 mb-1">Votre numéro WhatsApp</h3>
          <p className="text-xs text-gray-400 text-center mb-4 leading-relaxed">
            Pour recevoir la confirmation de votre commande et suivre votre livraison.
          </p>
          <input
            type="tel"
            autoFocus
            value={phone}
            onChange={e => { setPhone(e.target.value); setError(""); }}
            onKeyDown={e => e.key === "Enter" && handle()}
            placeholder="+221 77 000 00 00"
            className={`w-full px-4 py-3 rounded-xl border text-sm outline-none transition-colors ${
              error ? "border-red-400 bg-red-50" : "border-gray-200 focus:border-[#25D366]"
            }`}
          />
          {error && <p className="text-xs text-red-500 mt-1.5">{error}</p>}
          <button
            onClick={handle}
            className="w-full mt-3 py-3.5 rounded-xl bg-gradient-to-r from-[#128C7E] to-[#25D366] text-white font-bold text-sm shadow-[0_4px_14px_rgba(37,211,102,0.3)] hover:brightness-105 active:scale-[.98] transition-all"
          >
            Continuer →
          </button>
        </div>
        <button
          onClick={onClose}
          className="w-full py-3 text-xs text-gray-400 hover:text-gray-600 border-t border-gray-100 transition-colors"
        >
          Annuler
        </button>
      </div>
    </div>
  );
}

// ─── Lightbox multi-images ────────────────────────────────────────────────────
function ImageLightbox({ images, initialIndex = 0, onClose }) {
  const [idx, setIdx]   = useState(initialIndex);
  const touchX          = useRef(null);
  const total           = images.length;
  const hasMult         = total > 1;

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
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/[0.95]"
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
      {/* Fermer */}
      <button onClick={onClose} className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/[0.12] hover:bg-white/20 flex items-center justify-center text-white text-2xl transition-colors z-10">×</button>

      {/* Compteur */}
      {hasMult && (
        <div className="absolute top-4 left-4 z-10 flex items-center gap-1.5 bg-black/60 backdrop-blur-sm text-white text-xs font-semibold px-3 py-1.5 rounded-full">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-white/80"/>
          {idx + 1} / {total}
        </div>
      )}

      {/* Image */}
      <img
        src={images[idx]}
        alt={`Photo ${idx + 1}`}
        onClick={(e) => e.stopPropagation()}
        className="max-w-[90vw] max-h-[80vh] object-contain rounded-2xl shadow-[0_20px_80px_rgba(0,0,0,0.7)] select-none"
      />

      {/* Flèches */}
      {hasMult && (
        <>
          <button onClick={prev} className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-white/[0.12] hover:bg-white/25 flex items-center justify-center text-white text-3xl font-light transition-colors select-none">‹</button>
          <button onClick={next} className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-white/[0.12] hover:bg-white/25 flex items-center justify-center text-white text-3xl font-light transition-colors select-none">›</button>
        </>
      )}

      {/* Dots */}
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

// ─── Carte produit ────────────────────────────────────────────────────────────
function ProductCard({ product, onAdd, onImageClick, index, addedId }) {
  const [imgError,   setImgError]   = useState(false);
  const [currentImg, setCurrentImg] = useState(0);
  const allImages    = product.images?.length > 0 ? product.images : (product.imageUrl ? [product.imageUrl] : []);
  const hasMultiple  = allImages.length > 1;
  const activeUrl    = allImages[currentImg] && !imgError ? `${API_BASE}${allImages[currentImg]}` : null;
  const isAvailable  = product.stock === null || product.stock > 0;
  const isPromo      = product.isPromo && product.promoPrice && (!product.promoEndDate || new Date(product.promoEndDate) >= new Date());
  const displayPrice = isPromo ? product.promoPrice : product.price;
  const discountPct  = isPromo ? Math.round((1 - product.promoPrice / product.price) * 100) : 0;
  const promoDeadline = isPromo && product.promoEndDate
    ? new Date(product.promoEndDate).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : null;
  const justAdded = addedId === product._id;

  const goTo = (e, i) => { e.stopPropagation(); setCurrentImg(i); setImgError(false); };

  return (
    <div className={`bg-white rounded-2xl overflow-hidden flex flex-row shadow-md transition-all duration-200 ${isPromo ? "ring-2 ring-orange-400/60" : ""} ${justAdded ? "ring-2 ring-[#25D366] scale-[1.01]" : ""}`}
      style={{ animation: "fadeUp 0.4s ease both", animationDelay: `${index * 45}ms` }}>
      {/* Image */}
      <div className={`relative w-28 flex-shrink-0 ${activeUrl ? "cursor-zoom-in bg-gray-900 group overflow-hidden" : "bg-gray-100"} flex items-center justify-center`}
        onClick={() => activeUrl && onImageClick({ images: allImages.map(img => `${API_BASE}${img}`), index: currentImg })}>
        {activeUrl ? (
          <>
            <img src={activeUrl} alt={product.name} onError={() => setImgError(true)}
              className="w-full h-full object-cover block group-hover:scale-105 transition-transform duration-500"/>
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors duration-400 flex items-center justify-center">
              <div className="text-white text-lg opacity-0 group-hover:opacity-100 transition-opacity duration-300 drop-shadow">🔍</div>
            </div>
          </>
        ) : <span className="text-4xl opacity-20">📦</span>}
        <div className={`absolute top-1.5 left-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full text-white ${isAvailable ? "bg-[#25D366]/90" : "bg-red-500/90"}`}>
          {isAvailable ? "✓" : "✗"}
        </div>
        {isPromo && <div className="absolute top-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-orange-500 text-white shadow">-{discountPct}%</div>}
        {/* Dots carousel */}
        {hasMultiple && (
          <div className="absolute bottom-1.5 left-0 right-0 flex justify-center gap-1" onClick={(e) => e.stopPropagation()}>
            {allImages.map((_, i) => (
              <button key={i} type="button" onClick={(e) => goTo(e, i)}
                className={`w-1.5 h-1.5 rounded-full transition-all ${i === currentImg ? "bg-white shadow" : "bg-white/50 hover:bg-white/80"}`}/>
            ))}
          </div>
        )}
      </div>

      {/* Infos */}
      <div className="flex flex-col flex-1 p-3 gap-0.5 min-w-0">
        <div className="flex items-center justify-between gap-1 flex-wrap">
          {product.category && <span className="text-[10px] font-bold uppercase tracking-wider text-[#128C7E]">{product.category}</span>}
          {isPromo && <span className="text-[9px] font-bold text-orange-500 flex-shrink-0">🔥 PROMO{promoDeadline ? ` · ${promoDeadline}` : ""}</span>}
        </div>
        <div className="font-semibold text-sm text-gray-900 leading-snug line-clamp-1">{product.name}</div>
        {product.description && <div className="text-xs text-gray-500 leading-relaxed line-clamp-2">{product.description}</div>}
        <div className="mt-auto pt-2 flex items-end justify-between gap-2">
          <div>
            {isPromo ? (
              <>
                <div className="font-bold text-base text-orange-500 leading-tight">{displayPrice.toLocaleString("fr-FR")}<span className="text-[10px] font-medium ml-0.5">CFA</span></div>
                <div className="text-[10px] text-gray-400 line-through leading-tight">{product.price.toLocaleString("fr-FR")} CFA</div>
              </>
            ) : (
              <div className="font-bold text-base text-[#128C7E] leading-tight">{displayPrice.toLocaleString("fr-FR")}<span className="text-[10px] font-medium text-gray-400 ml-0.5">CFA</span></div>
            )}
            {product.hasWholesale && product.wholesalePrice && product.wholesaleMinQty && (
              <div className="text-xs font-medium text-blue-600 mt-0.5 leading-tight">
                📦 Gros ≥{product.wholesaleMinQty} : {product.wholesalePrice.toLocaleString("fr-FR")} CFA/{product.wholesaleUnit || "lot"}
              </div>
            )}
          </div>
          <button onClick={() => isAvailable && onAdd(product)} disabled={!isAvailable}
            className={`flex-shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all duration-200 active:scale-[.95] ${
              !isAvailable ? "bg-gray-100 text-gray-400 cursor-not-allowed"
              : justAdded ? "bg-[#25D366] text-white shadow-[0_3px_10px_rgba(37,211,102,0.4)]"
              : isPromo ? "bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-[0_3px_10px_rgba(249,115,22,0.3)] hover:brightness-105"
              : "bg-gradient-to-r from-[#128C7E] to-[#25D366] text-white shadow-[0_3px_10px_rgba(37,211,102,0.3)] hover:brightness-105"
            }`}>
            {!isAvailable ? "Épuisé" : justAdded ? "✓ Ajouté !" : <><WaIcon size={12}/> Je veux</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── CartDrawer ────────────────────────────────────────────────────────────────
function CartDrawer({ open, onClose, cart, onUpdateQty, onRemove, shopCode, shop, savedPhone }) {
  const [step,       setStep]       = useState("cart"); // cart | form | success
  const [orderRef,   setOrderRef]   = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [errors,     setErrors]     = useState({});
  const [form, setForm] = useState({ phone: savedPhone || "", name: "", address: "", paymentMethod: "wave" });

  // Reset step quand on ferme
  useEffect(() => { if (!open) { setTimeout(() => { setStep("cart"); setErrors({}); }, 300); } }, [open]);

  // Pré-remplir le téléphone dès que savedPhone est disponible
  useEffect(() => {
    if (savedPhone) setForm(f => ({ ...f, phone: f.phone || savedPhone }));
  }, [savedPhone]);


  const total      = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const totalItems = cart.reduce((s, i) => s + i.quantity, 0);

  const setField = (k, v) => { setForm(f => ({ ...f, [k]: v })); setErrors(e => ({ ...e, [k]: null })); };

  const validate = () => {
    const e = {};
    if (!form.phone.trim()) e.phone = "Numéro WhatsApp requis";
    else if (!/^[+\d\s]{8,15}$/.test(form.phone.trim())) e.phone = "Numéro invalide";
    return e;
  };

  const handleSubmit = async () => {
    const e = validate();
    if (Object.keys(e).length) { setErrors(e); return; }
    setSubmitting(true);
    try {
      const res = await fetch("/api/public/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopCode,
          items: cart.map(i => ({ name: i.name, price: i.price, quantity: i.quantity })),
          clientPhone:     form.phone.trim(),
          clientName:      form.name.trim() || null,
          deliveryAddress: form.address.trim() || null,
          paymentMethod:   form.paymentMethod,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur serveur");
      setOrderRef(data.ref);
      // Vider le panier
      saveCart(shopCode, []);
      setStep("success");
    } catch (err) {
      setErrors({ submit: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const PAYMENT_OPTIONS = [
    { value: "wave",         label: "Wave",         Logo: WaveLogo,         sub: shop?.wavePhone        || "Numéro communiqué après" },
    { value: "orange_money", label: "Orange Money", Logo: OrangeMoneyLogo,  sub: shop?.orangeMoneyPhone || "Numéro communiqué après" },
    { value: "cash",         label: "Espèces",      Logo: null,             sub: "Paiement à la livraison" },
  ];

  return (
    <>
      {/* Overlay */}
      <div className={`fixed inset-0 z-40 bg-black/50 transition-opacity duration-300 ${open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"}`} onClick={onClose}/>

      {/* Drawer */}
      <div className={`fixed inset-y-0 right-0 z-50 w-full max-w-sm bg-white flex flex-col shadow-2xl transition-transform duration-300 ease-out ${open ? "translate-x-0" : "translate-x-full"}`}>

        {/* ── Étape : Panier ── */}
        {step === "cart" && (
          <>
            <div className="flex items-center justify-between px-4 py-4 border-b border-gray-100 flex-shrink-0">
              <h2 className="font-bold text-gray-900 text-base flex items-center gap-2">
                🛒 Panier <span className="text-sm font-normal text-gray-400">({totalItems} article{totalItems > 1 ? "s" : ""})</span>
              </h2>
              <button onClick={onClose} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-gray-200 transition-colors text-lg">×</button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              {cart.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 text-center py-16">
                  <div className="text-5xl">🛒</div>
                  <p className="text-sm text-gray-400">Votre panier est vide</p>
                  <p className="text-xs text-gray-300">Cliquez sur "Je veux" pour ajouter des produits</p>
                </div>
              ) : cart.map((item) => (
                <div key={item.id} className="flex items-center gap-3 bg-gray-50 rounded-2xl p-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-800 truncate">{item.name}</p>
                    <p className="text-xs text-[#128C7E] font-bold mt-0.5">{(item.price * item.quantity).toLocaleString("fr-FR")} CFA</p>
                    <p className="text-[10px] text-gray-400">{item.price.toLocaleString("fr-FR")} CFA/u</p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button onClick={() => onUpdateQty(item.id, item.quantity - 1)}
                      className="w-7 h-7 rounded-full bg-white border border-gray-200 text-gray-600 flex items-center justify-center text-base font-bold hover:bg-gray-100 transition-colors active:scale-95">−</button>
                    <span className="w-6 text-center text-sm font-bold text-gray-800">{item.quantity}</span>
                    <button onClick={() => onUpdateQty(item.id, item.quantity + 1)}
                      className="w-7 h-7 rounded-full bg-[#25D366] text-white flex items-center justify-center text-base font-bold hover:brightness-110 transition-all active:scale-95">+</button>
                    <button onClick={() => onRemove(item.id)}
                      className="w-7 h-7 rounded-full bg-red-50 text-red-400 flex items-center justify-center text-xs hover:bg-red-100 transition-colors ml-1">✕</button>
                  </div>
                </div>
              ))}
            </div>

            {cart.length > 0 && (
              <div className="px-4 py-4 border-t border-gray-100 flex-shrink-0 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-500">Total</span>
                  <span className="text-lg font-bold text-gray-900">{total.toLocaleString("fr-FR")} <span className="text-sm font-medium text-gray-400">CFA</span></span>
                </div>

                <button onClick={() => setStep("form")}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#128C7E] to-[#25D366] text-white font-bold text-sm shadow-[0_4px_14px_rgba(37,211,102,0.35)] hover:brightness-105 active:scale-[.98] transition-all">
                  Commander →
                </button>
              </div>
            )}
          </>
        )}

        {/* ── Étape : Formulaire ── */}
        {step === "form" && (
          <>
            <div className="flex items-center gap-3 px-4 py-4 border-b border-gray-100 flex-shrink-0">
              <button onClick={() => setStep("cart")} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-gray-200 transition-colors text-base">←</button>
              <h2 className="font-bold text-gray-900 text-base flex-1">Vos informations</h2>
              <button onClick={onClose} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-gray-200 transition-colors text-lg">×</button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
              {/* Résumé commande */}
              <div className="bg-gray-50 rounded-2xl p-3">
                <p className="text-xs text-gray-400 mb-1">{totalItems} article{totalItems > 1 ? "s" : ""}</p>
                <p className="text-base font-bold text-gray-900">{total.toLocaleString("fr-FR")} <span className="text-sm font-medium text-gray-400">CFA</span></p>
              </div>

              {/* Téléphone */}
              <div>
                <label className="text-xs font-semibold text-gray-600 mb-1.5 block">Numéro WhatsApp *</label>
                <input
                  type="tel" value={form.phone} onChange={e => setField("phone", e.target.value)}
                  placeholder="Ex : 77 123 45 67"
                  className={`w-full px-4 py-3 rounded-xl border text-sm outline-none transition-colors ${errors.phone ? "border-red-400 bg-red-50" : "border-gray-200 focus:border-[#25D366]"}`}
                />
                {errors.phone && <p className="text-xs text-red-500 mt-1">{errors.phone}</p>}
              </div>

              {/* Nom */}
              <div>
                <label className="text-xs font-semibold text-gray-600 mb-1.5 block">Nom <span className="font-normal text-gray-400">(optionnel)</span></label>
                <input
                  type="text" value={form.name} onChange={e => setField("name", e.target.value)}
                  placeholder="Votre prénom ou nom"
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm outline-none focus:border-[#25D366] transition-colors"
                />
              </div>

              {/* Adresse */}
              <div>
                <label className="text-xs font-semibold text-gray-600 mb-1.5 block">Adresse de livraison <span className="font-normal text-gray-400">(optionnel)</span></label>
                <textarea
                  value={form.address} onChange={e => setField("address", e.target.value)}
                  placeholder="Quartier, rue, point de repère…"
                  rows={2}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm outline-none focus:border-[#25D366] transition-colors resize-none"
                />
              </div>

              {/* Mode de paiement */}
              <div>
                <label className="text-xs font-semibold text-gray-600 mb-2 block">Mode de paiement</label>
                <div className="space-y-2">
                  {PAYMENT_OPTIONS.map(({ value, label, Logo, sub }) => (
                    <button key={value} onClick={() => setField("paymentMethod", value)}
                      className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border-2 text-left transition-all ${
                        form.paymentMethod === value ? "border-[#25D366] bg-[#f0fdf4]" : "border-gray-100 bg-gray-50 hover:border-gray-200"
                      }`}>
                      <span className="flex-shrink-0 w-7 h-7 flex items-center justify-center">
                        {Logo ? <Logo size={26}/> : <span className="text-xl">💵</span>}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-gray-800">{label}</p>
                        <p className="text-xs text-gray-400 truncate">{sub}</p>
                      </div>
                      <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 transition-colors ${form.paymentMethod === value ? "border-[#25D366] bg-[#25D366]" : "border-gray-300"}`}>
                        {form.paymentMethod === value && <div className="w-full h-full flex items-center justify-center"><div className="w-1.5 h-1.5 rounded-full bg-white"/></div>}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {errors.submit && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-600">{errors.submit}</div>
              )}
            </div>

            <div className="px-4 py-4 border-t border-gray-100 flex-shrink-0">
              <button onClick={handleSubmit} disabled={submitting}
                className={`w-full py-3.5 rounded-2xl font-bold text-sm transition-all flex items-center justify-center gap-2 ${
                  submitting
                    ? "bg-gray-200 text-gray-400 cursor-not-allowed"
                    : "bg-gradient-to-r from-[#128C7E] to-[#25D366] text-white shadow-[0_4px_14px_rgba(37,211,102,0.35)] hover:brightness-105 active:scale-[.98]"
                }`}>
                {submitting ? <><div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin"/> Envoi…</> : "✅ Confirmer la commande"}
              </button>
            </div>
          </>
        )}

        {/* ── Étape : Succès ── */}
        {step === "success" && (
          <div className="flex flex-col items-center justify-center flex-1 px-6 text-center gap-4">
            <div className="w-20 h-20 rounded-full bg-[#f0fdf4] flex items-center justify-center text-4xl shadow-inner">✅</div>
            <div>
              <h2 className="text-xl font-bold text-gray-900 mb-1">Commande confirmée !</h2>
              <p className="text-sm text-gray-400">Réf : <span className="font-bold text-gray-700 font-mono">#{orderRef}</span></p>
            </div>

            {/* Bouton WhatsApp — reçoit la confirmation + instructions de paiement */}
            {shop?.whatsappPhone && (
              <a
                href={`https://wa.me/${shop.whatsappPhone}?text=${encodeURIComponent(`START_${shopCode}\n#${orderRef}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-2.5 py-3.5 rounded-2xl bg-[#25D366] text-white font-bold text-sm shadow-[0_4px_14px_rgba(37,211,102,0.35)] hover:brightness-105 active:scale-[.98] transition-all"
              >
                <WaIcon size={16}/> Recevoir ma confirmation WhatsApp
              </a>
            )}

            <div className="bg-gray-50 border border-gray-100 rounded-2xl p-4 text-left w-full">
              <p className="text-sm font-semibold text-gray-700 mb-1">📋 Commande enregistrée</p>
              <p className="text-xs text-gray-400 leading-relaxed">
                Cliquez sur le bouton vert pour recevoir vos instructions de paiement sur WhatsApp et suivre votre livraison.
              </p>
            </div>

            <button onClick={onClose}
              className="w-full py-3 rounded-2xl border border-gray-200 bg-white text-gray-600 font-semibold text-sm hover:bg-gray-50 active:scale-[.98] transition-all">
              Continuer mes achats
            </button>
          </div>
        )}
      </div>
    </>
  );
}

// ─── Chargement / Erreur ──────────────────────────────────────────────────────
function LoadingScreen() {
  return (
    <div className="h-screen flex flex-col items-center justify-center gap-4 bg-gradient-to-b from-[#f0fdf4] to-white">
      <div className="w-12 h-12 rounded-full border-[3px] border-[#25D366] border-t-transparent animate-spin"/>
      <p className="text-sm text-gray-500">Chargement du catalogue…</p>
    </div>
  );
}
function ErrorScreen({ message }) {
  return (
    <div className="h-screen flex flex-col items-center justify-center gap-3 p-6 bg-gray-100 text-center">
      <div className="text-6xl">😕</div>
      <h2 className="text-xl font-bold text-gray-900 mt-2">Boutique introuvable</h2>
      <p className="text-sm text-gray-500 max-w-xs leading-relaxed">{message || "Cette boutique n'existe pas ou n'est plus active."}</p>
    </div>
  );
}

// ─── Page principale ──────────────────────────────────────────────────────────
export default function CatalogPage() {
  const { shopCode }  = useParams();
  const [data,        setData]        = useState(null);
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState(null);
  const [filter,      setFilter]      = useState("Tous");
  const [lightboxImg, setLightboxImg] = useState(null);
  const [cart,        setCart]        = useState(() => loadCart(shopCode));
  const [drawerOpen,     setDrawerOpen]     = useState(false);
  const [addedId,        setAddedId]        = useState(null);
  const [savedPhone,     setSavedPhone]     = useState(() => localStorage.getItem(`wazibot_phone_${shopCode}`) || "");
  const [phoneModal,     setPhoneModal]     = useState(false);
  const [pendingProduct, setPendingProduct] = useState(null);

  useEffect(() => {
    fetch(`/api/products/shop/${shopCode}`)
      .then((r) => r.json())
      .then((d) => { if (d.error) throw new Error(d.error); setData(d); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [shopCode]);

  // Persister le panier dans localStorage
  useEffect(() => { saveCart(shopCode, cart); }, [cart, shopCode]);

  // Sauvegarde panier abandonné dès qu'on a un phone et des articles
  useEffect(() => {
    if (!savedPhone || !cart.length) return;
    const t = setTimeout(() => {
      fetch("/api/public/cart/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopCode,
          clientPhone: savedPhone,
          items: cart.map(i => ({ name: i.name, price: i.price, quantity: i.quantity })),
        }),
      }).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, [savedPhone, cart, shopCode]);

  const _doAddToCart = useCallback((product) => {
    const price = product.isPromo && product.promoPrice ? product.promoPrice : product.price;
    setCart((prev) => {
      const existing = prev.find((i) => i.id === product._id);
      if (existing) return prev.map((i) => i.id === product._id ? { ...i, quantity: i.quantity + 1 } : i);
      return [...prev, { id: product._id, name: product.name, price, quantity: 1 }];
    });
    setAddedId(product._id);
    setTimeout(() => setAddedId(null), 1200);
    setDrawerOpen(true);
  }, []);

  const addToCart = useCallback((product) => {
    if (!savedPhone) {
      setPendingProduct(product);
      setPhoneModal(true);
      return;
    }
    _doAddToCart(product);
  }, [savedPhone, _doAddToCart]);

  const handlePhoneConfirm = useCallback((phone) => {
    localStorage.setItem(`wazibot_phone_${shopCode}`, phone);
    setSavedPhone(phone);
    setPhoneModal(false);
    if (pendingProduct) {
      _doAddToCart(pendingProduct);
      setPendingProduct(null);
    }
  }, [pendingProduct, shopCode, _doAddToCart]);

  const updateQty = useCallback((id, qty) => {
    if (qty <= 0) setCart((p) => p.filter((i) => i.id !== id));
    else setCart((p) => p.map((i) => i.id === id ? { ...i, quantity: qty } : i));
  }, []);

  const removeFromCart = useCallback((id) => setCart((p) => p.filter((i) => i.id !== id)), []);

  const clearCart = useCallback(() => setCart([]), []);

  if (loading) return <LoadingScreen/>;
  if (error || !data) return <ErrorScreen message={error}/>;

  const { shop, products } = data;
  const categories = ["Tous", ...new Set(products.map((p) => p.category || "Général"))];
  const filtered   = filter === "Tous" ? products : products.filter((p) => (p.category || "Général") === filter);
  const cartCount  = cart.reduce((s, i) => s + i.quantity, 0);

  return (
    <>
    <style>{`
      @keyframes fadeUp    { from{opacity:0;transform:translateY(14px)} to{opacity:1;transform:translateY(0)} }
      @keyframes slideUp   { from{opacity:0;transform:translateY(100%)} to{opacity:1;transform:translateY(0)} }
      @keyframes cartPop   { 0%,100%{transform:scale(1)} 40%{transform:scale(1.25)} 70%{transform:scale(0.92)} }
      .scrollbar-hide{scrollbar-width:none}
      .scrollbar-hide::-webkit-scrollbar{display:none}
    `}</style>

    {/* Drawer & lightbox hors du conteneur flex — évite les conflits de stacking context */}
    {lightboxImg && <ImageLightbox images={lightboxImg.images} initialIndex={lightboxImg.index} onClose={() => setLightboxImg(null)}/>}
    {phoneModal && <PhoneModal onConfirm={handlePhoneConfirm} onClose={() => { setPhoneModal(false); setPendingProduct(null); }}/>}
    <CartDrawer
      open={drawerOpen}
      onClose={() => setDrawerOpen(false)}
      cart={cart}
      onUpdateQty={updateQty}
      onRemove={removeFromCart}
      onClear={clearCart}
      savedPhone={savedPhone}
      shopCode={shopCode}
      shop={shop}
    />

    <div className="h-screen flex flex-col bg-gray-100 font-sans">

      {/* ── Header ── */}
      <header className="flex-shrink-0 relative overflow-hidden bg-gradient-to-br from-[#075E54] via-[#128C7E] to-[#25D366] text-white text-center pb-8">
        <div className="absolute -top-10 -right-10 w-48 h-48 rounded-full bg-white/[0.08] pointer-events-none"/>
        <div className="absolute -bottom-6 -left-6 w-32 h-32 rounded-full bg-white/[0.08] pointer-events-none"/>

        <div className="relative px-5 pt-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/20 backdrop-blur-md text-2xl mb-3 shadow-lg">🛍️</div>
          <h1 className="text-xl font-bold tracking-tight mb-1" style={{ textShadow: "0 1px 4px rgba(0,0,0,0.18)" }}>{shop.name}</h1>
          {shop.city && <p className="text-sm opacity-80 mb-3">📍 {shop.city}</p>}
          <div className="inline-flex items-center gap-2 text-xs font-semibold px-4 py-1.5 rounded-full bg-white/20 backdrop-blur-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse"/>
            {products.length} produit{products.length > 1 ? "s" : ""} disponible{products.length > 1 ? "s" : ""}
          </div>
        </div>

        <div className="absolute bottom-0 left-0 right-0 leading-none" style={{ height: 20 }}>
          <svg viewBox="0 0 1200 20" preserveAspectRatio="none" className="block w-full h-full">
            <path d="M0,10 C300,20 900,0 1200,10 L1200,20 L0,20 Z" fill="#f3f4f6"/>
          </svg>
        </div>
      </header>

      {/* ── Zone scrollable ── */}
      <div className="flex-1 overflow-y-auto">
        {categories.length > 2 && (
          <div className="sticky top-0 z-10 bg-white border-b border-gray-100 shadow-sm">
            <div className="flex gap-2 px-4 py-3 overflow-x-auto scrollbar-hide">
              {categories.map((cat) => (
                <button key={cat} onClick={() => setFilter(cat)}
                  className={`flex-shrink-0 px-5 py-1.5 rounded-full text-sm font-medium cursor-pointer border-none transition-all duration-200 ${
                    filter === cat ? "bg-[#25D366] text-white shadow-[0_2px_10px_rgba(37,211,102,0.35)] scale-[1.02]" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}>
                  {cat}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="max-w-2xl mx-auto px-3.5 pt-5 pb-10">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center py-16 gap-3">
              <div className="text-5xl">📭</div>
              <p className="text-sm text-gray-400">Aucun produit dans cette catégorie</p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {filtered.map((product, i) => (
                <ProductCard key={product._id} product={product} index={i}
                  onAdd={addToCart}
                  addedId={addedId}
                  onImageClick={(data) => setLightboxImg(data)}/>
              ))}
            </div>
          )}
        </div>

        <footer className="text-center py-6 px-4 text-xs text-gray-400 border-t border-gray-200" style={{ paddingBottom: cartCount > 0 ? "96px" : undefined }}>
          {shop.plan === "pro" ? (
            <span className="font-semibold text-[#25D366]">{shop.name}</span>
          ) : (
            <>Propulsé par <span className="font-semibold text-[#25D366]">WaziBot</span>{" · "}<a href="/" className="text-[#25D366] hover:underline">Créer ma boutique</a></>
          )}
        </footer>
      </div>
    </div>

    {/* ── Barre panier flottante — masquée quand le drawer est ouvert ── */}
    {cartCount > 0 && !drawerOpen && (
      <button
        onClick={() => setDrawerOpen(true)}
        className="fixed bottom-5 left-4 right-4 z-[9998] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-[0_8px_32px_rgba(10,77,48,0.35)] active:scale-[.98] transition-all"
        style={{ background: "linear-gradient(135deg,#0a4d30 0%,#25D366 100%)", animation: "slideUp 0.35s ease" }}
      >
        {/* Badge count */}
        <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0 relative">
          <span className="text-lg">🛒</span>
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
            {cartCount}
          </span>
        </div>

        {/* Label */}
        <div className="flex-1 text-left">
          <p className="text-white font-bold text-sm leading-tight">Voir mon panier</p>
          <p className="text-white/70 text-xs">{cartCount} article{cartCount > 1 ? "s" : ""}</p>
        </div>

        {/* Total */}
        <div className="text-right flex-shrink-0">
          <p className="text-white font-bold text-sm">{cart.reduce((s, i) => s + i.price * i.quantity, 0).toLocaleString("fr-FR")} CFA</p>
          <p className="text-white/60 text-[10px]">Total</p>
        </div>

        <span className="text-white/80 text-lg flex-shrink-0">›</span>
      </button>
    )}
    </>
  );
}
