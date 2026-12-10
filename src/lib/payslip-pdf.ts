/**
 * One payslip as a PDF (Phase 3e). Pure layout from the saved payslip line, so a
 * payslip printed later shows exactly what was paid. jsPDF loads only when needed.
 */
import { employerCost, periodLabel, type PayrollLine } from "@/lib/payroll";

const naira = (n: number) =>
  `NGN ${n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const INK: [number, number, number] = [23, 23, 23];
const MUTED: [number, number, number] = [110, 110, 110];
const LINE: [number, number, number] = [228, 228, 231];
const TURQUOISE: [number, number, number] = [8, 112, 108];

export type PayslipInput = {
  business: { name: string; legalName?: string | undefined };
  period: string;
  paymentDate: string | null;
  line: PayrollLine;
};

export async function buildPayslipPdf(p: PayslipInput) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 48;
  const l = p.line;

  doc.setFillColor(...INK);
  doc.rect(0, 0, W, 104, "F");
  doc.setFillColor(...TURQUOISE);
  doc.rect(0, 104, W, 4, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(p.business.name || "Payslip", M, 50);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(200, 200, 200);
  if (p.business.legalName && p.business.legalName !== p.business.name)
    doc.text(p.business.legalName, M, 68);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.setTextColor(61, 214, 198);
  doc.text("PAYSLIP", W - M, 50, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(220, 220, 220);
  doc.text(periodLabel(p.period), W - M, 70, { align: "right" });

  let y = 144;
  const pair = (label: string, value: string, x: number, yy: number) => {
    doc.setTextColor(...MUTED);
    doc.setFontSize(8);
    doc.text(label.toUpperCase(), x, yy);
    doc.setTextColor(...INK);
    doc.setFontSize(10);
    doc.text(value || "—", x, yy + 14);
  };
  pair("Employee", l.name, M, y);
  pair("Job title", l.jobTitle ?? "", W / 2, y);
  y += 38;
  pair("Staff no.", l.employeeNumber ?? "", M, y);
  pair("Paid on", p.paymentDate ?? "", W / 2, y);
  y += 38;
  pair("Tax ID (TIN)", l.tin ?? "", M, y);
  pair("Pension (PFA · RSA PIN)", [l.pensionPfa, l.rsaPin].filter(Boolean).join(" · "), W / 2, y);
  y += 38;
  pair("Bank", [l.bankName, l.accountNumber].filter(Boolean).join(" · "), M, y);
  pair("NHF number", l.nhfEnabled ? (l.nhfNumber ?? "") : "Not deducted", W / 2, y);
  y += 52;

  const section = (title: string, rows: [string, number][], totalLabel: string, total: number) => {
    doc.setDrawColor(...LINE);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...TURQUOISE);
    doc.text(title, M, y);
    y += 8;
    doc.line(M, y, W - M, y);
    y += 16;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...INK);
    for (const [label, value] of rows) {
      doc.text(label, M, y);
      doc.text(naira(value), W - M, y, { align: "right" });
      y += 16;
    }
    doc.line(M, y - 6, W - M, y - 6);
    doc.setFont("helvetica", "bold");
    doc.text(totalLabel, M, y + 8);
    doc.text(naira(total), W - M, y + 8, { align: "right" });
    doc.setFont("helvetica", "normal");
    y += 36;
  };

  section(
    "Earnings",
    [
      ["Basic salary", l.basic],
      ["Housing allowance", l.housing],
      ["Transport allowance", l.transport],
      ["Other allowances", l.otherAllowances],
    ].filter(([, v]) => (v as number) > 0) as [string, number][],
    "Gross pay",
    l.gross,
  );
  section(
    "Deductions",
    [
      ["Pension (employee)", l.pensionEmployee],
      ["National Housing Fund (NHF)", l.nhf],
      ["PAYE income tax", l.paye],
    ].filter(([, v]) => (v as number) > 0) as [string, number][],
    "Total deductions",
    l.pensionEmployee + l.nhf + l.paye,
  );

  doc.setFillColor(...TURQUOISE);
  doc.roundedRect(M, y - 8, W - 2 * M, 40, 6, 6, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Net pay", M + 16, y + 17);
  doc.text(naira(l.net), W - M - 16, y + 17, { align: "right" });
  y += 64;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  const notes = [
    `Tax worked out on a yearly chargeable income of ${naira(l.annualChargeable)} (yearly tax ${naira(l.annualTax)}), after pension, NHF${l.rentRelief > 0 ? `, rent relief of ${naira(l.rentRelief)}` : ""}${l.otherReliefs > 0 ? " and other reliefs" : ""}.`,
    `Paid by your employer on top of your pay: pension ${naira(l.pensionEmployer)}, NSITF ${naira(l.nsitf)}${l.itf > 0 ? `, ITF ${naira(l.itf)}` : ""}. Total cost ${naira(employerCost(l))}.`,
  ];
  for (const n of notes) {
    const wrapped = doc.splitTextToSize(n, W - 2 * M) as string[];
    doc.text(wrapped, M, y);
    y += wrapped.length * 12 + 6;
  }
  return doc;
}

export async function downloadPayslip(p: PayslipInput) {
  const doc = await buildPayslipPdf(p);
  doc.save(`payslip-${p.period.slice(0, 7)}-${p.line.name.replace(/\s+/g, "-").toLowerCase()}.pdf`);
}
