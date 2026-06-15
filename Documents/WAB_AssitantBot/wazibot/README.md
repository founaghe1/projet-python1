# 🟢 WaziBot v2 — SaaS WhatsApp pour Commerces Locaux

> Automatisez vos messages WhatsApp, gérez vos commandes, votre catalogue et vos paiements depuis un dashboard centralisé.

---

## ✅ Fonctionnalités v2

| Feature | Status |
|---------|--------|
| 🔐 Auth multi-boutiques (JWT) | ✅ |
| 💬 Bot WhatsApp auto-réponses | ✅ |
| 📦 Gestion commandes & clients | ✅ |
| 🛍️ Catalogue produits avec images | ✅ |
| 🌊 Paiements Wave & Orange Money | ✅ |
| 📡 Notifications temps réel (Socket.io) | ✅ |
| 📄 Rapports PDF hebdomadaires | ✅ |
| 📱 API WhatsApp Meta (production) | ✅ |
| 📊 Stats dashboard dynamiques | ✅ |

---

## 📁 Structure

```
wazibot/
├── backend/
│   ├── models/         Client, Message, Order, AutoReply, User, Product, Payment
│   ├── routes/         auth, webhook (twilio+meta), orders, clients, messages,
│   │                   autoreplies, stats, products, payments, reports
│   ├── services/       botService, paymentService, pdfService,
│   │                   socketService, metaService
│   ├── middleware/     auth.js (JWT)
│   ├── uploads/        images produits
│   └── server.js       Express + Socket.io + MongoDB
│
└── frontend/
    └── src/
        ├── context/    AuthContext.jsx (JWT + axios)
        ├── hooks/      useApi.js, useSocket.js (Socket.io)
        └── pages/      Auth, Overview, Messages, Orders, Clients,
                        AutoReplies, Products, Reports
```

---

## 🚀 Installation

### Backend
```bash
cd backend
cp .env.example .env    # remplir les variables
npm install
npm run dev             # → http://localhost:4000
```

### Frontend
```bash
cd frontend
npm install
npm run dev             # → http://localhost:3000
```

### Données par défaut
```bash
# Charger les 5 règles bot par défaut
curl -X POST http://localhost:4000/api/autoreplies/seed
```

---

## ⚙️ Variables d'environnement

```env
PORT=4000
MONGO_URI=mongodb://localhost:27017/wazibot
JWT_SECRET=min_32_chars_secret_key
FRONTEND_URL=http://localhost:3000

# Twilio (dev)
TWILIO_ACCOUNT_SID=ACxxx
TWILIO_AUTH_TOKEN=xxx
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886

# Meta WhatsApp API (production)
WHATSAPP_TOKEN=EAAxxxx
WHATSAPP_PHONE_ID=123456
WHATSAPP_VERIFY_TOKEN=mon_token_secret

# Paiements
WAVE_API_KEY=wave_sn_prod_xxx
WAVE_MERCHANT_ID=mon_id
ORANGE_MONEY_KEY=xxx
```

---

## 📡 Webhooks à configurer

| Service | URL | Méthode |
|---------|-----|---------|
| Twilio (dev) | `https://VOTRE_NGROK/api/webhook/twilio` | POST |
| Meta WhatsApp (prod) | `https://VOTRE_DOMAINE/api/webhook/meta` | GET + POST |
| Wave (paiements) | `https://VOTRE_DOMAINE/api/payments/webhook/wave` | POST |
| Orange Money | `https://VOTRE_DOMAINE/api/payments/webhook/orange` | POST |

---

## 💰 Plans tarifaires

| Plan | Prix | Messages/mois |
|------|------|--------------|
| Gratuit | 0 CFA | 50 |
| Starter | 5 000 CFA | 500 |
| Pro | 10 000 CFA | Illimité |

---

## 🛠️ Stack

| Couche | Tech |
|--------|------|
| Backend | Node.js + Express + Socket.io |
| Base de données | MongoDB + Mongoose |
| Auth | JWT + bcryptjs |
| WhatsApp | Twilio (dev) → Meta Cloud API (prod) |
| Paiements | Wave + Orange Money |
| PDF | PDFKit |
| Upload images | Multer |
| Frontend | React 18 + Vite + React Router |
| Temps réel | Socket.io client |

