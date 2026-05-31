export function toMinorUnits(displayValue: string, decimals = 2): number {
  const normalized = displayValue.replace(/[^0-9.\-]/g, "");
  const num = Number(normalized);
  if (!Number.isFinite(num)) throw new Error("Invalid money amount: " + displayValue);
  return Math.round(num * Math.pow(10, decimals));
}

export function formatMoney(minorUnits: number, currency: string, decimals = 2): string {
  const major = minorUnits / Math.pow(10, decimals);
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(major);
}
