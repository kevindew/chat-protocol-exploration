// The sum a mortgage calculator does: the client works out the repayment,
// not the API.

/** The monthly repayment on a repayment mortgage. */
export function monthlyRepayment(
  borrowing: number,
  ratePercent: number,
  years: number,
) {
  const rate = ratePercent / 100 / 12;
  const months = years * 12;
  if (rate === 0) return borrowing / months;
  return (borrowing * rate) / (1 - (1 + rate) ** -months);
}
