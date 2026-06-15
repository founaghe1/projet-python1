function normalizeWhatsAppNumber(phone) {
  if (!phone) return null;
  return phone.replace(/whatsapp:|\+|\s/g, "");
}

function canonicalizeWhatsAppPhone(phone) {
  if (!phone) return null;
  const digits = phone.replace(/[^0-9]/g, "");
  return digits ? `+${digits}` : null;
}

module.exports = { normalizeWhatsAppNumber, canonicalizeWhatsAppPhone };