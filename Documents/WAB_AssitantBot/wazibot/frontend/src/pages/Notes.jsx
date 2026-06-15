import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Send } from "lucide-react";
import { API } from "../context/AuthContext";
import { useSocket } from "../hooks/useSocket";
import { useAuth } from "../context/AuthContext";

export default function Notes() {
  const { user } = useAuth();
  const [notes,   setNotes]   = useState([]);
  const [msg,     setMsg]     = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);

  const load = async () => {
    try {
      const r = await API.get("/vendor-notes");
      setNotes(r.data);
    } catch { toast.error("Impossible de charger les messages"); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [notes]);

  useSocket({
    onNoteNew: (note) => {
      if (note?.fromRole !== "admin") return;
      setNotes(prev => [...prev, note]);
    },
  }, user?._id);

  const send = async () => {
    if (!msg.trim()) return;
    setSending(true);
    try {
      const r = await API.post("/vendor-notes", { message: msg.trim() });
      setNotes(prev => [...prev, r.data]);
      setMsg("");
    } catch { toast.error("Erreur d'envoi"); }
    finally { setSending(false); }
  };

  return (
    <div className="flex flex-col h-full max-w-2xl mx-auto p-6">
      <div className="mb-5">
        <h1 className="text-lg font-bold text-[var(--text-1)]">Messages Admin</h1>
        <p className="text-xs text-[var(--text-3)] mt-1">
          Communication privée entre vous et l'administration WaziBot.
        </p>
      </div>

      {/* Zone messages */}
      <div className="flex-1 overflow-y-auto bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-4 space-y-3 min-h-[400px] max-h-[calc(100vh-260px)]">
        {loading && (
          <div className="flex items-center justify-center h-full">
            <div className="w-6 h-6 border-[3px] border-[#25D366] border-t-transparent rounded-full animate-spin"/>
          </div>
        )}
        {!loading && notes.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <p className="text-3xl mb-3">💬</p>
            <p className="text-sm font-medium text-[var(--text-2)]">Aucun message pour l'instant</p>
            <p className="text-xs text-[var(--text-4)] mt-1">Posez une question à l'admin, il vous répondra ici.</p>
          </div>
        )}
        {notes.map((n, i) => {
          const isAdmin = n.fromRole === "admin";
          return (
            <div key={n._id || i} className={`flex ${isAdmin ? "justify-start" : "justify-end"}`}>
              <div className={`max-w-[78%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                isAdmin
                  ? "bg-[var(--surface-2)] text-[var(--text-1)] border border-[var(--border)] rounded-tl-sm"
                  : "bg-[#0a4d30] text-white rounded-tr-sm"
              }`}>
                {isAdmin && (
                  <p className="text-[10px] font-bold text-[#25D366] mb-1 uppercase tracking-wide">Admin WaziBot</p>
                )}
                <p className="break-words">{n.message}</p>
                <p className={`text-[10px] mt-1.5 ${isAdmin ? "text-[var(--text-4)]" : "text-white/50"} text-right`}>
                  {new Date(n.createdAt).toLocaleString("fr-FR", {
                    day: "2-digit", month: "short",
                    hour: "2-digit", minute: "2-digit",
                  })}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <div className="mt-3 flex gap-2">
        <input
          value={msg}
          onChange={e => setMsg(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          placeholder="Écrire un message à l'admin…"
          className="flex-1 px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-1)] text-sm outline-none focus:ring-2 focus:ring-[#25D366]/30 focus:border-[#25D366] transition-colors"
        />
        <button
          onClick={send}
          disabled={sending || !msg.trim()}
          className="px-5 py-3 rounded-xl bg-[#0a4d30] text-white text-sm font-medium hover:bg-[#0d6b40] disabled:opacity-50 transition-colors flex items-center gap-2 flex-shrink-0"
        >
          <Send size={14} />
          {sending ? "…" : "Envoyer"}
        </button>
      </div>
    </div>
  );
}
