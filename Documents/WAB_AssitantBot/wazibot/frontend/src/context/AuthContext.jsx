import { createContext, useContext, useState, useEffect } from "react";
import axios from "axios";

const AuthContext = createContext(null);
const SS = "wazibot_session"; // sessionStorage — par onglet, isolé
const LS_A = "wazibot_admin"; // localStorage — persistance admin
const LS_U = "wazibot_user";  // localStorage — persistance vendeur

function getToken() {
  return sessionStorage.getItem(SS) || localStorage.getItem(LS_A) || localStorage.getItem(LS_U) || null;
}
function save(token, role) {
  sessionStorage.setItem(SS, token);
  if (role === "superadmin") localStorage.setItem(LS_A, token);
  else localStorage.setItem(LS_U, token);
}
function clear(role) {
  sessionStorage.removeItem(SS);
  if (role === "superadmin") localStorage.removeItem(LS_A);
  else localStorage.removeItem(LS_U);
  localStorage.removeItem("wazibot_token");
  localStorage.removeItem("wazibot_token_admin");
  localStorage.removeItem("wazibot_token_user");
}

const API = axios.create({ baseURL: import.meta.env.VITE_API_URL || "/api" });
API.interceptors.request.use(cfg => {
  const t = getToken();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = getToken();
    if (!t) { setLoading(false); return; }
    API.get("/auth/me", { headers: { Authorization: `Bearer ${t}` } })
      .then(r => setUser(r.data))
      .catch(() => { sessionStorage.removeItem(SS); })
      .finally(() => setLoading(false));
  }, []);

  const login = async (phone, password) => {
    const r = await API.post("/auth/login", { phone, password });
    const { token, user: u } = r.data;
    save(token, u.role);
    setUser(u);
    return u;
  };
  const loginByEmail = async (email, password) => {
    const r = await API.post("/auth/login", { email, password });
    const { token, user: u } = r.data;
    save(token, u.role);
    setUser(u);
    return u;
  };
  const register = async (data) => {
    const r = await API.post("/auth/register", data);
    save(r.data.token, "user");
    setUser(r.data.user);
    return r.data.user;
  };
  const logout = () => { clear(user?.role); setUser(null); };

  return (
    <AuthContext.Provider value={{ user, loading, login, loginByEmail, register, logout, API }}>
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() { return useContext(AuthContext); }
export { API };
