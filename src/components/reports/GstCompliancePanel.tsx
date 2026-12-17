"use client";

import React, { useEffect, useState } from "react";
import * as XLSX from "xlsx";
import { formatINR } from "@/lib/decimal";
import { AlertTriangle, CheckCircle2, FileCheck2, Upload, Plus } from "lucide-react";

export function GstCompliancePanel() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<"gstr1_3b" | "gstr2b" | "rcm_challans" | "exceptions" | "lifecycle">("gstr1_3b");

  const [challanForm, setChallanForm] = useState({ challanNumber: "", cinNumber: "", taxHead: "CGST", amount: "", paymentMode: "NET_BANKING" });
  const [statusForm, setStatusForm] = useState({ returnType: "GSTR3B", status: "REVIEWED", arnNumber: "", filedOutputTax: "", amendmentReason: "" });

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/gst/compliance?year=${year}&month=${month}`);
      const j = await res.json();
      if (j.success) setData(j);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [year, month]);

  const handleImport2b = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    let rows: any[] = [];
    if (file.name.endsWith(".json")) {
      const text = await file.text();
      const parsed = JSON.parse(text);
      rows = Array.isArray(parsed) ? parsed : parsed.rows || parsed.data || [];
    } else {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array", cellDates: true });
      rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
    }
    const normalized = rows.map((r) => ({
      supplierGstin: r.supplierGstin || r["Supplier GSTIN"] || r.GSTIN || "",
      supplierName: r.supplierName || r["Supplier Name"] || "",
      invoiceNumber: r.invoiceNumber || r["Invoice Number"] || r["Inv No"] || "",
      invoiceDate: r.invoiceDate || r["Invoice Date"] || new Date().toISOString().slice(0, 10),
      taxableAmount: r.taxableAmount || r["Taxable Value"] || r.Taxable || 0,
      cgstAmount: r.cgstAmount || r.CGST || 0,
      sgstAmount: r.sgstAmount || r.SGST || 0,
      igstAmount: r.igstAmount || r.IGST || 0,
      itcAvailable: r.itcAvailable || "YES",
    }));

    const res = await fetch("/api/gst/compliance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "IMPORT_GSTR2B", year, month, rows: normalized }),
    });
    const j = await res.json();
    if (j.success) loadData();
    else alert(j.error);
  };

  return (
    <div className="space-y-5">
      {/* Period Selector & Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded-xl p-4">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-bold">GST Return Period:</span>
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="p-2 border rounded-lg bg-background font-bold">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>{String(m).padStart(2, "0")}</option>
            ))}
          </select>
          <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-24 p-2 border rounded-lg bg-background font-mono font-bold" />
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              ["gstr1_3b", "GSTR-1 & 3B Summary"],
              ["gstr2b", "GSTR-2B / ITC Reco"],
              ["rcm_challans", "RCM & Challans"],
              ["exceptions", "GST Exceptions"],
              ["lifecycle", "Filing Status & Amendments"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k)}
              className={`px-3 py-1.5 rounded-lg font-bold border ${subTab === k ? "bg-amber-500 text-slate-950 border-amber-500" : "bg-background border-border"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading || !data ? (
        <div className="py-12 text-center text-xs text-muted-foreground">Loading GST compliance figures...</div>
      ) : (
        <>
          {subTab === "gstr1_3b" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <div className="bg-card border border-border rounded-xl p-5 space-y-3">
                <h4 className="font-black text-sm">GSTR-1 Preparation (Outward Supplies)</h4>
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-3 rounded-lg bg-muted/40"><div>B2B Invoices ({data.gstr1.b2bCount})</div><div className="font-mono font-bold text-sm">{formatINR(data.gstr1.b2bTaxable)}</div></div>
                  <div className="p-3 rounded-lg bg-muted/40"><div>B2C Invoices ({data.gstr1.b2cCount})</div><div className="font-mono font-bold text-sm">{formatINR(data.gstr1.b2cTaxable)}</div></div>
                  <div className="p-3 rounded-lg bg-muted/40"><div>Credit / Debit Notes</div><div className="font-mono font-bold text-sm">{data.gstr1.creditDebitNotesCount}</div></div>
                  <div className="p-3 rounded-lg bg-muted/40"><div>Customer Advances</div><div className="font-mono font-bold text-sm">{data.gstr1.advancesCount}</div></div>
                </div>
                <div className="font-bold pt-2">HSN / SAC Summary ({data.gstr1.hsnSummary.length})</div>
                <div className="max-h-52 overflow-y-auto border rounded-lg">
                  <table className="w-full text-[11px]">
                    <thead className="bg-muted/60"><tr><th className="p-2 text-left">HSN/SAC</th><th className="p-2">Unit</th><th className="p-2 text-right">Qty</th><th className="p-2 text-right">Taxable</th><th className="p-2 text-right">Total</th></tr></thead>
                    <tbody>
                      {data.gstr1.hsnSummary.map((h: any, idx: number) => (
                        <tr key={idx} className="border-t"><td className="p-2 font-mono">{h.hsnSacCode}</td><td className="p-2 text-center">{h.unit}</td><td className="p-2 text-right font-mono">{h.qty}</td><td className="p-2 text-right font-mono">{formatINR(h.taxable)}</td><td className="p-2 text-right font-mono font-bold">{formatINR(h.total)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-card border border-border rounded-xl p-5 space-y-3">
                <h4 className="font-black text-sm">GSTR-3B Liability &amp; ITC Summary</h4>
                <div className="space-y-2">
                  <div className="flex justify-between p-2 rounded bg-muted/40"><span>Outward Taxable Supplies</span><strong className="font-mono">{formatINR(data.gstr3b.outwardTaxable)}</strong></div>
                  <div className="flex justify-between p-2 rounded bg-muted/40"><span>Exempt / Nil / Non-GST (Bill of Supply)</span><strong className="font-mono">{formatINR(data.gstr3b.outwardNonGst)}</strong></div>
                  <div className="flex justify-between p-2 rounded bg-rose-500/10 text-rose-700"><span>Total Output Tax (CGST+SGST+IGST)</span><strong className="font-mono">{formatINR(data.gstr3b.totalOutputTax)}</strong></div>
                  <div className="flex justify-between p-2 rounded bg-emerald-500/10 text-emerald-700"><span>Eligible Input Tax Credit (ITC)</span><strong className="font-mono">- {formatINR(data.gstr3b.totalEligibleItc)}</strong></div>
                  <div className="flex justify-between p-2 rounded bg-amber-500/10 text-amber-700"><span>Ineligible ITC (Blocked)</span><strong className="font-mono">{formatINR(data.gstr3b.totalIneligibleItc)}</strong></div>
                  <div className="flex justify-between p-2 rounded bg-muted/40"><span>Reverse Charge (RCM) Liability</span><strong className="font-mono">{formatINR(data.gstr3b.rcmLiability)}</strong></div>
                  <div className="flex justify-between p-3 rounded bg-slate-900 text-white font-black text-sm"><span>Net GST Payable</span><span className="font-mono">{formatINR(data.gstr3b.netTaxPayable)}</span></div>
                </div>
              </div>
            </div>
          )}

          {subTab === "gstr2b" && (
            <div className="bg-card border border-border rounded-xl p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-black text-sm">GSTR-2B vs. Purchase Register ITC Reconciliation</h4>
                  <p className="text-muted-foreground">Import GSTR-2B JSON or Excel to classify MATCHED, MISSING_IN_ERP, MISMATCH, or INELIGIBLE.</p>
                </div>
                <label className="px-3.5 py-2 rounded-lg bg-blue-600 text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> Import GSTR-2B (.json / .xlsx)
                  <input type="file" accept=".json,.xlsx,.xls,.csv" onChange={handleImport2b} className="hidden" />
                </label>
              </div>
              <div className="overflow-x-auto border rounded-lg">
                <table className="w-full text-left">
                  <thead className="bg-muted/60 font-bold"><tr><th className="p-2.5">GSTIN</th><th className="p-2.5">Inv No</th><th className="p-2.5">Date</th><th className="p-2.5 text-right">Taxable</th><th className="p-2.5 text-right">Tax</th><th className="p-2.5">Match Status</th><th className="p-2.5">Notes</th></tr></thead>
                  <tbody>
                    {data.gstr2bRows.length === 0 ? (
                      <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No GSTR-2B rows imported for this period.</td></tr>
                    ) : data.gstr2bRows.map((r: any) => (
                      <tr key={r.id} className="border-t">
                        <td className="p-2.5 font-mono">{r.supplierGstin}</td>
                        <td className="p-2.5 font-mono font-bold">{r.invoiceNumber}</td>
                        <td className="p-2.5">{new Date(r.invoiceDate).toLocaleDateString("en-GB")}</td>
                        <td className="p-2.5 text-right font-mono">{formatINR(r.taxableAmount)}</td>
                        <td className="p-2.5 text-right font-mono">{formatINR(Number(r.cgstAmount) + Number(r.sgstAmount) + Number(r.igstAmount))}</td>
                        <td className="p-2.5"><span className="px-2 py-0.5 rounded bg-muted font-bold text-[10px]">{r.matchStatus}</span></td>
                        <td className="p-2.5 text-muted-foreground">{r.mismatchReason || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subTab === "rcm_challans" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <div className="bg-card border border-border rounded-xl p-5 space-y-3">
                <h4 className="font-black text-sm">Reverse Charge (RCM) Register ({data.rcmEntries.length})</h4>
                {data.rcmEntries.length === 0 ? <p className="text-muted-foreground">No RCM entries in this period.</p> : (
                  <table className="w-full"><thead className="bg-muted/60"><tr><th className="p-2 text-left">Voucher</th><th className="p-2 text-left">Party</th><th className="p-2 text-right">Tax</th></tr></thead>
                    <tbody>{data.rcmEntries.map((r: any, i: number) => <tr key={i} className="border-t"><td className="p-2 font-mono">{r.voucherNumber}</td><td className="p-2">{r.party}</td><td className="p-2 text-right font-mono">{formatINR(r.taxAmount)}</td></tr>)}</tbody>
                  </table>
                )}
              </div>
              <div className="bg-card border border-border rounded-xl p-5 space-y-3">
                <h4 className="font-black text-sm">GST Payment / Challan Register (CPIN / CIN)</h4>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await fetch("/api/gst/compliance", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "RECORD_CHALLAN", year, month, ...challanForm }),
                    });
                    const j = await res.json();
                    if (j.success) { setChallanForm({ challanNumber: "", cinNumber: "", taxHead: "CGST", amount: "", paymentMode: "NET_BANKING" }); loadData(); }
                    else alert(j.error);
                  }}
                  className="grid grid-cols-2 gap-2"
                >
                  <input required placeholder="CPIN / Challan No *" value={challanForm.challanNumber} onChange={(e) => setChallanForm({ ...challanForm, challanNumber: e.target.value })} className="p-2 border rounded-lg font-mono" />
                  <input placeholder="CIN Ref" value={challanForm.cinNumber} onChange={(e) => setChallanForm({ ...challanForm, cinNumber: e.target.value })} className="p-2 border rounded-lg font-mono" />
                  <select value={challanForm.taxHead} onChange={(e) => setChallanForm({ ...challanForm, taxHead: e.target.value })} className="p-2 border rounded-lg"><option value="CGST">CGST</option><option value="SGST">SGST</option><option value="IGST">IGST</option><option value="INTEREST">INTEREST</option><option value="LATE_FEE">LATE_FEE</option></select>
                  <input type="number" step="0.01" required placeholder="Amount (₹) *" value={challanForm.amount} onChange={(e) => setChallanForm({ ...challanForm, amount: e.target.value })} className="p-2 border rounded-lg font-mono" />
                  <button type="submit" className="col-span-2 py-2 bg-emerald-600 text-white font-bold rounded-lg flex items-center justify-center gap-1"><Plus className="w-3.5 h-3.5" /> Record GST Challan</button>
                </form>
                <div className="space-y-1.5 pt-2">
                  {data.challans.map((c: any) => (
                    <div key={c.id} className="flex justify-between p-2 rounded border bg-muted/30">
                      <span className="font-mono font-bold">{c.challanNumber} ({c.taxHead})</span>
                      <span className="font-mono font-bold">{formatINR(c.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {subTab === "exceptions" && (
            <div className="bg-card border border-border rounded-xl p-5 space-y-3 text-xs">
              <h4 className="font-black text-sm flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-500" /> GST Exception Report ({data.exceptions.length})</h4>
              {data.exceptions.length === 0 ? (
                <div className="p-6 text-center text-emerald-700 font-bold flex items-center justify-center gap-2"><CheckCircle2 className="w-4 h-4" /> Zero GST exceptions in this period.</div>
              ) : (
                <table className="w-full"><thead className="bg-muted/60"><tr><th className="p-2 text-left">Doc Type</th><th className="p-2 text-left">Doc No</th><th className="p-2 text-left">Party</th><th className="p-2 text-left">Exception</th></tr></thead>
                  <tbody>{data.exceptions.map((ex: any, i: number) => <tr key={i} className="border-t"><td className="p-2">{ex.docType}</td><td className="p-2 font-mono font-bold">{ex.docNo}</td><td className="p-2">{ex.party}</td><td className="p-2 text-rose-600 font-semibold">{ex.issue}</td></tr>)}</tbody>
                </table>
              )}
            </div>
          )}

          {subTab === "lifecycle" && (
            <div className="bg-card border border-border rounded-xl p-5 space-y-4 text-xs">
              <h4 className="font-black text-sm flex items-center gap-2"><FileCheck2 className="w-4 h-4 text-blue-600" /> Return Period Lifecycle &amp; Amendment Log</h4>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await fetch("/api/gst/compliance", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: "UPDATE_RETURN_STATUS",
                      year,
                      month,
                      ...statusForm,
                      preparedTaxable: data.gstr3b.outwardTaxable,
                      preparedOutputTax: data.gstr3b.totalOutputTax,
                      preparedItc: data.gstr3b.totalEligibleItc,
                      ...(statusForm.filedOutputTax ? { filedOutputTax: Number(statusForm.filedOutputTax) } : {}),
                    }),
                  });
                  const j = await res.json();
                  if (j.success) loadData();
                  else alert(j.error);
                }}
                className="grid grid-cols-2 md:grid-cols-5 gap-2"
              >
                <select value={statusForm.returnType} onChange={(e) => setStatusForm({ ...statusForm, returnType: e.target.value })} className="p-2 border rounded-lg font-bold"><option value="GSTR1">GSTR-1</option><option value="GSTR3B">GSTR-3B</option><option value="GSTR2B">GSTR-2B</option></select>
                <select value={statusForm.status} onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value })} className="p-2 border rounded-lg font-bold"><option value="PREPARED">PREPARED</option><option value="REVIEWED">REVIEWED</option><option value="FILED">FILED</option><option value="RECONCILED">RECONCILED</option></select>
                <input placeholder="ARN Number" value={statusForm.arnNumber} onChange={(e) => setStatusForm({ ...statusForm, arnNumber: e.target.value })} className="p-2 border rounded-lg font-mono" />
                <input type="number" step="0.01" placeholder="Filed Output Tax (if diff)" value={statusForm.filedOutputTax} onChange={(e) => setStatusForm({ ...statusForm, filedOutputTax: e.target.value })} className="p-2 border rounded-lg font-mono" />
                <button type="submit" className="py-2 bg-blue-600 text-white font-bold rounded-lg">Save Status</button>
              </form>
              <div className="space-y-2">
                {data.returnPeriods.map((rp: any) => (
                  <div key={rp.id} className="p-3 rounded-lg border bg-muted/30 space-y-1">
                    <div className="flex justify-between font-bold">
                      <span>{rp.returnType} ({String(rp.month).padStart(2, "0")}/{rp.year}) &mdash; <span className="text-blue-600">{rp.status}</span></span>
                      <span className="font-mono">ARN: {rp.arnNumber || "-"}</span>
                    </div>
                    {rp.amendments?.length > 0 && (
                      <div className="text-[11px] text-amber-700 pt-1">
                        Amendments: {rp.amendments.map((a: any) => `${a.fieldChanged} (ERP ${formatINR(a.preparedValue)} vs Filed ${formatINR(a.filedValue)})`).join(", ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
