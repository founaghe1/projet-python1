import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Users, LayoutList, Settings, LogOut, Sun, Moon } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

const NAV = [
  { to: "/admin",          icon: Users,       label: "Clients",          end: true },
  { to: "/admin/features", icon: LayoutList,  label: "Fonctionnalités" },
  { to: "/admin/settings", icon: Settings,    label: "Paramètres" },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  return (
    <div className="flex h-screen bg-[var(--bg)]">

      {/* ── Sidebar ── couleur vert forêt WaziBot */}
      <aside className="w-56 flex flex-col shrink-0" style={{ background: "linear-gradient(180deg, #0c2317 0%, #071610 100%)", borderRight: "1px solid rgba(37,211,102,0.07)" }}>

        {/* Brand */}
        <div className="pt-5 pb-4 border-b border-white/5 flex flex-col items-center text-center">
          {/* Logo WaziBot — image complète */}
          <div
            className={`wazibot-logo-wrap ${theme === "dark" ? "wazibot-logo-dark" : ""}`}
            style={{
              height: "96px",
              width: "calc(100% - 24px)",
              backgroundImage: "url(/wazibot-logo.png)",
              backgroundSize: "cover",
              backgroundPosition: "center center",
            }}
          >
            <span className="wazibot-shimmer" />
          </div>
          {/* Texte sous le logo */}
          <div className="mt-3 px-3">
            <div className="text-white font-bold text-[13px] leading-tight">WaziBot Admin</div>
            <div className="text-[9px] mt-0.5" style={{ color: "#4d9966" }}>Panneau de contrôle</div>
          </div>
          {/* Badge rôle */}
          <div className="mt-3 mx-3 w-[calc(100%-24px)] px-2.5 py-1.5 rounded-lg" style={{ background: "rgba(37,211,102,0.08)", border: "1px solid rgba(37,211,102,0.18)" }}>
            <div className="text-[10px] font-bold tracking-wider" style={{ color: "#25D366" }}>🔐 SUPER ADMIN</div>
            <div className="text-[9px] mt-0.5 truncate" style={{ color: "#4d7a5a" }}>{user?.ownerName}</div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-2 py-3 space-y-0.5">
          {NAV.map(({ to, icon: Icon, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `group flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-200 ${
                  isActive
                    ? "text-white"
                    : "text-[#6aab82] hover:text-white hover:bg-white/10 hover:translate-x-0.5"
                }`
              }
              style={({ isActive }) =>
                isActive
                  ? { background: "linear-gradient(135deg, #1d8a4e 0%, #0f5c30 100%)", color: "#fff", boxShadow: "0 2px 12px rgba(37,211,102,0.25)" }
                  : {}
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    size={14}
                    className={`transition-colors ${isActive ? "text-[#7dffb3]" : "text-[#4d9966] group-hover:text-[#a3ffcc]"}`}
                  />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Footer */}
        <div className="px-2 pb-4 pt-3 space-y-0.5" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <button
            onClick={toggleTheme}
            className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-[13px] transition-all duration-200 text-[#6aab82] hover:text-white hover:bg-white/10 hover:translate-x-0.5"
          >
            {theme === "dark"
              ? <Sun size={14} style={{ color: "#ffe066", filter: "drop-shadow(0 0 5px rgba(255,220,50,0.9)) drop-shadow(0 0 10px rgba(255,180,0,0.6))" }} />
              : <Moon size={14} />}
            {theme === "dark" ? "Mode clair" : "Mode sombre"}
          </button>
          <button
            onClick={() => { logout(); navigate("/auth"); }}
            className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-[13px] transition-all duration-200 text-[#6aab82] hover:bg-red-500/15 hover:text-red-400 hover:translate-x-0.5"
          >
            <LogOut size={14} /> Déconnexion
          </button>
        </div>
      </aside>

      {/* ── Main content ── */}
      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
