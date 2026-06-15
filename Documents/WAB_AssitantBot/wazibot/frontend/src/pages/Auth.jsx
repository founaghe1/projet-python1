import { useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext";
import { API } from "../context/AuthContext";
import {
  Eye, EyeOff, Phone, Lock, User, Store, MapPin,
  ArrowRight, ArrowLeft, RefreshCw, CheckCircle, MessageCircle,
} from "lucide-react";

// ─── Helpers ─────────────────────────────────────────────────────────────────
function normalizeDisplayPhone(raw) {
  if (!raw) return "";
  const d = String(raw).replace(/\D/g, "");
  if (d.startsWith("221") && d.length === 12)
    return `+221 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`;
  return `+${d}`;
}

// ─── Shared input component ───────────────────────────────────────────────────
function Field({ icon: Icon, type = "text", placeholder, value, onChange, onKeyDown, right, autoFocus }) {
  return (
    <div className="relative">
      {Icon && (
        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-500 pointer-events-none">
          <Icon size={18} />
        </span>
      )}
      <input
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        onKeyDown={onKeyDown}
        autoFocus={autoFocus}
        className={`w-full py-3.5 rounded-xl border border-white/25 bg-white/15 text-white text-base font-medium outline-none
          placeholder:text-white/40 placeholder:font-normal transition-all
          focus:border-emerald-400/70 focus:bg-white/25 focus:ring-4 focus:ring-emerald-500/10
          hover:border-white/40 hover:bg-white/20
          ${Icon ? "pl-11" : "pl-4"} ${right ? "pr-11" : "pr-4"}`}
      />
      {right && (
        <span className="absolute right-3.5 top-1/2 -translate-y-1/2">{right}</span>
      )}
    </div>
  );
}

// ─── Password field with show/hide ────────────────────────────────────────────
function PasswordField({ placeholder, value, onChange, onKeyDown, autoFocus }) {
  const [show, setShow] = useState(false);
  return (
    <Field
      icon={Lock}
      type={show ? "text" : "password"}
      placeholder={placeholder}
      value={value}
      onChange={onChange}
      onKeyDown={onKeyDown}
      autoFocus={autoFocus}
      right={
        <button type="button" onClick={() => setShow(v => !v)}
          className="text-slate-400 hover:text-slate-600 transition-colors">
          {show ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      }
    />
  );
}

// ─── Step dots indicator ──────────────────────────────────────────────────────
function StepDots({ total, current }) {
  return (
    <div className="flex items-center justify-center gap-2 mb-6">
      {Array.from({ length: total }).map((_, i) => (
        <div key={i} className={`h-2 rounded-full transition-all duration-300 ${
          i === current - 1
            ? "w-6 bg-emerald-500"
            : i < current - 1
            ? "w-2 bg-emerald-300"
            : "w-2 bg-slate-200"
        }`} />
      ))}
    </div>
  );
}

// ─── Primary button ───────────────────────────────────────────────────────────
function Btn({ onClick, disabled, loading, children, variant = "primary" }) {
  const base = "w-full py-3 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed";
  const styles = {
    primary: "bg-emerald-500 hover:bg-emerald-600 text-white shadow-lg shadow-emerald-500/25",
    outline: "border border-white/30 text-white/80 hover:bg-white/10",
  };
  return (
    <button onClick={onClick} disabled={disabled || loading} className={`${base} ${styles[variant]}`}>
      {loading ? <RefreshCw size={15} className="animate-spin" /> : children}
    </button>
  );
}

// ─── Logo header ─────────────────────────────────────────────────────────────
function Logo({ subtitle }) {
  return (
    <div className="flex flex-col items-center mb-7">
      <div className="w-14 h-14 bg-gradient-to-br from-emerald-500 to-emerald-700 rounded-2xl flex items-center justify-center shadow-lg shadow-emerald-500/30 mb-3">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="white">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
        </svg>
      </div>
      <h1 className="text-xl font-bold text-emerald-600">WaziBot</h1>
      {subtitle && <p className="text-sm text-white/60 mt-1 text-center">{subtitle}</p>}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// REGISTER — 3 étapes
// ═════════════════════════════════════════════════════════════════════════════
function RegisterForm({ onSwitchToLogin }) {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [step,    setStep]    = useState(1);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    ownerName: "", shopName: "", city: "",
    phone: "", email: "", password: "", confirmPassword: "",
    otp: "",
  });
  const [maskedEmail, setMaskedEmail] = useState("");

  const upd = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Étape 1 → 2
  const goStep2 = () => {
    if (!form.ownerName.trim()) return toast.error("Votre nom est requis");
    if (!form.shopName.trim())  return toast.error("Le nom de la boutique est requis");
    setStep(2);
  };

  // Étape 2 : envoyer le code OTP par email
  const sendCode = async () => {
    if (!form.phone.trim())            return toast.error("Numéro de téléphone requis");
    if (!form.email.trim())            return toast.error("Email requis");
    if (!form.password)                return toast.error("Mot de passe requis");
    if (form.password.length < 6)      return toast.error("Au moins 6 caractères");
    if (form.password !== form.confirmPassword) return toast.error("Les mots de passe ne correspondent pas");

    setLoading(true);
    try {
      const { data } = await API.post("/auth/send-otp", { phone: form.phone, email: form.email });
      setMaskedEmail(data.maskedEmail || form.email);
      toast.success("Code envoyé par email !");
      setStep(3);
    } catch (err) {
      toast.error(err.response?.data?.error || "Impossible d'envoyer le code");
    } finally {
      setLoading(false);
    }
  };

  // Renvoyer le code
  const resendCode = async () => {
    setLoading(true);
    try {
      await API.post("/auth/send-otp", { phone: form.phone });
      toast.success("Nouveau code envoyé !");
    } catch (err) {
      toast.error(err.response?.data?.error || "Erreur");
    } finally {
      setLoading(false);
    }
  };

  // Étape 3 : finaliser l'inscription
  const finalize = async () => {
    if (!form.otp.trim() || form.otp.length < 6) return toast.error("Entrez le code à 6 chiffres");
    setLoading(true);
    try {
      await register({
        ownerName: form.ownerName,
        shopName:  form.shopName,
        city:      form.city || "Dakar",
        phone:     form.phone,
        email:     form.email,
        password:  form.password,
        otp:       form.otp,
      });
      toast.success("Boutique créée avec succès !");
      navigate("/overview");
    } catch (err) {
      toast.error(err.response?.data?.error || "Code invalide ou expiré");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <Logo subtitle="Créez votre boutique en quelques secondes" />
      <StepDots total={3} current={step} />

      {/* ── Étape 1 : Infos personnelles ── */}
      {step === 1 && (
        <div className="space-y-3">
          <p className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-1">Étape 1 — Votre identité</p>
          <Field icon={User} placeholder="Votre nom complet *" value={form.ownerName}
            onChange={e => upd("ownerName", e.target.value)} autoFocus />
          <Field icon={Store} placeholder="Nom de votre boutique *" value={form.shopName}
            onChange={e => upd("shopName", e.target.value)} />
          <Field icon={MapPin} placeholder="Ville / Adresse (ex: Dakar)" value={form.city}
            onChange={e => upd("city", e.target.value)}
            onKeyDown={e => e.key === "Enter" && goStep2()} />
          <Btn onClick={goStep2}>
            Suivant <ArrowRight size={15} />
          </Btn>
        </div>
      )}

      {/* ── Étape 2 : Téléphone & mot de passe ── */}
      {step === 2 && (
        <div className="space-y-3">
          <p className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-1">Étape 2 — Connexion</p>
          <Field icon={Phone} placeholder="Numéro de téléphone (ex: 701234567) *" value={form.phone}
            onChange={e => upd("phone", e.target.value)} autoFocus />
          <Field icon={MessageCircle} type="email" placeholder="Adresse email *" value={form.email}
            onChange={e => upd("email", e.target.value)} />
          <p className="text-[11px] text-white/50 -mt-1 ml-1">Le code de vérification sera envoyé sur cet email</p>
          <PasswordField placeholder="Mot de passe (min. 6 caractères) *" value={form.password}
            onChange={e => upd("password", e.target.value)} />
          <PasswordField placeholder="Confirmer le mot de passe *" value={form.confirmPassword}
            onChange={e => upd("confirmPassword", e.target.value)}
            onKeyDown={e => e.key === "Enter" && sendCode()} />
          <Btn onClick={sendCode} loading={loading}>
            <MessageCircle size={15} /> Envoyer le code par email
          </Btn>
          <Btn onClick={() => setStep(1)} variant="outline">
            <ArrowLeft size={15} /> Retour
          </Btn>
        </div>
      )}

      {/* ── Étape 3 : Vérification OTP ── */}
      {step === 3 && (
        <div className="space-y-4">
          <p className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-1">Étape 3 — Vérification</p>
          <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 flex items-start gap-2.5">
            <MessageCircle size={16} className="text-emerald-500 mt-0.5 shrink-0" />
            <p className="text-xs text-emerald-700 leading-relaxed">
              Code envoyé à <strong>{maskedEmail}</strong>. Vérifiez votre boîte mail.
            </p>
          </div>
          <div>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              placeholder="_ _ _ _ _ _"
              value={form.otp}
              onChange={e => upd("otp", e.target.value.replace(/\D/g, "").slice(0, 6))}
              onKeyDown={e => e.key === "Enter" && finalize()}
              autoFocus
              className="w-full py-4 px-4 rounded-xl border border-slate-200 bg-white text-slate-800 text-2xl font-bold
                tracking-[1em] text-center outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
            />
          </div>
          <Btn onClick={finalize} loading={loading} disabled={form.otp.length < 6}>
            <CheckCircle size={15} /> Créer ma boutique
          </Btn>
          <div className="text-center">
            <button onClick={resendCode} disabled={loading}
              className="text-xs text-emerald-600 hover:text-emerald-700 underline underline-offset-2 disabled:opacity-50">
              Renvoyer le code
            </button>
          </div>
          <Btn onClick={() => setStep(2)} variant="outline">
            <ArrowLeft size={15} /> Retour
          </Btn>
        </div>
      )}

      <p className="mt-6 text-center text-sm text-white/60">
        Déjà un compte ?{" "}
        <button onClick={onSwitchToLogin} className="text-emerald-400 font-semibold hover:text-emerald-300 underline underline-offset-2">
          Se connecter
        </button>
      </p>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// FORGOT PASSWORD — 2 étapes
// ═════════════════════════════════════════════════════════════════════════════
function ForgotForm({ onBack }) {
  const [step,        setStep]        = useState(1);
  const [loading,     setLoading]     = useState(false);
  const [phone,       setPhone]       = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [otp,         setOtp]         = useState("");
  const [newPw,       setNewPw]       = useState("");
  const [confPw,      setConfPw]      = useState("");

  const sendResetCode = async () => {
    if (!phone.trim()) return toast.error("Numéro requis");
    setLoading(true);
    try {
      const { data } = await API.post("/auth/forgot-password", { phone });
      setMaskedEmail(data.maskedEmail || "");
      toast.success(data.maskedEmail ? `Code envoyé à ${data.maskedEmail}` : "Code envoyé si ce numéro est enregistré");
      setStep(2);
    } catch (err) {
      toast.error(err.response?.data?.error || "Erreur");
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async () => {
    if (!otp || otp.length < 6) return toast.error("Code requis");
    if (!newPw || newPw.length < 6) return toast.error("Mot de passe trop court (min. 6)");
    if (newPw !== confPw) return toast.error("Les mots de passe ne correspondent pas");
    setLoading(true);
    try {
      await API.post("/auth/reset-password", { phone, otp, newPassword: newPw });
      toast.success("Mot de passe réinitialisé !");
      onBack();
    } catch (err) {
      toast.error(err.response?.data?.error || "Code invalide ou expiré");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <Logo subtitle="Réinitialisez votre mot de passe" />

      {step === 1 && (
        <div className="space-y-3">
          <p className="text-sm text-white/60 mb-4 leading-relaxed">
            Entrez votre numéro de téléphone, nous enverrons un code de réinitialisation à votre adresse email.
          </p>
          <Field icon={Phone} placeholder="Numéro WhatsApp (ex: 701234567)" value={phone}
            onChange={e => setPhone(e.target.value)}
            onKeyDown={e => e.key === "Enter" && sendResetCode()}
            autoFocus />
          <Btn onClick={sendResetCode} loading={loading}>
            <MessageCircle size={15} /> Envoyer le code
          </Btn>
          <Btn onClick={onBack} variant="outline">
            <ArrowLeft size={15} /> Retour à la connexion
          </Btn>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 flex items-start gap-2.5">
            <MessageCircle size={16} className="text-emerald-500 mt-0.5 shrink-0" />
            <p className="text-xs text-emerald-700 leading-relaxed">
              {maskedEmail
                ? <>Code envoyé à <strong>{maskedEmail}</strong>. Vérifiez votre boîte mail.</>
                : "Si ce numéro est enregistré, un code a été envoyé par email."
              }
            </p>
          </div>
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            placeholder="_ _ _ _ _ _"
            value={otp}
            onChange={e => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            autoFocus
            className="w-full py-4 px-4 rounded-xl border border-slate-200 bg-white text-slate-800 text-2xl font-bold
              tracking-[1em] text-center outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
          />
          <PasswordField placeholder="Nouveau mot de passe" value={newPw}
            onChange={e => setNewPw(e.target.value)} />
          <PasswordField placeholder="Confirmer le mot de passe" value={confPw}
            onChange={e => setConfPw(e.target.value)}
            onKeyDown={e => e.key === "Enter" && resetPassword()} />
          <Btn onClick={resetPassword} loading={loading} disabled={otp.length < 6}>
            <CheckCircle size={15} /> Réinitialiser le mot de passe
          </Btn>
          <Btn onClick={() => setStep(1)} variant="outline">
            <ArrowLeft size={15} /> Retour
          </Btn>
        </div>
      )}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// LOGIN
// ═════════════════════════════════════════════════════════════════════════════
function LoginForm({ onSwitchToRegister, onForgot }) {
  const { login } = useAuth();
  const navigate  = useNavigate();
  const [loading, setLoading] = useState(false);
  const [phone,   setPhone]   = useState("");
  const [password, setPassword] = useState("");

  const handleLogin = async () => {
    if (!phone.trim() || !password) return toast.error("Numéro et mot de passe requis");
    setLoading(true);
    try {
      const u = await login(phone, password);
      toast.success(`Bienvenue${u.shopName ? `, ${u.shopName}` : ""} !`);
      navigate(u.role === "superadmin" ? "/admin" : "/overview");
    } catch (err) {
      toast.error(err.response?.data?.error || "Identifiants incorrects");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <Logo subtitle="Connectez-vous à votre boutique" />
      <div className="space-y-3">
        <Field icon={Phone} placeholder="Numéro WhatsApp (ex: 701234567)" value={phone}
          onChange={e => setPhone(e.target.value)} autoFocus />
        <PasswordField placeholder="Mot de passe" value={password}
          onChange={e => setPassword(e.target.value)}
          onKeyDown={e => e.key === "Enter" && handleLogin()} />
        <div className="flex justify-end -mt-1">
          <button onClick={onForgot} className="text-xs text-emerald-400 hover:text-emerald-300 underline underline-offset-2">
            Mot de passe oublié ?
          </button>
        </div>
        <Btn onClick={handleLogin} loading={loading}>
          Se connecter <ArrowRight size={15} />
        </Btn>
      </div>

      <p className="mt-6 text-center text-sm text-white/60">
        Pas encore de compte ?{" "}
        <button onClick={onSwitchToRegister} className="text-emerald-400 font-semibold hover:text-emerald-300 underline underline-offset-2">
          Créer une boutique
        </button>
      </p>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// PAGE PRINCIPALE
// ═════════════════════════════════════════════════════════════════════════════
export default function AuthPage() {
  const [mode, setMode] = useState("login"); // "login" | "register" | "forgot"

  return (
    <div className="auth-page min-h-screen bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 flex items-center justify-center p-4">
      {/* Decorative blobs */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -left-40 w-96 h-96 bg-emerald-600/10 rounded-full blur-3xl" />
      </div>

      <div className="relative w-full max-w-md">
        {/* Card */}
        <div className="bg-white/10 backdrop-blur-2xl border border-white/20 rounded-3xl shadow-2xl p-8">
          {mode === "login"    && <LoginForm    onSwitchToRegister={() => setMode("register")} onForgot={() => setMode("forgot")} />}
          {mode === "register" && <RegisterForm onSwitchToLogin={() => setMode("login")} />}
          {mode === "forgot"   && <ForgotForm   onBack={() => setMode("login")} />}
        </div>

        {/* Footer */}
        <p className="text-center text-xs text-white/40 mt-4">
          © {new Date().getFullYear()} WaziBot · Assistant commercial WhatsApp
        </p>
      </div>
    </div>
  );
}
