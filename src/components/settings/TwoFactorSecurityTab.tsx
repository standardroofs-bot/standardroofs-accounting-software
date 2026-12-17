"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck, QrCode, RefreshCw, Smartphone, CheckCircle2, AlertCircle, KeyRound } from "lucide-react";

interface Account2faRow {
  id: string;
  name: string;
  email: string;
  role: string;
  maskedPhone: string;
  isOfficialBound: boolean;
  twoFactorEnabled: boolean;
  hasTotpPaired: boolean;
  verifiedOnce?: boolean;
}

export default function TwoFactorSecurityTab() {
  const [accounts, setAccounts] = useState<Account2faRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [qrModal, setQrModal] = useState<{
    email: string;
    name: string;
    maskedPhone: string;
    qrDataUrl: string;
    manualKey: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAccounts = async () => {
    try {
      setLoading(true);
      setError("");
      const res = await fetch("/api/auth/2fa-setup?list=1", { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        setAccounts(data.accounts || []);
      } else {
        setError(data.error || "Failed to load 2FA accounts.");
      }
    } catch (err: any) {
      setError(err.message || "Network error.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  const handleViewQr = async (acc: Account2faRow) => {
    try {
      setBusyId(acc.id);
      setError("");
      const res = await fetch(`/api/auth/2fa-setup?userId=${encodeURIComponent(acc.id)}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        setQrModal({
          email: data.email,
          name: data.name || acc.name,
          maskedPhone: data.maskedPhone,
          qrDataUrl: data.qrDataUrl,
          manualKey: data.manualKey,
        });
      } else {
        setError(data.error || "Failed to load QR code.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleResetTotp = async (acc: Account2faRow) => {
    try {
      setBusyId(acc.id);
      setError("");
      setMessage("");
      const res = await fetch("/api/auth/2fa-setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_totp", targetUserId: acc.id }),
      });
      const data = await res.json();
      if (data.success) {
        setMessage(data.message || `Reset authenticator for ${acc.email}`);
        setQrModal({
          email: data.email,
          name: acc.name,
          maskedPhone: data.maskedPhone,
          qrDataUrl: data.qrDataUrl,
          manualKey: data.manualKey,
        });
        loadAccounts();
      } else {
        setError(data.error || "Failed to reset authenticator.");
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 dark:bg-blue-950/30 dark:border-blue-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              One-Time 2FA &amp; Zoho OneAuth Authenticator
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              First-time sign-in requires confirming the account&apos;s bound mobile number, scanning the Zoho OneAuth QR code, and verifying the 6-digit code once. Subsequent logins work directly without re-entering a code unless Reset Device is clicked.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadAccounts}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white dark:bg-slate-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:bg-slate-50"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 size={15} />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/50 border-b border-border text-[10.5px] uppercase font-bold text-muted-foreground">
            <tr>
              <th className="py-3 px-4">Account &amp; Role</th>
              <th className="py-3 px-4">Bound Mobile (Locked)</th>
              <th className="py-3 px-4">2FA Status</th>
              <th className="py-3 px-4 text-right">Zoho OneAuth Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-muted-foreground">
                  Loading 2FA security registry...
                </td>
              </tr>
            ) : accounts.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-muted-foreground">
                  No active user accounts found.
                </td>
              </tr>
            ) : (
              accounts.map((acc) => (
                <tr key={acc.id} className="hover:bg-muted/30">
                  <td className="py-3 px-4">
                    <div className="font-bold text-foreground">{acc.name}</div>
                    <div className="text-[11px] font-mono text-muted-foreground">{acc.email}</div>
                    <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {acc.role}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono font-semibold text-foreground">
                    <div className="flex items-center gap-1.5">
                      <Smartphone size={13} className="text-blue-600" />
                      <span>{acc.maskedPhone}</span>
                    </div>
                    {acc.isOfficialBound && (
                      <span className="text-[10px] text-emerald-700 font-semibold">Official Account Lock</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-bold">
                      <CheckCircle2 size={11} />
                      <span>{acc.verifiedOnce ? "Verified (1-Time)" : "Pending 1st Verification"}</span>
                    </span>
                    <div className="text-[10.5px] text-muted-foreground mt-1">
                      {acc.hasTotpPaired ? "Zoho OneAuth Ready" : "Pending QR Pairing"}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === acc.id}
                        onClick={() => handleViewQr(acc)}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <QrCode size={13} />
                        <span>View / Pair QR</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === acc.id}
                        onClick={() => handleResetTotp(acc)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <KeyRound size={13} />
                        <span>Reset Device</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {qrModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-sm w-full p-5 space-y-4 text-center">
            <div>
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Zoho OneAuth QR Setup
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                {qrModal.name} ({qrModal.email}) • {qrModal.maskedPhone}
              </p>
            </div>
            <div className="flex justify-center bg-white p-3 rounded-xl border border-slate-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrModal.qrDataUrl} alt="Zoho OneAuth QR Code" className="w-48 h-48" />
            </div>
            <div className="text-[11px] bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500 font-semibold">Manual Setup Key (TOTP)</div>
              <div className="font-mono font-bold text-slate-900 dark:text-slate-100 select-all mt-0.5 break-all">
                {qrModal.manualKey}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setQrModal(null)}
              className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer hover:bg-slate-800"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
