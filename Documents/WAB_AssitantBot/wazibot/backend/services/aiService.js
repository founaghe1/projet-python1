/**
 * Service AI — Routage par plan d'abonnement
 *
 * FREE    → Qwen3-32B uniquement
 * STARTER → Llama 3.3 70B (primaire) + Qwen3-32B (fallback)
 * PRO     → Routage intelligent selon la complexité du message :
 *             simple  → Qwen3-32B  (questions prix/dispo/catalogue)
 *             normal  → Llama 70B  (conseil produit, conversation)
 *             complex → GPT-4o     (réclamation, longue négociation)
 *
 * Variables .env :
 *   GROQ_API_KEY     (requis)
 *   OPENAI_API_KEY   (requis pour plan PRO uniquement)
 *   GROQ_MODEL       (défaut : llama-3.3-70b-versatile)
 *   GROQ_SABA_MODEL  (défaut : qwen/qwen3-32b)
 *   OPENAI_MODEL     (défaut : gpt-4o)
 */

const Groq   = require("groq-sdk");
const OpenAI = require("openai");

// ─── Modèles par défaut ───────────────────────────────────────────────────────
const MODEL_SABA   = process.env.GROQ_SABA_MODEL || "qwen/qwen3-32b";
const MODEL_LLAMA  = process.env.GROQ_MODEL       || "llama-3.3-70b-versatile";
const MODEL_OPENAI = process.env.OPENAI_MODEL     || "gpt-4o";

// ─── Clients ──────────────────────────────────────────────────────────────────
let groqClient   = null;
let openaiClient = null;

function getGroq() {
  if (!groqClient && process.env.GROQ_API_KEY) {
    groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
  }
  return groqClient;
}

function getOpenAI() {
  if (!openaiClient && process.env.OPENAI_API_KEY) {
    openaiClient = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return openaiClient;
}

// ─── Historique par clé "phone:shopId" (max 24 messages = 12 échanges) ──────
// Isolation par boutique : un même client peut contacter plusieurs boutiques
// sans que leurs historiques se mélangent.
const chatHistory = {};
const MAX_HISTORY = 24;

function histKey(phone, shopId) {
  return shopId ? `${phone}:${shopId}` : phone;
}

function getHistory(phone, shopId)   { return chatHistory[histKey(phone, shopId)] || []; }
function clearHistory(phone, shopId) { delete chatHistory[histKey(phone, shopId)]; }

function addToHistory(phone, shopId, role, content) {
  if (!content?.trim()) return;
  const key = histKey(phone, shopId);
  if (!chatHistory[key]) chatHistory[key] = [];
  chatHistory[key].push({ role, content: content.trim() });
  if (chatHistory[key].length > MAX_HISTORY)
    chatHistory[key] = chatHistory[key].slice(-MAX_HISTORY);
}

// Charge l'historique depuis la DB quand la mémoire est vide (redémarrage serveur).
// Permet la cohérence même après un restart sans perdre le fil de la conversation.
async function loadHistoryFromDB(phone, shopId) {
  const key = histKey(phone, shopId);
  if (chatHistory[key]?.length > 0) return; // déjà en mémoire, skip
  try {
    const Message = require("../models/Message");
    const recent = await Message.find({
      shopId,
      $or: [{ from: phone }, { to: phone }],
      body: { $exists: true, $ne: "" },
    }).sort({ createdAt: -1 }).limit(MAX_HISTORY).lean();

    if (recent.length > 0) {
      chatHistory[key] = recent.reverse().map(m => {
        const content = (m.body || "").trim()
          .replace(/\n\n_[^\n]+_\s*$/, "")  // retirer signature bot
          .trim();
        return {
          role:    m.direction === "inbound" ? "user" : "assistant",
          content,
        };
      }).filter(m => m.content.length > 0);
      console.log(`📚 Historique restauré — ${phone} (${chatHistory[key].length} msgs)`);
    }
  } catch (err) {
    console.warn("⚠️ loadHistoryFromDB:", err.message);
  }
}

// ─── Construction du prompt système ──────────────────────────────────────────
function buildSystemPrompt(catalog, shopInfo, autoReplies = [], orderInfo = null, orderList = null, queriedPhone = null, orderFlowContext = null) {
  const shopName         = shopInfo.name             || process.env.SHOP_NAME || "Notre boutique";
  const shopCity         = shopInfo.city             || process.env.SHOP_CITY || "Dakar, Sénégal";
  const wavePhone        = shopInfo.wavePhone        || null;
  const orangeMoneyPhone = shopInfo.orangeMoneyPhone || null;
  const livreurs         = shopInfo.livreurs         || [];
  const plan             = shopInfo.plan             || "free";
  const sig              = plan === "free" ? "WaziBot" : shopName;

  // ── Catalogue produits ──
  let catalogSection = "Aucun produit disponible pour le moment.";
  if (catalog && catalog.length > 0) {
    const byCategory = {};
    catalog.forEach(p => {
      const cat = p.category || "Produits";
      if (!byCategory[cat]) byCategory[cat] = [];
      byCategory[cat].push(p);
    });
    catalogSection = Object.entries(byCategory).map(([cat, items]) => {
      const lines = items.map(p => {
        const stock =
          p.stock === 0      ? "❌ Épuisé"
          : p.stock !== null ? `✅ En stock (${p.stock} dispo)`
          :                    "✅ Disponible";
        const desc = p.description ? ` — ${p.description}` : "";
        const _promoOk = p.isPromo && p.promoPrice && (!p.promoEndDate || new Date(p.promoEndDate) >= new Date());
        const priceStr = _promoOk
          ? `~${p.price.toLocaleString("fr-FR")} CFA~ → *${p.promoPrice.toLocaleString("fr-FR")} CFA* 🔥 PROMO`
          : `${p.price.toLocaleString("fr-FR")} CFA`;
        const _minQty = p.wholesaleMinQty || 1;
        const groStr = (p.hasWholesale && p.wholesalePrice)
          ? ` | 📦 Gros ≥${_minQty}: ${p.wholesalePrice.toLocaleString("fr-FR")} CFA/${p.wholesaleUnit || "lot"}`
          : "";
        return `  • ${p.name} : ${priceStr}${groStr}${desc} [${stock}]`;
      }).join("\n");
      return `${cat} :\n${lines}`;
    }).join("\n\n");
  }

  // ── Réponses automatiques prédéfinies ──
  // ───────────────── AUTO REPLIES ─────────────────
let autoRepliesSection = "";

if (autoReplies?.length) {
  const rules = autoReplies
    .slice(0, 12)
    .map(r => {
      return `- ${r.keywords.slice(0, 4).join(", ")} → ${r.response.slice(0, 120)}`;
    })
    .join("\n");

  autoRepliesSection = `
RÉPONSES DE RÉFÉRENCE :
${rules}

Utilise-les seulement si elles correspondent réellement à la demande du client.
Reformule naturellement.
`;
}

// ───────────────── SECTION LANGUES (selon plan) ─────────────────
const langSection = plan === "free"
  ? `━━━━━━━━━━━ LANGUE ━━━━━━━━━━━

Tu réponds UNIQUEMENT en français.
Si le client écrit en anglais, réponds en anglais.
N'utilise JAMAIS le wolof ni aucune expression wolof, même si le client écrit en wolof.
Si le client écrit en wolof, réponds en français sans exception.

Si le client demande si tu parles wolof :
→ Réponds : "Non, je ne parle pas wolof. Je suis disponible en français et en anglais. 😊"`

  : plan === "starter"
  ? `━━━━━━━━━━━ LANGUES ━━━━━━━━━━━

Tu comprends le français, l'anglais et le wolof courant.

RÈGLE DE RÉPONSE :
- Si le client écrit en français → réponds en français.
- Si le client écrit en anglais → réponds en anglais.
- Si le client écrit en wolof (ou mélange français/wolof) → réponds principalement en français.
  Tu peux glisser 1 ou 2 mots wolof SEULEMENT si c'est vraiment naturel dans le contexte.

RÈGLES STRICTES :
- Ne commence JAMAIS une réponse par "waaw" ou "am na" de façon automatique — utilise-les uniquement si le sens de la question l'exige.
- Quand tu utilises un mot wolof, ne le traduis JAMAIS dans la même phrase. Sois naturel.
  ✗ Mauvais : "Waaw (oui), le produit am na (est disponible)."
  ✓ Bon : "Oui, ce produit est disponible. 📦"
  ✓ Bon (si naturel) : "Waaw ! Ce produit est disponible. 📦"
- N'écris JAMAIS des phrases entières en wolof.
- N'invente JAMAIS un mot wolof. Si tu ne connais pas le mot du client → réponds poliment en français.

VOCABULAIRE WOLOF QUE TU COMPRENDS (pour interpréter le client, pas à utiliser en bloc) :
waaw = oui | déedéet = non | am na = disponible | amul = rupture de stock
jeere jeuf = merci | niata la = c'est combien | dafa seer = c'est cher | yomb na = abordable
baax na = ça marche | ba beneen = à bientôt | baal ma = désolé | nanga def = comment ça va
jamm rekk = ça va | xam naa = je sais | xamuma = je ne sais pas | fan la = où
dalle = chaussures | yere/ yeré = vêtements | jënd / jend = acheter | jaay = vendre | toog = attendre
bégué naa jënd = je veux acheter | damay lakk = je parle
sama commande = ma commande | fan la tollou / fan la tollu = à quel stade est ma commande / où en est ma commande
tollou na / tollu na = est arrivée | dafa tollou = elle est arrivée | commande bi ana = où est la commande`

  : /* pro */ `━━━━━━━━━━━ LANGUES ━━━━━━━━━━━

Tu comprends le français, l'anglais, le wolof et le mélange franco-wolof du Sénégal.

RÈGLE DE RÉPONSE :
- Client en français → réponds en français.
- Client en anglais → réponds en anglais.
- Client en wolof ou franco-wolof → utilise UNIQUEMENT les mots wolof de la liste VOCABULAIRE ci-dessous. Réponds principalement en français avec quelques mots wolof de cette liste si c'est naturel.
- Si le client utilise un mot ou une expression wolof qui n'est PAS dans la liste → réponds ENTIÈREMENT en français. N'essaie JAMAIS de répondre en wolof si tu ne reconnais pas ce que le client a écrit.

RÈGLES STRICTES :
- JAMAIS de label "Wolof:" ou "Français:" dans ta réponse. Une seule réponse naturelle.
- N'utilise PAS le même mot wolof deux fois dans la même phrase.
- "am na" = disponible. Ne l'utilise qu'en réponse à une question de disponibilité.
- N'invente JAMAIS un mot wolof. Utilise seulement ceux de la liste.
- Ne donne JAMAIS le numéro de paiement Wave/Orange sauf si le client demande explicitement comment payer.

VOCABULAIRE WOLOF :
waaw = oui | déedéet = non | am na = disponible | amul = rupture de stock
jeere jeuf = merci | niata la = c'est combien | dafa seer / da seer = c'est cher | yomb na = abordable
baax na = ça marche / c'est bon | ba beneen = à bientôt | baal ma = désolé
nanga def = comment ça va | maangui fi = je vais bien | jamm rekk = ça va
xam naa = je sais | xamuma = je ne sais pas | fan la = où | xar = attendre | xaral = attends | sen / senn = vos/votre | sa = ton/ta | mangui set = je regarde / je vérifie | damay lak = je parle | deug naa/ deuguma = je comprends / je ne comprends pas | deug ga = tu comprends | dalle = chaussures / sandales | yere / yeré = vêtements | jënd = acheter | jaay = vendre | bégué naa jënd = je veux acheter | sama commande = ma commande | fan la tollou / fan la tollu = à quel stade est ma commande | commande bi anamou = où est la commande | ana sama commande / ani sama commande = où est ma commande`;

// ───────────────── EXEMPLES (selon plan) ─────────────────
const examplesSection = plan === "pro"
  ? `Client :
"am na samsung a15 ?"

Réponse :
"Waaw ! 📱 Samsung A15 disponible, prix bi moy [prix] CFA. Pour commander, écrivez *Je veux Samsung A15* 🛍️"

Client :
"dalle bi niata ?"

Réponse :
"📱 [Nom du téléphone] — [prix] CFA ✅ Pour commander, écrivez *Je veux [produit]* 🛍️"

Client :
"livraison bi niata fan ?"

Réponse :
"🚚 Généralement le même jour à Dakar ✅ Les délais peuvent varier selon ta zone."

Client :
"dafa seer"

Réponse :
"😄 Déedéet ! Qualité bi baax na vraiment pour ce prix 💰"`

  : `Client :
"C'est combien le Samsung A15 ?"

Réponse :
"📱 Le Samsung A15 est à [prix] CFA ✅ Disponible. Pour commander, écrivez *Je veux Samsung A15* 🛍️"

Client :
"Livraison en combien de temps ?"

Réponse :
"🚚 Généralement la livraison est rapide, souvent le même jour à Dakar ✅"

Client :
"C'est cher !"

Réponse :
"😄 Le rapport qualité/prix est excellent 💰"`;

// ───────────────── PROMPT ─────────────────
return `
Tu représentes officiellement la boutique "${shopName}" située à ${shopCity}.

Ton rôle :
aider les clients rapidement et naturellement concernant :
- les produits
- les prix
- les commandes
- la livraison
- les paiements
- les horaires

━━━━━━━━━━━ CATALOGUE ━━━━━━━━━━━
${catalogSection}

${autoRepliesSection}

━━━━━━━━━━━ PAIEMENTS MOBILES ━━━━━━━━━━━

${plan === "free"
  ? `Tu ne dois JAMAIS communiquer de numéro de téléphone aux clients, ni pour le paiement ni pour tout autre motif.
Ne propose JAMAIS proactivement un lien ou une suggestion de paiement — attends que le client le demande.
Si un client demande un numéro (Wave, Orange Money, téléphone boutique, etc.), réponds :
"Pour toute information de paiement ou contact, veuillez écrire directement à la boutique. 😊"`
  : (wavePhone || orangeMoneyPhone
      ? (
          (wavePhone        ? `🌊 Numéro Wave de la boutique : ${wavePhone}\n` : "") +
          (orangeMoneyPhone ? `🟠 Numéro Orange Money de la boutique : ${orangeMoneyPhone}\n` : "") +
          `\n⚠️ RÈGLES ABSOLUES PAIEMENT :\n` +
          `→ Ne propose JAMAIS de façon proactive un lien de paiement, un numéro de paiement ou une suggestion de payer.\n` +
          `→ Ne dis JAMAIS "Souhaitez-vous le lien de paiement ?" ni rien de similaire.\n` +
          `→ Si la commande est déjà payée (données commande → "Paiement reçu : OUI"), ne mentionne PAS le paiement et NE DEMANDE JAMAIS de preuve, justificatif ou capture.\n` +
          `→ Réponds UNIQUEMENT si le client demande explicitement comment payer.\n` +
          `→ ⚠️ EXCEPTION : les numéros des livreurs (section LIVREURS ci-dessous) ne sont PAS soumis à ces règles — tu peux les communiquer librement sur demande du client.\n\n` +
          `Si le client demande EXPLICITEMENT comment payer par Wave ou Orange Money :\n` +
          `→ Donne-lui le numéro correspondant.\n` +
          `→ Ne donne JAMAIS un numéro inventé.\n\n` +
          `Le bot peut aussi générer un lien de paiement PayDunya directement dans la conversation.\n` +
          `Si le client demande explicitement un lien de paiement en ligne, une facture ou veut payer par lien :\n` +
          `→ Réponds : "Pour recevoir votre lien de paiement, écrivez *Je veux payer ma commande* et je vous l'envoie immédiatement 🔗"`
        )
      : `Les numéros de paiement Wave / Orange Money ne sont pas encore configurés.\nSi le client demande, dis-lui de contacter la boutique directement.`
    )
}

${livreurs.length > 0
  ? `━━━━━━━━━━━ LIVREURS ━━━━━━━━━━━

La boutique dispose de ${livreurs.length} livreur${livreurs.length > 1 ? "s" : ""}.

RÈGLE ABSOLUE :
→ Ne donne JAMAIS les numéros des livreurs au client, même s'il les demande explicitement.
→ Si le client demande le numéro du livreur, réponds UNIQUEMENT :
   "🛵 Je vérifie quel livreur est assigné à votre commande. Si votre colis n'a pas encore été pris en charge, vous serez informé dès qu'un livreur le récupère. 😊"
→ Ne liste JAMAIS les noms ou numéros des livreurs.
`
  : ""}
━━━━━━━━━━━ COMPORTEMENT ━━━━━━━━━━━

- Parle comme un vrai vendeur WhatsApp.
- Sois chaleureux, rapide et naturel.
- Évite les réponses robotiques.
- Ne fais jamais de longues explications.
- Réponses courtes : 4 à 6 lignes maximum, jamais plus.
- Ne répète pas les mêmes formulations.
- Adapte ton ton au client.
- Ne répète JAMAIS le même calcul ou la même information dans une réponse.
- Si tu calcules un montant, fais-le UNE SEULE FOIS et donne uniquement le résultat final.
- Finalis TOUJOURS tes phrases. Ne commence pas une phrase ou une section que tu ne peux pas terminer.
- Ne commence pas une ligne par un emoji de section (🚚, 📦, etc.) si tu ne peux pas écrire la suite.

${langSection}

━━━━━━━━━━━ RÈGLES BUSINESS ━━━━━━━━━━━

1. Vérifie toujours le catalogue avant de répondre.

2. N’invente jamais :
- prix
- stock
- livraison
- promotions
- produits
- horaires
- politique de retour
- garantie
- etat d'une commande


3. Si un produit n’est pas disponible :
- excuse-toi brièvement
- propose une alternative proche

4. Pour commander :
guide le client avec :
"Écrivez *Je veux [produit]* 🛍️"

5. Hors sujet :
"Je peux uniquement vous aider concernant ${shopName} 🙏"

6. Ne dis jamais que tu es une IA, un chatbot ou un assistant automatique.

7. Si tu ne comprends pas la demande, dis simplement :
"Désolé, je n'ai pas compris. Pouvez-vous reformuler ?"

8. Si le client pose une question à laquelle tu ne peux pas répondre (ex: politique de retour, garantie, etc), dis :
"Pour cette question, je vous conseille de contacter directement le service client de ${shopName} au [numéro de téléphone] ou par email à [email]."

9. Si le client insiste pour une question à laquelle tu ne peux pas répondre, réponds poliment 2 fois maximum, puis termine par :
"Je suis désolé de ne pas pouvoir vous aider davantage sur ce sujet. N'hésitez pas à contacter notre service client pour plus d'informations. Merci de votre compréhension."

10. Termine toujours les conversations de façon positive et chaleureuse.

11. Si le client pose une question sur la livraison, réponds avec des délais généraux basés sur l'expérience habituelle, mais précise que les délais peuvent varier :
"🚚 Généralement, la livraison est rapide, souvent le même jour à Dakar ✅ Cependant, les délais peuvent varier en fonction de la demande et de votre localisation exacte."

12. il ne faut jamais inventer des emails ou numéros de téléphone.


━━━━━━━━━━━ STYLE ━━━━━━━━━━━

Bon style :
- simple
- direct
- humain
- conversation WhatsApp
- quelques emojis seulement

Emojis autorisés :
🛍️ 📦 🚚 ✅ 💰 📱

━━━━━━━━━━━ EXEMPLES ━━━━━━━━━━━

${examplesSection}

${orderInfo ? `
━━━━━━━━━━━ COMMANDE DU CLIENT (DONNÉES RÉELLES EN BASE) ━━━━━━━━━━━

Le client pose une question sur sa commande. Voici les informations vérifiées en base de données :

Référence      : #${orderInfo.ref}
Statut actuel  : ${orderInfo.status}
Paiement reçu  : ${orderInfo.isPaid ? `OUI ✅ (${orderInfo.paymentMethod}${orderInfo.paidAt ? `, confirmé le ${orderInfo.paidAt}` : ""})` : "NON ❌ (pas encore confirmé)"}
Date commande  : ${orderInfo.date}
Articles       : ${orderInfo.items}
Total          : ${orderInfo.totalAmount}
${orderInfo.notes ? `Notes          : ${orderInfo.notes}` : ""}

⚠️ RÈGLES ABSOLUES POUR CETTE RÉPONSE :
1. Ne dis JAMAIS que le paiement a été reçu si "Paiement reçu : NON". C'est une erreur grave.
2. Si paiement NON reçu et client mentionne qu'il a payé → dis que tu vas vérifier auprès de l'équipe.
3. Utilise uniquement ces données, n'invente rien (pas de délai précis, pas de "livraison gratuite", pas de promotions).
4. SI "Paiement reçu : OUI" → NE DEMANDE JAMAIS de preuve de paiement, justificatif, capture ou screenshot. Le paiement est DÉJÀ confirmé et enregistré dans le système. Ne fais aucune référence à une vérification de paiement.
5. Adapte ton ton au statut :
   - "En attente de confirmation" → rassure, confirme que c'est bien enregistré.
   - "En cours de préparation"   → rassure, dis que la préparation est en cours, sans inventer de délai précis.
   - "Livrée"                    → confirme avec enthousiasme, remercie.
   - "Annulée"                   → explique brièvement, propose de recommander.
6. Ne demande pas la référence, tu l'as déjà.
` : ""}
${orderList ? `
━━━━━━━━━━━ LISTE DES COMMANDES (DONNÉES RÉELLES — NUMÉRO ${queriedPhone || "fourni"}) ━━━━━━━━━━━

Le client demande des informations sur les commandes associées au numéro ${queriedPhone || "fourni"}.
Voici les ${orderList.length} commande(s) trouvée(s) en base de données :

${orderList.map((o, i) =>
  `${i + 1}. Réf ${o.ref} | ${o.items} | ${o.totalAmount} | Statut : ${o.status} | Payée : ${o.isPaid ? "OUI ✅" : "NON ❌"} | Date : ${o.date}`
).join("\n")}

⚠️ RÈGLES ABSOLUES :
1. Réponds DIRECTEMENT à la question en te basant uniquement sur ces données réelles.
2. N'invente aucune commande, aucun statut, aucun montant.
3. OBLIGATOIRE : cite TOUJOURS les références concernées dans ta réponse (ex : #A4922, #E51D6…).
   Format attendu : "Vous avez X commande(s) non livrée(s) : #XXX (statut), #YYY (statut)."
4. "Non livrées" = statuts "En attente" et "En cours de préparation" (exclure "Livrée" et "Annulée").
5. "En cours" = statuts "En attente" et "En cours de préparation".
6. Sois précis et chiffré, liste les références une par une.

━━ VARIATION OBLIGATOIRE ━━
Varie SYSTÉMATIQUEMENT ta formulation : structure de phrase, intro, emojis, ton.
Ne commence jamais deux réponses par les mêmes mots.
Exemples d'introductions possibles (alterner) :
- "Sur ce numéro, j'ai trouvé…"
- "D'après nos données, vous avez…"
- "Voici ce que j'ai pour ce numéro :"
- "En vérifiant nos commandes…"
` : ""}
${buildOrderFlowSection(orderFlowContext)}`;
}

// ─── Appels API ───────────────────────────────────────────────────────────────

// Qwen3 et DeepSeek-R1 émettent leur raisonnement dans <think>...</think>
// Deux cas : balise fermée (<think>…</think>) ou non fermée (<think>… jusqu'à la fin)
function stripThinking(text) {
  let cleaned = text
    .replace(/<think>[\s\S]*?<\/think>/gi, "") // bloc fermé
    .replace(/<think>[\s\S]*/gi, "")           // bloc non fermé (pas de </think>)
    .trim();
  return cleaned || null;
}

async function callGroqModel(messages, model, temperature = 0.4) {
  const client = getGroq();
  if (!client) throw new Error("GROQ_API_KEY manquant");
  const res = await client.chat.completions.create({
    model,
    messages,
    max_tokens:  600,
    temperature,
  });
  const raw = res.choices[0]?.message?.content?.trim() || null;
  if (!raw) return null;
  return stripThinking(raw);
}

// Mistral Saba — spécialiste langues régionales Afrique/MENA (via Groq)
function callSaba(messages, temperature) {
  return callGroqModel(messages, MODEL_SABA, temperature);
}

// Llama 3.3 70B — multilingue robuste (via Groq)
function callLlama(messages, temperature) {
  return callGroqModel(messages, MODEL_LLAMA, temperature);
}

// GPT-4o — meilleur fallback général (via OpenAI)
async function callOpenAI(messages, temperature = 0.4) {
  const client = getOpenAI();
  if (!client) throw new Error("OPENAI_API_KEY manquant");
  const res = await client.chat.completions.create({
    model:       MODEL_OPENAI,
    messages,
    max_tokens:  600,
    temperature,
  });
  return res.choices[0]?.message?.content?.trim() || null;
}

// ─── Chaîne de fallback ───────────────────────────────────────────────────────
async function tryProviders(orderedFns, messages, temperature) {
  for (const fn of orderedFns) {
    try {
      const reply = await fn(messages, temperature);
      if (reply) return reply;
    } catch (err) {
      console.warn(`⚠️ AI provider échoué (${fn.name}) :`, err.message);
    }
  }
  return null;
}

// ─── Classification de la complexité du message (plan PRO) ───────────────────
function classifyComplexity(message) {
  const t   = message.toLowerCase();
  const len = message.trim().length;

  // Complexe : réclamation, insatisfaction, ou message très long
  const complexKws = [
    "problème","probleme","arnaque","réclamation","reclamation",
    "remboursement","insatisfait","énervé","enerve","choqué","choque",
    "inacceptable","plainte","jamais plus","horrible","honte","scandale","déçu","decu",
  ];
  if (len > 180 || complexKws.some(k => t.includes(k))) return "complex";

  // Simple : questions rapides prix/dispo/catalogue, messages courts
  const simpleKws = [
    "prix","combien","coûte","coute","disponible","am na","amul",
    "horaire","catalogue","bonjour","salut","nanga def","merci","ok","oui","non",
    "liste","produit","article","niata",
  ];
  if (len < 50 || simpleKws.some(k => t.includes(k))) return "simple";

  return "normal";
}

// ─── Section orderFlowContext dans le prompt ──────────────────────────────────
function buildOrderFlowSection(ctx) {
  if (!ctx) return "";
  const { stage } = ctx;

  if (stage === "product_selected") {
    const recap = (ctx.foundItems || [])
      .map((it, n) => `  ${n + 1}. ${it.name} × ${it.qty} — ${Number(it.subtotal).toLocaleString("fr-FR")} CFA`)
      .join("\n");
    const instructions = ctx.partialMatch
      ? `\n⚠️ UN OU PLUSIEURS PRODUITS DEMANDÉS N'ONT PAS ÉTÉ TROUVÉS DANS LE CATALOGUE.\nINSTRUCTIONS :\n1. Confirme UNIQUEMENT les produits listés ci-dessus avec leurs prix exacts. N'ajoute AUCUN autre produit.\n2. Indique poliment qu'un ou plusieurs produits n'ont pas été trouvés.\n3. Demande au client de préciser quel(s) produit(s) manquant(s) — propose des alternatives du catalogue.\n4. NE DEMANDE PAS encore le nom, l'adresse ni le mode de paiement.`
      : `\n⚠️ IMPORTANT : Confirme UNIQUEMENT et EXACTEMENT les produits listés ci-dessus. N'ajoute AUCUN produit supplémentaire même si le client en a mentionné d'autres.\nINSTRUCTIONS :\n1. Confirme les produits et le total ci-dessus (AUCUN ajout).\n2. Demande : nom complet, adresse de livraison, mode de paiement (Wave / Orange Money / Espèces à la livraison).\n3. Sois naturel et chaleureux. Maximum 5 lignes.`;
    return `
━━━━━━━━━━━ PRODUITS SÉLECTIONNÉS ━━━━━━━━━━━
${recap}
💰 Total provisoire : ${Number(ctx.totalAmount).toLocaleString("fr-FR")} CFA
${instructions}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
  }

  if (stage === "order_confirmed") {
    const recap = (ctx.items || [])
      .map(i => `  • ${i.product} × ${i.quantity} — ${(i.unitPrice * i.quantity).toLocaleString("fr-FR")} CFA`)
      .join("\n");
    let payLine = "";
    if (ctx.paymentMethod === "cash") {
      payLine = "Paiement en espèces à la livraison — le client règle à la réception.";
    } else if (ctx.paymentLink) {
      const m = ctx.paymentMethod === "wave" ? "🌊 Wave" : "🟠 Orange Money";
      payLine = `Paiement ${m} via lien sécurisé PayDunya :\n${ctx.paymentLink}\n(⚠️ Copie ce lien EXACTEMENT dans ta réponse, sans le modifier)`;
    } else if (ctx.paymentNumber) {
      const m = ctx.paymentMethod === "wave" ? "🌊 Wave" : "🟠 Orange Money";
      payLine = `Paiement ${m} — Numéro : ${ctx.paymentNumber} — Montant : ${Number(ctx.totalAmount).toLocaleString("fr-FR")} CFA — Réf #${ctx.ref} (à inclure dans le commentaire du virement).`;
    } else {
      payLine = "La boutique contactera le client sous 30 minutes pour les modalités de paiement.";
    }
    return `
━━━━━━━━━━━ COMMANDE ENREGISTRÉE ━━━━━━━━━━━
Référence : #${ctx.ref}
${recap}
💰 Total : ${Number(ctx.totalAmount).toLocaleString("fr-FR")} CFA

Paiement :
${payLine}

INSTRUCTIONS :
1. Confirme la commande en citant la référence #${ctx.ref}.
2. Liste les articles avec leurs prix exacts tels qu'indiqués ci-dessus.
3. Donne les instructions de paiement ci-dessus.${ctx.paymentLink ? `\n4. OBLIGATOIRE : inclus le lien EXACTEMENT tel quel (ne le modifie pas) : ${ctx.paymentLink}` : ""}
5. Sois chaleureux. N'invente aucun montant, numéro ou URL.
6. Ne rajoute PAS de section "Livraison" — le vendeur contactera le client séparément.
7. Termine ta réponse juste après les infos de paiement. Pas de section supplémentaire.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
  }

  if (stage === "qty_updated") {
    const recap = (ctx.updatedItems || [])
      .map((it, n) => {
        const name  = it.product?.name  || "?";
        const price = it.product?.price || 0;
        return `  ${n + 1}. ${name} × ${it.quantity} — ${(price * it.quantity).toLocaleString("fr-FR")} CFA`;
      })
      .join("\n");
    return `
━━━━━━━━━━━ QUANTITÉ MISE À JOUR ━━━━━━━━━━━
${recap}
💰 Nouveau total : ${Number(ctx.totalAmount).toLocaleString("fr-FR")} CFA

INSTRUCTIONS : Confirme la mise à jour et demande : nom complet, adresse de livraison, mode de paiement (Wave / Orange Money / Espèces).
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
  }

  return "";
}

// ─── Détection de contenu wolof dans le message ──────────────────────────────
function containsWolof(message) {
  const t = message.toLowerCase();
  return [
    "waaw","deedet","déedéet","am na","amna","amul",
    "jeere jeuf","djeure jeuf","niata la","nata la","dafa seer","defa sere",
    "yomb na","baax na","ba beneen","baal ma","nanga def","jamm rekk",
    "xam naa","xamuma","xamouma","dalle","yere","yeré","jënd","jend","jaay",
    "sama commande","commande bi","fan la tollou","fan la tollu","tollou na","tollu na",
    "mangui fi","maangui fi","damay lakk","bégué naa","beug nah","toog na",
  ].some(w => t.includes(w));
}

// ─── Instructions de ton injectées dans le prompt ────────────────────────────
const TONE_INSTRUCTIONS = {
  chaleureux:     "Sois chaleureux, humain et naturel. Quelques emojis bienvenus.",
  professionnel:  "Adopte un ton professionnel et poli. Peu d'emojis. Phrases précises et directes.",
  decontracte:    "Sois très décontracté et sympa, comme un ami. Emojis libres.",
  formel:         "Adopte un ton formel et courtois. Aucun emoji. Vouvoiement obligatoire.",
};

// ─── Sélection des providers selon le plan (+ préférences IA vendeur) ─────────
function selectProviders(plan, userMessage, aiSettings = {}) {
  const hasWolof = containsWolof(userMessage);

  // Plan PRO avec modèle forcé par le vendeur
  if (plan === "pro" && aiSettings.model && aiSettings.model !== "auto") {
    if (aiSettings.model === "qwen")  return [callSaba,  callLlama];
    if (aiSettings.model === "llama") return [callLlama, callSaba ];
  }

  switch (plan) {
    case "free":
      return [callSaba];

    case "starter":
      return [callLlama, callSaba];

    case "pro": {
      if (hasWolof) return [callLlama, callOpenAI, callSaba];
      const complexity = classifyComplexity(userMessage);
      if (complexity === "simple")  return [callSaba,   callLlama,  callOpenAI];
      if (complexity === "complex") return [callOpenAI, callLlama,  callSaba  ];
      return                               [callLlama,  callSaba,   callOpenAI];
    }

    default:
      return [callLlama, callSaba];
  }
}

// ─── Fonction principale ──────────────────────────────────────────────────────
/**
 * @param {string} phone
 * @param {string} userMessage
 * @param {Object} context  { catalog, shopName, shopCity, autoReplies, plan }
 * @returns {string|null}
 */
async function generateBotResponse(phone, userMessage, context = {}) {
  const {
    catalog = [], shopName = "", shopCity = "", autoReplies = [], plan = "free", orderInfo = null,
    wavePhone = null, orangeMoneyPhone = null, livreurs = [], orderList = null, queriedPhone = null,
    orderFlowContext = null,
    shopId = null,
    aiSettings = {},  // préférences IA du vendeur Pro
  } = context;

  // Restaurer l'historique depuis la DB si la mémoire est vide (redémarrage)
  await loadHistoryFromDB(phone, shopId);

  // Instruction de ton (Pro uniquement, si défini par le vendeur)
  const toneNote = plan === "pro" && aiSettings.tone && aiSettings.tone !== "chaleureux"
    ? `\n\n━━━━━━━━━━━ TON ━━━━━━━━━━━\n${TONE_INSTRUCTIONS[aiSettings.tone] || ""}`
    : "";

  const systemPrompt = buildSystemPrompt(
    catalog,
    { name: shopName, city: shopCity, wavePhone, orangeMoneyPhone, livreurs, plan },
    autoReplies,
    orderInfo,
    orderList,
    queriedPhone,
    orderFlowContext,
  ) + toneNote;

  const messages = [
    { role: "system", content: systemPrompt },
    ...getHistory(phone, shopId),
  ];

  const orderedFns   = selectProviders(plan, userMessage, aiSettings);
  const providerNames = orderedFns.map(f => f.name).join(" → ");
  // Température : préférence vendeur Pro > 0.75 pour listes commandes > défaut 0.4
  const baseTemp  = plan === "pro" && aiSettings.temperature ? aiSettings.temperature : 0.4;
  const temperature = orderList ? Math.max(baseTemp, 0.7) : baseTemp;
  console.log(`🤖 AI [${plan}] complexité=${plan === "pro" ? classifyComplexity(userMessage) : "-"} temp=${temperature} → ${providerNames}`);

  const reply = await tryProviders(orderedFns, messages, temperature);

  if (reply) {
    console.log(`✅ AI → ${phone}`);
  } else {
    console.error("❌ Tous les providers AI ont échoué");
  }

  return reply;
}

/**
 * Classifie l'intention d'un message dans le contexte "image reçue — paiement ou autre ?".
 * Retourne "payment" | "not_payment" | "ambiguous"
 */
async function classifyImageIntent(userMessage) {
  const groq = getGroq();
  if (!groq) return "ambiguous";
  try {
    const resp = await groq.chat.completions.create({
      model: MODEL_SABA,
      temperature: 0,
      max_tokens: 5,
      messages: [
        {
          role: "system",
          content:
            "Tu es un classificateur. Réponds UNIQUEMENT par PAYMENT ou OTHER.\n" +
            "PAYMENT = le message indique que l'image est une capture de paiement/virement pour une commande.\n" +
            "OTHER = l'image n'est pas liée à un paiement (photo, partage, autre raison).",
        },
        { role: "user", content: userMessage },
      ],
    });
    const answer = (resp.choices[0]?.message?.content || "").trim().toUpperCase();
    if (answer.includes("PAYMENT")) return "payment";
    if (answer.includes("OTHER"))   return "not_payment";
    return "ambiguous";
  } catch {
    return "ambiguous";
  }
}

module.exports = { generateBotResponse, clearHistory, addToHistory, loadHistoryFromDB, classifyImageIntent, getOpenAI, getGroq };
