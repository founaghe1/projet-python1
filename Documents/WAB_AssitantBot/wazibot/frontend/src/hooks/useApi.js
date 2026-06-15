// Toutes les requêtes passent par l'instance axios de AuthContext
// qui injecte automatiquement le token JWT
export { API as default } from "../context/AuthContext";

import { API } from "../context/AuthContext";

// ─── Stats ────────────────────────────────────────────────────────────────────
export const getOverviewStats = () => API.get("/stats/overview");

// ─── Orders ───────────────────────────────────────────────────────────────────
export const getOrders        = (params) => API.get("/orders", { params });
export const getOrderStats    = ()       => API.get("/orders/stats");
export const createOrder      = (data)   => API.post("/orders", data);
export const updateOrderStatus  = (id, status) => API.patch(`/orders/${id}/status`, { status });
export const updateOrderAmount  = (id, amount, product) => API.patch(`/orders/${id}/amount`, { amount, product });
export const toggleOrderPayment = (id) => API.patch(`/orders/${id}/payment`);
export const deleteOrder              = (id) => API.delete(`/orders/${id}`);
export const confirmScreenshotPayment = (id) => API.patch(`/orders/${id}/confirm-screenshot`);
export const fetchScreenshotBlob      = (id) => API.get(`/orders/${id}/screenshot`, { responseType: "blob" });

// ─── Clients ──────────────────────────────────────────────────────────────────
export const getNewClientCount = ()  => API.get("/clients/new-count");
export const getClients = ()         => API.get("/clients");
export const getClient  = (id)       => API.get(`/clients/${id}`);
export const updateClient = (id, d)  => API.patch(`/clients/${id}`, d);

// ─── Messages ─────────────────────────────────────────────────────────────────
export const getUnreadMessageCount = ()    => API.get("/messages/unread-count");
export const getConversations    = ()         => API.get("/messages");
export const getConversation     = (phone)    => API.get(`/messages/${encodeURIComponent(phone)}`);
export const sendMessage         = (to, body) => API.post("/messages/send", { to, body });
export const fetchMessageMedia   = (id)       => API.get(`/messages/media/${id}`, { responseType: "blob" });

// ─── AutoReplies ──────────────────────────────────────────────────────────────
export const getAutoReplies    = ()        => API.get("/autoreplies");
export const createAutoReply   = (d)       => API.post("/autoreplies", d);
export const updateAutoReply   = (id, d)   => API.patch(`/autoreplies/${id}`, d);
export const deleteAutoReply   = (id)      => API.delete(`/autoreplies/${id}`);
export const seedAutoReplies   = ()        => API.post("/autoreplies/seed");

// ─── Products ─────────────────────────────────────────────────────────────────
export const getProducts    = ()       => API.get("/products");
export const deleteProduct  = (id)     => API.delete(`/products/${id}`);
export const toggleProduct  = (id, v)  => API.patch(`/products/${id}`, { isAvailable: v });

// ─── Payments ─────────────────────────────────────────────────────────────────
export const getPendingPaymentCount = ()    => API.get("/payments/pending-count");
export const getPayments      = ()          => API.get("/payments");
export const sendWaveLink     = (orderId)   => API.post("/payments/wave",   { orderId });
export const sendOrangeLink   = (orderId)   => API.post("/payments/orange", { orderId });
export const verifyPayment    = (id)        => API.post("/payments/verify", { paymentId: id });
export const deletePayment    = (id)        => API.delete(`/payments/${id}`);

// ─── Reports ──────────────────────────────────────────────────────────────────
export const downloadReport = (from, to) =>
  API.get(`/reports/weekly?from=${from}&to=${to}`, { responseType: "blob" });
