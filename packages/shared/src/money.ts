/** How many decimal places a currency has: 2 for USD, 0 for JPY. */
const digits = (currency: string) => new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;

export const toMinor = (amount: string, currency: string): number | null => {
  const value = Number(amount.trim().replace(",", "."));
  return amount.trim() && Number.isFinite(value) && value > 0 ? Math.round(value * 10 ** digits(currency)) || null : null;
};
export const toMajor = (minor: number, currency: string) => minor / 10 ** digits(currency);
export const formatMinor = (minor: number, currency: string, locale: string) =>
  new Intl.NumberFormat(locale, { style: "currency", currency, trailingZeroDisplay: "stripIfInteger" } as Intl.NumberFormatOptions).format(toMajor(minor, currency));
