import { discountGrossAmount, type EstimateDiscount } from "./estimate-discount";

export interface LineItemCalcInput {
  quantity: number;
  unitPrice: number;
  vatRate: number;
}

export interface LineItemResult {
  netValue: number;
  vatAmount: number;
  grossValue: number;
}

export interface EstimateCalcResult {
  /** What the customer pays, after the discount. */
  totalNet: number;
  totalVat: number;
  totalGross: number;
  /** Gross value of the items alone. Equals totalGross when there is no discount. */
  grossBeforeDiscount: number;
  /** Gross amount the discount takes off; 0 when there is none. */
  discountGross: number;
  /** Cost before margin: net value of the items / (1 + marginPercent / 100) */
  costBasis: number;
  /** Margin minus the discount: totalNet - costBasis. Negative when the discount is larger. */
  profit: number;
  /** Cost as fraction of net revenue: costBasis / totalNet (0 when no revenue) */
  costRatio: number;
  /** Profit as % of net revenue - user-facing profitability metric */
  profitMarginOnNetPercent: number;
}

export function calculateLineItem(item: LineItemCalcInput): LineItemResult {
  const netValue = item.quantity * item.unitPrice;
  const vatAmount = netValue * item.vatRate;
  const grossValue = netValue + vatAmount;
  return { netValue, vatAmount, grossValue };
}

export function calculateEstimate(
  items: LineItemCalcInput[],
  marginPercent: number,
  discount?: EstimateDiscount | null,
): EstimateCalcResult {
  let netBeforeDiscount = 0;
  let vatBeforeDiscount = 0;
  let grossBeforeDiscount = 0;

  for (const item of items) {
    const result = calculateLineItem(item);
    netBeforeDiscount += result.netValue;
    vatBeforeDiscount += result.vatAmount;
    grossBeforeDiscount += result.grossValue;
  }

  // The same share comes off every item, so each VAT rate keeps its part of the price.
  const discountGross = discountGrossAmount(discount, grossBeforeDiscount);
  const payableShare = discountGross > 0 ? 1 - discountGross / grossBeforeDiscount : 1;
  const totalNet = netBeforeDiscount * payableShare;
  const totalVat = vatBeforeDiscount * payableShare;
  const totalGross = grossBeforeDiscount - discountGross;

  const divisor = 1 + marginPercent / 100;
  const costBasis = divisor !== 0 ? netBeforeDiscount / divisor : 0;
  const profit = totalNet - costBasis;
  const costRatio = totalNet !== 0 ? costBasis / totalNet : 0;
  const profitMarginOnNetPercent = totalNet !== 0 ? (profit / totalNet) * 100 : 0;

  return {
    totalNet,
    totalVat,
    totalGross,
    grossBeforeDiscount,
    discountGross,
    costBasis,
    profit,
    costRatio,
    profitMarginOnNetPercent,
  };
}
