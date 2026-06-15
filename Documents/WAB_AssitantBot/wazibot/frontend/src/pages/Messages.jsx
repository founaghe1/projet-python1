import { useEffect, useState, useRef, useCallback } from "react";
import toast from "react-hot-toast";
import { Send, Bot, User, AlertCircle, Search, MessageSquare, ArrowLeft } from "lucide-react";
import { getConversations, getConversation, sendMessage, fetchMessageMedia } from "../hooks/useApi";
import { useSocket } from "../hooks/useSocket";

// ─── Utilitaires ──────────────────────────────────────────────────────────────
function formatPhone(phone) {
  return phone.replace("whatsapp:", "");
}

function initials(phone) {
  const digits = phone.replace(/\D/g, "");
  return digits.slice(-2).toUpperCase();
}

const COLORS = [
  { bg: "#EAF3DE", c: "#3B6D11" },
  { bg: "#E6F1FB", c: "#185FA5" },
  { bg: "#FAEEDA", c: "#854F0B" },
  { bg: "#EEEDFE", c: "#534AB7" },
  { bg: "#E1F5EE", c: "#0F6E56" },
  { bg: "#FCE8E8", c: "#A32D2D" },
];
function avatarColor(phone) {
  return COLORS[phone.charCodeAt(phone.length - 1) % COLORS.length];
}

function formatSidebarTime(d) {
  if (!d) return "";
  const date = new Date(d);
  const now  = new Date();
  const diffDays = Math.floor((now - date) / 86400000);
  if (diffDays === 0) return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (diffDays === 1) return "Hier";
  if (diffDays < 7)  return date.toLocaleDateString("fr-FR", { weekday: "short" });
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
}

function tstr(d) {
  return new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function dateGroupLabel(d) {
  const date = new Date(d);
  const now  = new Date();
  const diffDays = Math.floor((now - date) / 86400000);
  if (diffDays === 0) return "Aujourd'hui";
  if (diffDays === 1) return "Hier";
  return date.toLocaleDateString("fr-FR", { weekday: "long", day: "2-digit", month: "long" });
}

// ─── MediaBubble ──────────────────────────────────────────────────────────────
const META_CDN = ["fbsbx.com", "lookaside.facebook", "whatsapp.net", "cdninstagram.com"];
const isMetaUrl = (url) => url && META_CDN.some((d) => url.includes(d));

function MediaBubble({ messageId, metaMediaId, mediaUrl }) {
  const [src,    setSrc]    = useState(null);
  const [status, setStatus] = useState(() => {
    if (!metaMediaId && isMetaUrl(mediaUrl)) return "expired";
    return "loading";
  });

  useEffect(() => {
    if (status !== "loading") return;
    let objUrl = null;
    fetchMessageMedia(messageId)
      .then((r) => { objUrl = URL.createObjectURL(r.data); setSrc(objUrl); setStatus("ok"); })
      .catch((err) => {
        const code = err?.response?.status;
        setStatus(code === 401 || code === 502 ? "expired" : "error");
      });
    return () => { if (objUrl) URL.revokeObjectURL(objUrl); };
  }, [messageId, status]);

  if (status === "loading") return <span className="text-xs text-[var(--text-4)]">📸 Chargement…</span>;
  if (status === "expired") return <span className="text-xs text-[var(--text-4)] italic">📸 Image expirée</span>;
  if (status === "error")   return <span className="text-xs text-[var(--text-4)] italic">📸 Aperçu indisponible</span>;
  return (
    <img
      src={src} alt="capture"
      className="max-w-full max-h-[220px] rounded-lg block cursor-pointer"
      onClick={() => window.open(src, "_blank")}
      title="Cliquer pour agrandir"
    />
  );
}

// ─── Page principale ──────────────────────────────────────────────────────────
export default function Messages() {
  const [convs,     setConvs]     = useState([]);
  const [selected,  setSelected]  = useState(null);
  const [messages,  setMessages]  = useState([]);
  const [input,     setInput]     = useState("");
  const [sending,   setSending]   = useState(false);
  const [lastError, setLastError] = useState(null);
  const [search,    setSearch]    = useState("");

  const bottomRef    = useRef(null);
  const feedRef      = useRef(null);
  const pollRef      = useRef(null);
  const userScrolled = useRef(false);

  // ─── Conversations ────────────────────────────────────────────────────────
  const loadConvs = useCallback(async () => {
    try {
      const r = await getConversations();
      setConvs(r.data);
    } catch {}
  }, []);

  useEffect(() => { loadConvs(); }, []);

  // ─── Messages ─────────────────────────────────────────────────────────────
  const loadMessages = useCallback(async () => {
    if (!selected) return;
    try {
      const r = await getConversation(selected);
      setMessages(r.data);
    } catch {}
  }, [selected]);

  useEffect(() => {
    setMessages([]);
    userScrolled.current = false;
    loadMessages();
    clearInterval(pollRef.current);
    pollRef.current = setInterval(loadMessages, 4000);
    return () => clearInterval(pollRef.current);
  }, [loadMessages]);

  // ─── Scroll intelligent ───────────────────────────────────────────────────
  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    userScrolled.current = el.scrollHeight - el.scrollTop - el.clientHeight > 120;
  };

  useEffect(() => {
    if (!userScrolled.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  useEffect(() => {
    if (!selected) return;
    userScrolled.current = false;
    const timer = setTimeout(() => {
      bottomRef.current?.scrollIntoView({ behavior: "instant" });
    }, 60);
    return () => clearTimeout(timer);
  }, [selected]);

  // ─── Socket ───────────────────────────────────────────────────────────────
  useSocket({
    onMessage: (data) => {
      loadConvs();
      if (data.from === selected) loadMessages();
    },
  });

  // ─── Envoi ────────────────────────────────────────────────────────────────
  const handleSend = async () => {
    if (!input.trim() || !selected || sending) return;
    const text = input.trim();
    setSending(true);
    setLastError(null);
    userScrolled.current = false;

    const optimistic = {
      _id: `opt-${Date.now()}`,
      body: text,
      direction: "outbound",
      source: "manual",
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setInput("");

    try {
      const r = await sendMessage(selected, text);
      if (!r.data.sent && r.data.saved) {
        setLastError({ message: r.data.error, hint: r.data.hint, code: r.data.twilioCode });
        toast.error("Sauvegardé mais non envoyé par WhatsApp", { duration: 5000 });
      }
    } catch (err) {
      const bd = err.response?.data;
      setLastError({ message: bd?.error || "Erreur d'envoi", hint: bd?.hint, code: bd?.twilioCode });
      if (bd?.saved) {
        toast("⚠️ Message sauvegardé mais non envoyé via WhatsApp", {
          icon: "⚠️", duration: 5000,
          style: { background: "#FAEEDA", color: "#854F0B" },
        });
      } else {
        toast.error(bd?.error || "Erreur d'envoi");
      }
    } finally {
      setSending(false);
      loadMessages();
    }
  };

  // ─── Données dérivées ─────────────────────────────────────────────────────
  const filteredConvs = convs.filter((c) =>
    !search
      || c._id.replace("whatsapp:", "").includes(search)
      || (c.lastMessage || "").toLowerCase().includes(search.toLowerCase())
  );

  const groupedMessages = messages.reduce((acc, m) => {
    const day = new Date(m.createdAt).toDateString();
    if (!acc.length || acc[acc.length - 1].day !== day) {
      acc.push({ day, label: dateGroupLabel(m.createdAt), msgs: [m] });
    } else {
      acc[acc.length - 1].msgs.push(m);
    }
    return acc;
  }, []);

  const { bg: selBg, c: selC } = selected ? avatarColor(selected) : { bg: "#EAF3DE", c: "#3B6D11" };
  const canSend = !sending && input.trim();

  return (
    <div className="flex h-full overflow-hidden bg-[var(--surface-2)]">

      {/* ══ Sidebar ══════════════════════════════════════════════════════════ */}
      {/* Mobile : plein écran quand aucune conv sélectionnée, caché sinon    */}
      {/* Desktop : toujours visible à 300px                                  */}
      <div className={`${selected ? "hidden sm:flex" : "flex"} sm:w-[300px] w-full bg-[var(--surface)] border-r border-[var(--border)] flex-col flex-shrink-0`}>

        {/* Header */}
        <div className="px-4 pt-[18px] pb-3 border-b border-[var(--border-soft)]">
          <p className="text-base font-bold text-[var(--text-1)] mb-2.5">Messages</p>
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-4)] pointer-events-none"/>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un numéro ou message…"
              className="w-full py-2 pl-8 pr-3 rounded-full border border-[var(--border)] bg-[var(--surface-2)] text-xs text-[var(--text-1)] outline-none placeholder:text-[var(--text-4)]"
            />
          </div>
        </div>

        {/* Liste conversations */}
        <div className="flex-1 overflow-y-auto">
          {filteredConvs.length === 0 && (
            <div className="py-10 px-5 text-center">
              <MessageSquare size={28} className="text-[var(--border)] mx-auto mb-2"/>
              <p className="text-sm text-[var(--text-4)]">
                {search ? "Aucun résultat" : "Aucune conversation"}
              </p>
            </div>
          )}

          {filteredConvs.map((c) => {
            const { bg, c: col } = avatarColor(c._id);
            const isSel = selected === c._id;
            return (
              <div
                key={c._id}
                onClick={() => { setSelected(c._id); setLastError(null); }}
                className={`flex items-center gap-3 px-4 py-3 cursor-pointer border-b border-[var(--border-soft)] transition-colors duration-100
                  ${isSel
                    ? "bg-[var(--conv-selected-bg)] border-l-[3px] border-l-[#25D366]"
                    : "border-l-[3px] border-l-transparent hover:bg-[var(--surface-2)]"
                  }`}
              >
                {/* Avatar */}
                <div
                  className="w-[42px] h-[42px] rounded-full flex-shrink-0 flex items-center justify-center text-[13px] font-bold"
                  style={{ background: bg, color: col }}
                >
                  {initials(c._id)}
                </div>

                {/* Infos */}
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-center">
                    <span className={`text-[13px] truncate max-w-[150px] text-[var(--text-1)] ${isSel ? "font-semibold" : "font-medium"}`}>
                      {formatPhone(c._id)}
                    </span>
                    <span className="text-[10px] text-[var(--text-4)] flex-shrink-0 ml-1.5">
                      {formatSidebarTime(c.lastTime)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 mt-0.5">
                    <span className="text-[11px] text-[var(--text-3)] truncate flex-1">
                      {c.lastMessage || "—"}
                    </span>
                    {c.unread > 0 && (
                      <span className="min-w-[18px] h-[18px] rounded-full bg-[#25D366] text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0 px-1">
                        {c.unread > 9 ? "9+" : c.unread}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-[var(--border-soft)] text-[11px] text-[var(--text-4)]">
          {convs.length} conversation{convs.length > 1 ? "s" : ""}
        </div>
      </div>

      {/* ══ Zone principale ══════════════════════════════════════════════════ */}
      {selected ? (
        <div className="flex-1 flex flex-col overflow-hidden">

          {/* Header conversation */}
          <div className="px-5 py-3 bg-[var(--surface)] border-b border-[var(--border)] flex items-center gap-3 flex-shrink-0">
            <button
              onClick={() => setSelected(null)}
              className="sm:hidden flex-shrink-0 p-1.5 -ml-1 rounded-lg text-[var(--text-3)] hover:text-[var(--text-1)] hover:bg-[var(--surface-2)] transition-colors"
            >
              <ArrowLeft size={18}/>
            </button>
            <div
              className="w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center text-[13px] font-bold"
              style={{ background: selBg, color: selC }}
            >
              {initials(selected)}
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--text-1)]">{formatPhone(selected)}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="w-[7px] h-[7px] rounded-full bg-[#25D366] flex-shrink-0"/>
                <span className="text-[11px] text-[var(--text-4)]">Client WhatsApp</span>
              </div>
            </div>
          </div>

          {/* Bannière erreur */}
          {lastError && (
            <div className="bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-800 px-[18px] py-2.5 flex gap-2.5 items-start flex-shrink-0">
              <AlertCircle size={15} className="text-amber-700 dark:text-amber-400 flex-shrink-0 mt-0.5"/>
              <div className="text-xs text-amber-700 dark:text-amber-300 flex-1">
                <p className="font-medium mb-0.5">
                  Erreur {lastError.code ? `(code ${lastError.code})` : ""} — message non envoyé via WhatsApp
                </p>
                <p className="opacity-85">{lastError.message}</p>
                {lastError.hint && (
                  <p className="mt-1 px-2 py-1 bg-black/5 rounded-md leading-relaxed">
                    💡 {lastError.hint}
                  </p>
                )}
              </div>
              <button
                onClick={() => setLastError(null)}
                className="text-amber-700 dark:text-amber-400 text-lg flex-shrink-0 bg-transparent border-0 cursor-pointer leading-none"
              >
                ×
              </button>
            </div>
          )}

          {/* Feed messages */}
          <div
            ref={feedRef}
            onScroll={handleFeedScroll}
            className="flex-1 overflow-y-auto px-6 py-4 flex flex-col bg-[var(--feed-bg)]"
          >
            {messages.length === 0 && (
              <p className="m-auto text-xs text-[var(--text-4)] text-center">Aucun message</p>
            )}

            {groupedMessages.map((group) => (
              <div key={group.day}>
                {/* Séparateur date */}
                <div className="flex justify-center my-3">
                  <span className="text-[11px] text-[var(--text-3)] bg-[var(--date-sep-bg)] px-3.5 py-0.5 rounded-full font-medium">
                    {group.label}
                  </span>
                </div>

                {/* Messages */}
                {group.msgs.map((m, idx) => {
                  const isOut   = m.direction === "outbound";
                  const isOpt   = m._id?.startsWith?.("opt-");
                  const isBot   = m.source === "bot";
                  const prev    = group.msgs[idx - 1];
                  const sameDir = prev?.direction === m.direction;

                  return (
                    <div
                      key={m._id}
                      className={`flex flex-col ${isOut ? "items-end" : "items-start"} ${sameDir ? "mt-0.5" : "mt-2.5"}`}
                    >
                      {/* Label séquence */}
                      {!sameDir && (
                        <div className="text-[10px] text-[var(--text-3)] mb-0.5 flex items-center gap-0.5">
                          {isOut
                            ? <><Bot size={9}/> {isBot ? "Bot ⚡" : "Vous"}</>
                            : <><User size={9}/> Client</>
                          }
                        </div>
                      )}

                      {/* Bulle */}
                      <div
                        className={`max-w-[68%] text-[13px] leading-snug whitespace-pre-wrap rounded-xl shadow-sm transition-opacity
                          ${m.mediaUrl ? "p-1.5" : "px-3.5 pt-2.5 pb-1.5"}
                          ${isOut
                            ? "rounded-br-[3px] bg-[#dcf8c6] text-[#1a3c1a]"
                            : "rounded-bl-[3px] bg-[var(--surface)] text-[var(--text-1)]"}
                          ${isOpt ? "opacity-60" : "opacity-100"}`}
                      >
                        {m.mediaUrl
                          ? <MediaBubble messageId={m._id} metaMediaId={m.metaMediaId} mediaUrl={m.mediaUrl}/>
                          : m.body
                        }
                        {/* Horodatage */}
                        <div className={`text-[10px] text-right mt-1 flex justify-end items-center gap-0.5
                          ${isOut ? "text-[#6aad6a]" : "text-[var(--text-4)]"}`}>
                          {isOpt ? "envoi…" : tstr(m.createdAt)}
                          {isOut && !isOpt && <span>✓</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
            <div ref={bottomRef}/>
          </div>

          {/* Zone de saisie */}
          <div className="px-4 py-3 bg-[var(--surface-2)] border-t border-[var(--border)] flex-shrink-0">
            <div className="flex gap-2 items-end">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
                }}
                onInput={(e) => {
                  e.target.style.height = "auto";
                  e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";
                }}
                placeholder="Écrire un message… (Entrée pour envoyer)"
                disabled={sending}
                rows={1}
                className={`flex-1 px-4 py-2.5 rounded-[22px] border-0 bg-[var(--surface)] text-[13px] text-[var(--text-1)] outline-none resize-none font-[inherit] leading-relaxed shadow-sm overflow-y-auto placeholder:text-[var(--text-4)] ${sending ? "opacity-70" : ""}`}
                style={{ maxHeight: 120 }}
              />
              <button
                onClick={handleSend}
                disabled={!canSend}
                className={`w-[42px] h-[42px] rounded-full border-0 flex-shrink-0 flex items-center justify-center transition-all duration-150
                  ${canSend
                    ? "bg-[#25D366] cursor-pointer shadow-[0_2px_8px_rgba(37,211,102,0.3)] hover:bg-[#1fba57]"
                    : "bg-[var(--border)] cursor-default"}`}
              >
                {sending
                  ? <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"/>
                  : <Send size={16} className={canSend ? "text-white" : "text-[var(--text-3)]"}/>
                }
              </button>
            </div>
          </div>
        </div>

      ) : (
        /* ══ Aucune conversation sélectionnée ══ */
        <div className="hidden sm:flex flex-1 flex-col items-center justify-center gap-3.5 bg-[var(--surface-2)]">
          <div className="w-20 h-20 rounded-full bg-[var(--surface)] flex items-center justify-center shadow-[0_2px_16px_rgba(0,0,0,0.08)]">
            <MessageSquare size={32} className="text-[#25D366]"/>
          </div>
          <p className="text-[17px] font-semibold text-[var(--text-2)]">Vos messages WhatsApp</p>
          <p className="text-[13px] text-[var(--text-3)] text-center max-w-[300px] leading-relaxed">
            Sélectionnez une conversation pour lire et répondre aux messages de vos clients.
          </p>
        </div>
      )}
    </div>
  );
}
