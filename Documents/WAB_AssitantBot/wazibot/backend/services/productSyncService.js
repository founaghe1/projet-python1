/**
 * Service de synchronisation Produit ↔ Règle AutoReply
 *
 * Quand un vendeur ajoute/modifie/supprime un produit dans le Catalogue WaziBot,
 * ce service crée/met à jour/supprime automatiquement la règle AutoReply correspondante.
 *
 * Exemple :
 *   Produit  : "Boubou wax taille L" — 14 000 CFA — catégorie Vêtements
 *   → Règle  : keywords: ["boubou wax", "boubou l", "boubou", "vêtements"]
 *              réponse : "Boubou wax taille L ..."
 */

const AutoReply = require("../models/AutoReply");

// ─── Générer les mots-clés depuis le nom et la catégorie d'un produit ─────────
function buildKeywords(product) {
  const keywords = new Set();
  const name = product.name.toLowerCase();
  const category = (product.category || "").toLowerCase();

  // Le nom complet
  keywords.add(name);

  // Chaque mot du nom (si > 3 caractères)
  name.split(/\s+/).forEach((w) => { if (w.length > 3) keywords.add(w); });

  // La catégorie
  if (category && category !== "général") {
    keywords.add(category);
    category.split(/\s+/).forEach((w) => { if (w.length > 3) keywords.add(w); });
  }

  // Versions courtes courantes (ex: "boubou wax L" → "boubou l")
  const parts = name.split(/\s+/);
  if (parts.length >= 2) {
    keywords.add(parts[0] + " " + parts[parts.length - 1]);
  }

  return [...keywords].slice(0, 8); // max 8 mots-clés
}

// ─── Générer le texte de réponse depuis un produit ────────────────────────────
function buildResponse(product) {
  const price = (product.price || 0).toLocaleString("fr-FR");
  const dispo = product.isAvailable
    ? (product.stock !== null ? `✅ Disponible (${product.stock} en stock)` : "✅ Disponible")
    : "❌ Indisponible pour le moment";

  let msg = `📦 *${product.name}*\n\n`;
  msg += `💰 Prix : *${price} CFA*\n`;
  msg += `${dispo}\n`;
  if (product.description) msg += `\n${product.description}\n`;
  if (product.isAvailable) {
    msg += `\nPour commander, répondez avec la quantité souhaitée.\nExemple : _"Je prends 2 ${product.name}"_ 🛍️`;
  }
  return msg;
}

// ─── Créer une règle AutoReply pour un nouveau produit ────────────────────────
async function createAutoReplyForProduct(product) {
  if (!product.isAvailable) return null; // pas de règle pour les produits indisponibles

  const keywords = buildKeywords(product);
  const response = buildResponse(product);

  const rule = await AutoReply.create({
    owner: product.owner || null,
    name: `Produit : ${product.name}`,
    keywords,
    response,
    isActive: true,
    priority: 15, // priorité plus haute que les règles génériques (prix, horaires...)
    triggerCount: 0,
  });

  console.log(`✅ Règle auto créée pour "${product.name}" (${keywords.join(", ")})`);
  return rule;
}

// ─── Mettre à jour la règle quand le produit change ──────────────────────────
async function updateAutoReplyForProduct(product) {
  if (!product.autoReplyId) {
    // Pas encore de règle → en créer une si disponible
    if (product.isAvailable) {
      const rule = await createAutoReplyForProduct(product);
      return rule;
    }
    return null;
  }

  const keywords = buildKeywords(product);
  const response = buildResponse(product);

  // Si le produit devient indisponible → désactiver la règle
  const isActive = product.isAvailable;

  const rule = await AutoReply.findByIdAndUpdate(
    product.autoReplyId,
    {
      name: `Produit : ${product.name}`,
      keywords,
      response,
      isActive,
    },
    { new: true }
  );

  if (rule) {
    console.log(`🔄 Règle mise à jour pour "${product.name}" (active: ${isActive})`);
  }
  return rule;
}

// ─── Supprimer la règle quand le produit est supprimé ─────────────────────────
async function deleteAutoReplyForProduct(autoReplyId) {
  if (!autoReplyId) return;
  await AutoReply.findByIdAndDelete(autoReplyId);
  console.log(`🗑️  Règle supprimée (ID: ${autoReplyId})`);
}

// ─── Synchroniser TOUS les produits (migration ou reset) ──────────────────────
async function syncAllProducts() {
  const Product = require("../models/Product");

  // Supprimer toutes les règles de type "Produit :"
  await AutoReply.deleteMany({ name: /^Produit :/ });

  const products = await Product.find();
  let created = 0;

  for (const product of products) {
    if (product.isAvailable) {
      const rule = await createAutoReplyForProduct(product);
      if (rule) {
        product.autoReplyId = rule._id;
        await product.save();
        created++;
      }
    }
  }

  console.log(`✅ Synchronisation complète : ${created} règles créées`);
  return created;
}

module.exports = {
  createAutoReplyForProduct,
  updateAutoReplyForProduct,
  deleteAutoReplyForProduct,
  syncAllProducts,
};
