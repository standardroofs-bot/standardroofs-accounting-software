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

export default async function SalesOrderPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const so = await prisma.salesOrder.findUnique({
    where: { id },
    include: {
      customer: true,
      project: true,
      items: true,
    },
  });

  if (!so) notFound();

  const totalNum = Number(so.totalAmount);

  return (
    <div className="bg-slate-100 min-h-screen py-8 print:bg-white print:py-0">
      <PrintButton
        backUrl="/sales-orders"
        title="Print / Save Sales Order (A4)"
        shareEmail={so.customer?.email}
        shareSubject={`Standard Roofs Sales Order ${so.soNumber}`}
        shareText={`Dear ${so.customer?.name}, please find Standard Roofs Sales Order ${so.soNumber} dated ${formatDMY(so.date)}. Total Order Value: ${formatINR(totalNum)}${so.deliveryDate ? `, Expected Delivery: ${formatDMY(so.deliveryDate)}` : ""}.`}
      />

      <div className="max-w-[210mm] mx-auto bg-white border border-slate-400 p-8 shadow-lg print:shadow-none text-slate-900 space-y-5">
        <div className="flex justify-between items-start border-b-2 border-slate-800 pb-4">
          <div>
            <h1 className="text-xl font-black uppercase">{COMPANY_NAME}</h1>
            <p className="text-xs text-slate-600 max-w-md">{COMPANY_ADDRESS}</p>
            <p className="text-xs text-slate-600">
              GSTIN: <strong className="font-mono">{COMPANY_GSTIN}</strong> &bull; {COMPANY_PHONE} &bull; {COMPANY_EMAIL}
            </p>
          </div>
          <div className="text-right">
            <div className="text-lg font-black uppercase text-blue-900">SALES ORDER</div>
            <div className="font-mono text-sm font-bold">{so.soNumber}</div>
            <div className="text-xs text-slate-600">Date: {formatDMY(so.date)}</div>
            {so.deliveryDate && <div className="text-xs text-slate-600">Delivery: {formatDMY(so.deliveryDate)}</div>}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 text-xs border border-slate-300 rounded p-3 bg-slate-50">
          <div>
            <div className="font-bold text-slate-500 uppercase text-[10px]">Customer</div>
            <div className="font-bold text-sm">{so.customer?.name}</div>
            <div>{so.customer?.billingAddress}</div>
            {so.customer?.gstNumber && <div className="font-mono mt-0.5">GSTIN: {so.customer.gstNumber}</div>}
          </div>
          <div>
            <div className="font-bold text-slate-500 uppercase text-[10px]">Project / Site</div>
            <div className="font-bold">{so.project ? `${so.project.code} — ${so.project.name}` : "General Fabrication"}</div>
            <div>Status: <strong className="uppercase">{so.status}</strong></div>
          </div>
        </div>

        <table className="w-full border-collapse border border-slate-400 text-xs">
          <thead className="bg-slate-100 font-bold">
            <tr>
              <th className="p-2 border border-slate-300 text-left">#</th>
              <th className="p-2 border border-slate-300 text-left">Item Description</th>
              <th className="p-2 border border-slate-300 text-center">HSN/SAC</th>
              <th className="p-2 border border-slate-300 text-right">Qty</th>
              <th className="p-2 border border-slate-300 text-center">Unit</th>
              <th className="p-2 border border-slate-300 text-right">Rate</th>
              <th className="p-2 border border-slate-300 text-right">GST %</th>
              <th className="p-2 border border-slate-300 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {so.items.map((it, i) => (
              <tr key={it.id}>
                <td className="p-2 border border-slate-300">{i + 1}</td>
                <td className="p-2 border border-slate-300">{it.description}</td>
                <td className="p-2 border border-slate-300 text-center font-mono">{it.hsnSacCode}</td>
                <td className="p-2 border border-slate-300 text-right font-mono">{Number(it.quantity).toFixed(2)}</td>
                <td className="p-2 border border-slate-300 text-center">{it.unit}</td>
                <td className="p-2 border border-slate-300 text-right font-mono">{formatINR(it.unitPrice)}</td>
                <td className="p-2 border border-slate-300 text-right font-mono">{Number(it.gstRate)}%</td>
                <td className="p-2 border border-slate-300 text-right font-mono font-bold">{formatINR(it.totalAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-between items-start text-xs pt-2">
          <div className="max-w-md space-y-1">
            <div><strong>Amount in Words:</strong> {numberToWordsINR(totalNum)}</div>
            {so.terms && <div className="text-slate-600"><strong>Terms:</strong> {so.terms}</div>}
          </div>
          <div className="w-64 border border-slate-300 rounded p-3 bg-slate-50 space-y-1 font-mono">
            <div className="flex justify-between"><span>Sub Total:</span><span>{formatINR(so.subTotal)}</span></div>
            {Number(so.cgstTotal) > 0 && <div className="flex justify-between"><span>CGST:</span><span>{formatINR(so.cgstTotal)}</span></div>}
            {Number(so.sgstTotal) > 0 && <div className="flex justify-between"><span>SGST:</span><span>{formatINR(so.sgstTotal)}</span></div>}
            {Number(so.igstTotal) > 0 && <div className="flex justify-between"><span>IGST:</span><span>{formatINR(so.igstTotal)}</span></div>}
            <div className="flex justify-between border-t border-slate-300 pt-1 font-black text-sm">
              <span>Grand Total:</span><span>{formatINR(totalNum)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
