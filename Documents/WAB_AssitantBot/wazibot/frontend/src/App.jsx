import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import Layout       from "./components/Layout";
import AdminLayout  from "./components/AdminLayout";
import Auth         from "./pages/Auth";
import Overview     from "./pages/Overview";
import Messages     from "./pages/Messages";
import Orders       from "./pages/Orders";
import Clients      from "./pages/Clients";
import AutoReplies  from "./pages/AutoReplies";
import Products     from "./pages/Products";
import Payments     from "./pages/Payments";
import Reports      from "./pages/Reports";
import Settings     from "./pages/Settings";
import Subscription from "./pages/Subscription";
import Admin        from "./pages/Admin";
import AdminSettings from "./pages/AdminSettings";
import CatalogPage  from "./pages/CatalogPage";
import Broadcast    from "./pages/Broadcast";
import Livreur        from "./pages/Livreur";
import FeaturesAdmin  from "./pages/FeaturesAdmin";
import Notes          from "./pages/Notes";

function Spinner() {
  return (
    <div style={{ display:"flex",alignItems:"center",justifyContent:"center",height:"100vh",fontFamily:"system-ui",color:"#888",fontSize:14,gap:10 }}>
      <div style={{ width:18,height:18,borderRadius:"50%",border:"2px solid #25D366",borderTopColor:"transparent",animation:"spin .8s linear infinite" }}/>
      Chargement…
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}

// Guard vendeur
function UserRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user)                    return <Navigate to="/auth" replace />;
  if (user.role==="superadmin") return <Navigate to="/admin" replace />;
  return children;
}

// Guard super admin
function AdminRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user)                    return <Navigate to="/auth" replace />;
  if (user.role!=="superadmin") return <Navigate to="/overview" replace />;
  return children;
}

// Page de connexion — redirige selon le rôle
function AuthPage() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Auth />;
  if (user.role==="superadmin") return <Navigate to="/admin" replace />;
  return <Navigate to="/overview" replace />;
}

function AppInner() {
  return (
    <Routes>
      <Route path="/auth" element={<AuthPage />} />

      {/* Routes VENDEUR */}
      <Route path="/" element={<UserRoute><Layout /></UserRoute>}>
        <Route index element={<Navigate to="/overview" replace />} />
        <Route path="overview"     element={<Overview />} />
        <Route path="messages"     element={<Messages />} />
        <Route path="orders"       element={<Orders />} />
        <Route path="clients"      element={<Clients />} />
        <Route path="products"     element={<Products />} />
        <Route path="payments"     element={<Payments />} />
        <Route path="autoreplies"  element={<AutoReplies />} />
        <Route path="broadcast"    element={<Broadcast />} />
        <Route path="reports"      element={<Reports />} />
        <Route path="subscription" element={<Subscription />} />
        <Route path="settings"     element={<Settings />} />
        <Route path="notes"        element={<Notes />} />
      </Route>

      {/* Routes SUPER ADMIN */}
      <Route path="/admin" element={<AdminRoute><AdminLayout /></AdminRoute>}>
        <Route index element={<Admin />} />
        <Route path="settings"  element={<AdminSettings />} />
        <Route path="features"  element={<FeaturesAdmin />} />
      </Route>

      {/* Route PUBLIQUE — catalogue client (sans auth) */}
      <Route path="/catalogue/:shopCode" element={<CatalogPage />} />

      {/* Route PUBLIQUE — espace livreur (sans auth) */}
      <Route path="/livreur"             element={<Livreur />} />
      <Route path="/livreur/:shopCode"   element={<Livreur />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <Toaster position="top-right" toastOptions={{ style:{ fontSize:13 } }} />
          <AppInner />
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
