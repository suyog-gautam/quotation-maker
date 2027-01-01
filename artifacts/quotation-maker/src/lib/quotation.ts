import * as XLSX from "xlsx";
import { PN_RATINGS, type PNRating } from "@/data/pipeData";
export const formats = ["Classic", "Formal", "Modern"] as const;
export type QuoteFormat = (typeof formats)[number];
export type QuoteDetails = Partial<
  Record<
    | "fromName"
    | "fromAddress"
    | "fromExtra"
    | "toName"
    | "toExtra"
    | "subject"
    | "intro"
    | "terms"
    | "signatory",
    string
  >
>;

const quantityFormat = new Intl.NumberFormat("en-IN", {
  maximumSignificantDigits: 17,
});
export const formatQuantity = quantityFormat.format;

export function totalsFor(items: QuotationItem[], rate: number) {
  const weight = items.reduce((sum, item) => sum + itemTotalWeight(item), 0);
  const subtotal = items.reduce(
    (sum, item) => sum + item.quantity * (item.avgWeight * rate),
    0,
  );
  const vat = subtotal * VAT_RATE;
  return { weight, subtotal, vat, total: subtotal + vat };
}

export interface QuotationItem {
  id: string;
  dnLabel: string;
  pn: PNRating;
  avgWeight: number;
  quantity: number;
}

export function itemTotalWeight(
  item: Pick<QuotationItem, "avgWeight" | "quantity">,
) {
  return item.avgWeight * item.quantity;
}

export interface QuotationHeader {
  title: string;
  address: string;
  date: string;
}

export interface SavedQuotationData {
  header: QuotationHeader;
  items: QuotationItem[];
  globalRatePerKg: string;
  format?: QuoteFormat;
  details?: QuoteDetails;
  includeWeight?: boolean;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isSavedQuotationData(
  value: unknown,
): value is SavedQuotationData {
  if (
    !isObject(value) ||
    !isObject(value.header) ||
    !Array.isArray(value.items)
  )
    return false;
  const { header } = value;
  if (value.format !== undefined && !formats.some((f) => f === value.format))
    return false;
  if (
    value.includeWeight !== undefined &&
    typeof value.includeWeight !== "boolean"
  )
    return false;
  if (
    value.details !== undefined &&
    (!isObject(value.details) ||
      !Object.values(value.details).every((v) => typeof v === "string"))
  )
    return false;
  return (
    typeof header.title === "string" &&
    typeof header.address === "string" &&
    typeof header.date === "string" &&
    typeof value.globalRatePerKg === "string" &&
    value.items.every(
      (item) =>
        isObject(item) &&
        typeof item.id === "string" &&
        typeof item.dnLabel === "string" &&
        PN_RATINGS.some((pn) => pn === item.pn) &&
        typeof item.avgWeight === "number" &&
        Number.isFinite(item.avgWeight) &&
        typeof item.quantity === "number" &&
        Number.isFinite(item.quantity),
    )
  );
}

// ─── Constants ────────────────────────────────────────────────────────────────

export const VAT_RATE = 0.13;
export function formatNum(n: number, decimals = 2) {
  return n.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function exportExcel(
  header: QuotationHeader,
  items: QuotationItem[],
  rateKg: number,
) {
  const wb = XLSX.utils.book_new();

  // Column layout:
  //   A: S.N
  //   B: Item Description
  //   C: Qty (m)          — editable
  //   D: Rate/m (Rs.)     — formula: G{row} * $B$RATE_ROW
  //   E: Amount (Rs.)     — formula: C{row} * D{row}
  //   F: (blank gap)
  //   G: Avg Wt (kg/m)   — editable, drives Rate/m
  //   H: Total Wt (kg)   — formula: C{row} * G{row}

  const RATE_ROW = 5; // 1-indexed Excel row for rate per kg (row 1=title, 2=address, 3=date, 4=blank, 5=rate)
  const DATA_START_ROW = 8; // 1-indexed first data row (row 6=blank, 7=headers, 8=first item)

  const aoa: (string | number | null)[][] = [
    [header.title],
    [header.address],
    header.date ? ["Date:", header.date] : [],
    [],
    ["Rate per kg (Rs.)", rateKg],
    [],
    [
      "S.N",
      "Item Description",
      "Qty (m)",
      "Rate/m (Rs.)",
      "Amount (Rs.)",
      "",
      "Avg Wt (kg/m)",
      "Total Wt (kg)",
    ],
  ];

  items.forEach((item, i) => {
    aoa.push([
      i + 1,
      `${item.dnLabel} ${item.pn} PE Pipe`,
      item.quantity,
      0, // placeholder — formula set below (Rate/m)
      0, // placeholder — formula set below (Amount)
      null, // blank gap column
      item.avgWeight,
      0, // placeholder — formula set below (Total Wt)
    ]);
  });

  const subTotalRow = DATA_START_ROW + items.length;
  const vatRow = subTotalRow + 1;
  const grandRow = vatRow + 1;

  aoa.push(["", "", "", "Sub Total", 0, "", "Total Weight (kg)", 0]);
  aoa.push(["", "", "", "VAT (13%)", 0]);
  aoa.push(["", "", "", "Grand Total (incl. VAT)", 0]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Set formulas for each item row — include cached `v` so Excel/Sheets shows values immediately
  const ec = XLSX.utils.encode_cell;
  let subTotalVal = 0;
  const quoteTotalWeight = items.reduce(
    (sum, item) => sum + itemTotalWeight(item),
    0,
  );
  items.forEach((item, i) => {
    const r = DATA_START_ROW + i;
    const ratePerM = item.avgWeight * rateKg;
    const amt = item.quantity * ratePerM;
    const weight = itemTotalWeight(item);
    subTotalVal += amt;
    // Rate/m (col D, index 3) = Avg Wt (G{r}) × Rate/kg ($B$RATE_ROW)
    ws[ec({ r: r - 1, c: 3 })] = {
      t: "n",
      f: `G${r}*$B$${RATE_ROW}`,
      v: ratePerM,
    };
    // Amount (col E, index 4) = Qty (C{r}) × Rate/m (D{r})
    ws[ec({ r: r - 1, c: 4 })] = { t: "n", f: `C${r}*D${r}`, v: amt };
    // Total Wt (col H, index 7) = Qty (C{r}) × Avg Wt (G{r})
    ws[ec({ r: r - 1, c: 7 })] = {
      t: "n",
      f: `C${r}*G${r}`,
      v: weight,
      z: "#,##0.00",
    };
  });

  // Financial totals in column E and total weight in column H, with cached values
  if (items.length > 0) {
    const amtRange = `E${DATA_START_ROW}:E${DATA_START_ROW + items.length - 1}`;
    const weightRange = `H${DATA_START_ROW}:H${DATA_START_ROW + items.length - 1}`;
    const vatVal = subTotalVal * 0.13;
    ws[ec({ r: subTotalRow - 1, c: 4 })] = {
      t: "n",
      f: `SUM(${amtRange})`,
      v: subTotalVal,
    };
    ws[ec({ r: subTotalRow - 1, c: 7 })] = {
      t: "n",
      f: `SUM(${weightRange})`,
      v: quoteTotalWeight,
      z: "#,##0.00",
    };
    ws[ec({ r: vatRow - 1, c: 4 })] = {
      t: "n",
      f: `E${subTotalRow}*0.13`,
      v: vatVal,
    };
    ws[ec({ r: grandRow - 1, c: 4 })] = {
      t: "n",
      f: `E${subTotalRow}+E${vatRow}`,
      v: subTotalVal + vatVal,
    };
  }

  // Column widths
  ws["!cols"] = [
    { wch: 5 }, // A: S.N
    { wch: 34 }, // B: Item Description
    { wch: 11 }, // C: Qty
    { wch: 16 }, // D: Rate/m
    { wch: 17 }, // E: Amount
    { wch: 4 }, // F: gap
    { wch: 14 }, // G: Avg Wt
    { wch: 16 }, // H: Total Wt
  ];

  // Set sheet range (cols A–H = indices 0–7)
  ws["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: grandRow, c: 7 },
  });

  XLSX.utils.book_append_sheet(wb, ws, "Quotation");
  XLSX.writeFile(wb, "PE_Pipe_Quotation.xlsx");
}
