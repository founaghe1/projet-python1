import { useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
  FileText, Download, Calendar, TrendingUp, Users, MessageSquare,
  CreditCard, ShoppingBag, Table2, Lock, ArrowRight, Star, MapPin, StickyNote,
} from "lucide-react";
import { API, useAuth } from "../context/AuthContext";

function weekAgo() { const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().split("T")[0]; }
function today()   { return new Date().toISOString().split("T")[0]; }

const PDF_CONTENTS = [
  { icon: TrendingUp,    text: "Chiffre d'affaires encaissé (commandes payées)" },
  { icon: ShoppingBag,   text: "Commandes : livrées, en cours, annulées" },
  { icon: Users,         text: "Nouveaux clients acquis sur la période" },
  { icon: MessageSquare, text: "Messages WhatsApp reçus" },
  { icon: CreditCard,    text: "Paiements Wave / Orange Money confirmés" },
  { icon: FileText,      text: "Tableau des 50 dernières commandes" },
];

const CSV_CONTENTS = [
  { icon: ShoppingBag,  text: "Toutes les commandes sans limite" },
  { icon: Table2,       text: "Référence, date, téléphone client, nom" },
  { icon: CreditCard,   text: "Montant, statut, payé, mode de paiement" },
  { icon: MapPin,       text: "Adresse de livraison" },
  { icon: Star,         text: "Note client ⭐ (si disponible)" },
  { icon: StickyNote,   text: "Notes internes" },
];

const STATUS_OPTIONS = [
  { value: "",           label: "Tous les statuts" },
  { value: "new",        label: "En attente" },
  { value: "processing", label: "En cours" },
  { value: "delivered",  label: "Livré" },
  { value: "cancelled",  label: "Annulé" },
];

export default function Reports() {
  const { user }    = useAuth();
  const navigate    = useNavigate();
  const plan        = user?.plan || "free";
  const isAdvanced  = plan === "starter" || plan === "pro";

  const [from,       setFrom]       = useState(weekAgo());
  const [to,         setTo]         = useState(today());
  const [csvStatus,  setCsvStatus]  = useState("");
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [loadingCsv, setLoadingCsv] = useState(false);

  const downloadPDF = async () => {
    setLoadingPdf(true);
    try {
      const response = await API.get(`/reports/weekly?from=${from}&to=${to}`, { responseType: "blob" });
      const url  = URL.createObjectURL(new Blob([response.data], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href     = url;
      link.download = `rapport-wazibot-${from}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Rapport PDF téléchargé !");
    } catch {
      toast.error("Erreur lors de la génération du rapport");
    } finally {
      setLoadingPdf(false);
    }
  };

  const downloadCSV = async () => {
    setLoadingCsv(true);
    try {
      const params = new URLSearchParams({ from, to });
      if (csvStatus) params.append("status", csvStatus);
      const response = await API.get(`/orders/export/csv?${params}`, { responseType: "blob" });
      const url  = URL.createObjectURL(new Blob([response.data], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href     = url;
      link.download = `commandes-wazibot-${from}-au-${to}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Export CSV téléchargé !");
    } catch {
      toast.error("Erreur lors de l'export CSV");
    } finally {
      setLoadingCsv(false);
    }
  };

  const inputCls = "px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-1)] outline-none focus:border-[#25D366] transition-colors";

  return (
    <div className="p-3 sm:p-6 max-w-2xl mx-auto space-y-5">

      {/* Header */}
      <div className="mb-1">
        <h1 className="text-lg font-semibold text-[var(--text-1)] m-0">Exports & Rapports</h1>
        <p className="text-xs text-[var(--text-3)] mt-1">PDF pour vos archives · CSV pour votre comptable</p>
      </div>

      {/* Sélection période partagée */}
      <div className="bg-[var(--surface)] rounded-2xl border border-[var(--border)] p-4">
        <p className="text-xs font-semibold text-[var(--text-2)] mb-3 flex items-center gap-1.5">
          <Calendar size={12} className="text-[var(--text-4)]"/> Période
        </p>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--text-3)] w-4">Du</span>
            <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={`${inputCls} flex-1 sm:flex-none`} />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--text-3)] w-4">Au</span>
            <input type="date" value={to}   onChange={e => setTo(e.target.value)}   className={`${inputCls} flex-1 sm:flex-none`} />
          </div>
        </div>
      </div>

      {/* ── Carte PDF ── */}
      <div className="bg-[var(--surface)] rounded-2xl border border-[var(--border)] p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 bg-emerald-100 dark:bg-emerald-900/30 rounded-xl flex items-center justify-center">
            <FileText size={18} className="text-[#3B6D11]"/>
          </div>
          <div>
            <div className="text-sm font-semibold text-[var(--text-1)]">Rapport PDF</div>
            <div className="text-[11px] text-[var(--text-3)]">Commandes · Clients · Revenus · Bot</div>
          </div>
        </div>

        <div className="flex flex-col gap-2 mb-5">
          {PDF_CONTENTS.map(({ icon: Icon, text }) => (
            <div key={text} className="flex items-center gap-3">
              <div className="w-6 h-6 bg-emerald-50 dark:bg-emerald-900/20 rounded-lg flex items-center justify-center shrink-0">
                <Icon size={11} className="text-[#25D366]"/>
              </div>
              <span className="text-xs text-[var(--text-2)]">{text}</span>
            </div>
          ))}
        </div>

        <button
          onClick={downloadPDF}
          disabled={loadingPdf}
          className={`w-full sm:w-auto flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl text-sm font-semibold transition-all ${
            loadingPdf
              ? "bg-gray-200 dark:bg-gray-700 text-gray-400 cursor-not-allowed"
              : "bg-gradient-to-r from-[#0a4d30] to-[#25D366] text-white shadow-[0_4px_14px_rgba(37,211,102,0.25)] hover:shadow-[0_6px_20px_rgba(37,211,102,0.4)] active:scale-[.97]"
          }`}
        >
          {loadingPdf
            ? <><div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin"/> Génération…</>
            : <><Download size={15}/> Télécharger le PDF</>}
        </button>
      </div>

      {/* ── Carte CSV ── */}
      <div className={`rounded-2xl border p-6 relative overflow-hidden ${
        isAdvanced
          ? "bg-[var(--surface)] border-[var(--border)]"
          : "bg-[var(--surface)] border-[var(--border)] opacity-80"
      }`}>

        {/* Badge plan */}
        <div className="flex items-center gap-3 mb-5">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${isAdvanced ? "bg-blue-100 dark:bg-blue-900/30" : "bg-gray-100 dark:bg-gray-800"}`}>
            {isAdvanced
              ? <Table2 size={18} className="text-blue-600 dark:text-blue-400"/>
              : <Lock    size={18} className="text-gray-400"/>}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[var(--text-1)]">Export CSV</span>
              {!isAdvanced && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 font-semibold">
                  Starter & Pro
                </span>
              )}
            </div>
            <div className="text-[11px] text-[var(--text-3)]">Toutes les commandes · Compatible Excel</div>
          </div>
        </div>

        {isAdvanced ? (
          <>
            {/* Filtre statut */}
            <div className="mb-5">
              <p className="text-xs text-[var(--text-3)] mb-2">Filtrer par statut</p>
              <div className="flex flex-wrap gap-2">
                {STATUS_OPTIONS.map(({ value, label }) => (
                  <button
                    key={value}
                    onClick={() => setCsvStatus(value)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${
                      csvStatus === value
                        ? "bg-blue-600 text-white border-blue-600"
                        : "border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2 mb-5">
              {CSV_CONTENTS.map(({ icon: Icon, text }) => (
                <div key={text} className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-blue-50 dark:bg-blue-900/20 rounded-lg flex items-center justify-center shrink-0">
                    <Icon size={11} className="text-blue-500"/>
                  </div>
                  <span className="text-xs text-[var(--text-2)]">{text}</span>
                </div>
              ))}
            </div>

            <button
              onClick={downloadCSV}
              disabled={loadingCsv}
              className={`w-full sm:w-auto flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl text-sm font-semibold transition-all ${
                loadingCsv
                  ? "bg-gray-200 dark:bg-gray-700 text-gray-400 cursor-not-allowed"
                  : "bg-blue-600 hover:bg-blue-700 text-white shadow-[0_4px_14px_rgba(37,99,235,0.25)] hover:shadow-[0_6px_20px_rgba(37,99,235,0.35)] active:scale-[.97]"
              }`}
            >
              {loadingCsv
                ? <><div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin"/> Export…</>
                : <><Download size={15}/> Exporter en CSV</>}
            </button>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-2 mb-5 opacity-50 pointer-events-none select-none">
              {CSV_CONTENTS.map(({ icon: Icon, text }) => (
                <div key={text} className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-gray-100 dark:bg-gray-800 rounded-lg flex items-center justify-center shrink-0">
                    <Icon size={11} className="text-gray-400"/>
                  </div>
                  <span className="text-xs text-[var(--text-3)]">{text}</span>
                </div>
              ))}
            </div>

            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 rounded-xl p-4 flex items-start gap-3">
              <Lock size={14} className="text-amber-500 mt-0.5 shrink-0"/>
              <div>
                <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1">
                  Fonctionnalité Starter & Pro
                </p>
                <p className="text-xs text-amber-700 dark:text-amber-400 mb-3">
                  Passez à un plan supérieur pour exporter toutes vos commandes en CSV et les analyser dans Excel ou Google Sheets.
                </p>
                <button
                  onClick={() => navigate("/subscription")}
                  className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100 transition-colors"
                >
                  Voir les plans <ArrowRight size={12}/>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
