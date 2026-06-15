function fmtShort(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(num % 1_000_000 === 0 ? 0 : 1)}M`;
  if (num >= 1_000)     return `${(num / 1_000).toFixed(num % 1_000 === 0 ? 0 : 1)}k`;
  return num.toLocaleString("fr-FR");
}

// Affiche le montant en entier sur desktop (sm+), abrégé sur mobile
// <Amt n={25000} />          → "25 000 F" (desktop) / "25k F" (mobile)
// <Amt n={25000} suffix="CFA" />
// <Amt n={25000} suffix="" />  → sans suffixe
export default function Amt({ n, suffix = "F", className = "" }) {
  const num  = Number(n) || 0;
  const full  = num.toLocaleString("fr-FR");
  const short = fmtShort(num);
  return (
    <span className={className}>
      <span className="hidden sm:inline">{full}</span>
      <span className="sm:hidden">{short}</span>
      {suffix ? ` ${suffix}` : ""}
    </span>
  );
}
