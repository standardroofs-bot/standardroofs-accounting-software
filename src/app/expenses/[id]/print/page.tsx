import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { formatINR, numberToWordsINR } from "@/lib/decimal";
import { COMPANY_NAME, COMPANY_ADDRESS, COMPANY_GSTIN, COMPANY_PHONE, COMPANY_EMAIL } from "@/lib/gst";
import PrintButton from "@/components/common/PrintButton";

export const dynamic = "force-dynamic";

function formatDMY(d: Date | string) {
  const dt = new Date(d);
  return `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}/${dt.getFullYear()}`;
}

export default async function ExpenseVoucherPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const exp = await prisma.expenseClaim.findUnique({
    where: { id },
    include: {
      account: true,
      bankAccount: true,
      project: true,
      supplier: true,
      employee: true,
      approvedBy: true,
      expenseCode: true,
    },
  });

  if (!exp) notFound();

  const netCashPaid = Math.max(0, Number(exp.amount) - Number(exp.tdsAmount || 0) - Number(exp.advanceAdjusted || 0));

  return (
    <div className="bg-slate-100 min-h-screen py-8 print:bg-white print:py-0">
      <PrintButton backUrl="/expenses" title="Print / Save A4 Cash Bill Voucher" />

      <div className="max-w-[210mm] mx-auto bg-white border border-slate-400 p-8 shadow-lg print:shadow-none print:border-slate-500 text-slate-900 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between border-b-2 border-slate-800 pb-4">
          <div>
            <h1 className="text-xl font-black tracking-tight uppercase">{COMPANY_NAME}</h1>
            <p className="text-xs text-slate-600 max-w-md mt-0.5">{COMPANY_ADDRESS}</p>
            <p className="text-xs text-slate-600 mt-0.5">
              GSTIN: <strong className="font-mono">{COMPANY_GSTIN}</strong> &bull; {COMPANY_PHONE} &bull; {COMPANY_EMAIL}
            </p>
          </div>
          <div className="text-right">
            <div className="text-lg font-black uppercase tracking-wide text-blue-900">
              {exp.paymentMode === "CASH" ? "CASH PAYMENT VOUCHER" : "EXPENSE PAYMENT VOUCHER"}
            </div>
            <div className="font-mono text-sm font-bold mt-1">{exp.voucherNumber}</div>
            <div className="text-xs text-slate-600">Date: {formatDMY(exp.date)}</div>
            {exp.reprintCount > 0 && (
              <span className="inline-block mt-1 px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 rounded">
                REPRINT #{exp.reprintCount} (NO DUPLICATE)
              </span>
            )}
          </div>
        </div>

        {/* Exception / Cost Centre Badges */}
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="px-2.5 py-1 rounded bg-slate-100 border border-slate-300 font-bold">
            Cost Centre: {exp.costCentre || (exp.isOfficeExpense ? "OFFICE" : "SITE")}
          </span>
          {exp.expenseCode && (
            <span className="px-2.5 py-1 rounded bg-blue-50 border border-blue-200 font-mono font-bold text-blue-800">
              {exp.expenseCode.code} &mdash; {exp.expenseCode.name}
            </span>
          )}
          {exp.isMissingBill && (
            <span className="px-2.5 py-1 rounded bg-rose-50 border border-rose-300 font-bold text-rose-700">
              MISSING BILL EXCEPTION
            </span>
          )}
          {exp.linkedPurchaseBillId && (
            <span className="px-2.5 py-1 rounded bg-emerald-50 border border-emerald-300 font-bold text-emerald-800">
              LINKED TO PAYABLE BILL (NO DOUBLE-COUNT)
            </span>
          )}
        </div>

        {/* Voucher Particulars Table */}
        <table className="w-full border-collapse border border-slate-400 text-xs">
          <tbody>
            <tr className="border-b border-slate-300">
              <td className="p-2.5 font-bold bg-slate-50 w-44 border-r border-slate-300">Paid To / Payee</td>
              <td className="p-2.5">{exp.supplier?.name || exp.employee?.name || exp.teamName || "General Payee"}</td>
              <td className="p-2.5 font-bold bg-slate-50 w-36 border-x border-slate-300">Payment Mode</td>
              <td className="p-2.5 font-mono font-bold">
                {exp.paymentMode} {exp.bankAccount ? `(${exp.bankAccount.accountName})` : ""}
              </td>
            </tr>
            <tr className="border-b border-slate-300">
              <td className="p-2.5 font-bold bg-slate-50 border-r border-slate-300">Expense Head (GL)</td>
              <td className="p-2.5 font-mono">{exp.account.code} &mdash; {exp.account.name}</td>
              <td className="p-2.5 font-bold bg-slate-50 border-x border-slate-300">Project / Site</td>
              <td className="p-2.5">{exp.project ? `${exp.project.code} - ${exp.project.name}` : "Head Office / General"}</td>
            </tr>
            <tr className="border-b border-slate-300">
              <td className="p-2.5 font-bold bg-slate-50 border-r border-slate-300">Particulars / Purpose</td>
              <td className="p-2.5" colSpan={3}>{exp.purpose}</td>
            </tr>
          </tbody>
        </table>

        {/* Amount Breakdown */}
        <div className="border border-slate-400 rounded p-4 bg-slate-50 space-y-2 text-xs">
          <div className="flex justify-between">
            <span>Gross Voucher Amount:</span>
            <strong className="font-mono">{formatINR(exp.amount)}</strong>
          </div>
          {Number(exp.tdsAmount || 0) > 0 && (
            <div className="flex justify-between text-rose-700">
              <span>Less: TDS Deducted:</span>
              <span className="font-mono">- {formatINR(exp.tdsAmount)}</span>
            </div>
          )}
          {Number(exp.advanceAdjusted || 0) > 0 && (
            <div className="flex justify-between text-amber-700">
              <span>Less: Advance Adjusted:</span>
              <span className="font-mono">- {formatINR(exp.advanceAdjusted)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-black">
            <span>Net Paid Amount:</span>
            <span className="font-mono">{formatINR(netCashPaid)}</span>
          </div>
          <div className="text-[11px] text-slate-700 pt-1">
            <strong>Amount in Words:</strong> {numberToWordsINR(netCashPaid)}
          </div>
        </div>

        {/* Signature Blocks */}
        <div className="grid grid-cols-3 gap-6 pt-10 text-xs text-center">
          <div>
            <div className="border-t border-slate-500 pt-1.5 font-bold">Prepared By</div>
            <div className="text-[10px] text-slate-500">Accounts Executive</div>
          </div>
          <div>
            <div className="border-t border-slate-500 pt-1.5 font-bold">Receiver&apos;s Signature</div>
            <div className="text-[10px] text-slate-500">Name &amp; Date</div>
          </div>
          <div>
            <div className="border-t border-slate-500 pt-1.5 font-bold">Approved By</div>
            <div className="text-[10px] text-slate-500">{exp.approvedBy?.name || "Managing Director / Owner"}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
