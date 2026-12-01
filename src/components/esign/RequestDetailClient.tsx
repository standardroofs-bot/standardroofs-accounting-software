"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Copy,
  Check,
  Download,
  MessageCircle,
  Ban,
  ShieldCheck,
  Clock,
  CheckCircle2,
  ExternalLink,
  Smartphone,
  Trash2,
  RefreshCw,
  Mail,
  QrCode,
  X,
  Info,
} from "lucide-react";
import { CATEGORY_LABELS, type DocumentCategory } from "@/lib/esignTypes";

interface RequestDetailProps {
  request: {
    id: string;
    title: string;
    projectName: string;
    category: string;
    organization?: { name: string } | null;
    message: string;
    status: string;
    signingOrder: string;
    originalHash: string;
    signedHash: string | null;
    hasSignedPdf: boolean;
    createdAt: string;
    completedAt: string | null;
    signers: {
      id: string;
      role: string;
      name: string;
      email: string;
      phone: string;
      status: string;
      token: string;
      viewedAt: string | null;
      signedAt: string | null;
      ipAddress: string | null;
    }[];
    auditEvents: {
      id: string;
      action: string;
      details: string;
      ipAddress: string | null;
      createdAt: string;
    }[];
  };
}

export default function RequestDetailClient({
  request: initialRequest,
  publicBaseUrl = "",
}: RequestDetailProps & { publicBaseUrl?: string }) {
  const router = useRouter();
  const [request, setRequest] = useState(initialRequest);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);
  const [isLiveSyncing, setIsLiveSyncing] = useState(false);
  const [activeBaseUrl, setActiveBaseUrl] = useState(publicBaseUrl);
  const [showUrlEditor, setShowUrlEditor] = useState(false);
  const [customUrlInput, setCustomUrlInput] = useState(publicBaseUrl);
  const [savingUrl, setSavingUrl] = useState(false);
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [deliveryNotice, setDeliveryNotice] = useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);
  const [smsFallbackModal, setSmsFallbackModal] = useState<{
    signerName: string;
    phone: string;
    smsUrl: string;
    smsText: string;
    signUrl: string;
    qrDataUrl: string | null;
    reason?: string;
  } | null>(null);
  const [copiedSms, setCopiedSms] = useState(false);

  // Real-time live status synchronization: polls every 2.5s while pending/partial
  useEffect(() => {
    if (request.status === "COMPLETED" || request.status === "VOIDED") {
      return;
    }

    let isMounted = true;
    const interval = setInterval(async () => {
      if (typeof document !== "undefined" && document.hidden) return;

      try {
        setIsLiveSyncing(true);
        const res = await fetch(`/api/esign/requests/${request.id}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        if (json.request && isMounted) {
          const fresh = json.request;
          setRequest((prev) => {
            const statusChanged = prev.status !== fresh.status;
            const signersChanged =
              JSON.stringify(prev.signers.map((s) => s.status)) !==
              JSON.stringify(fresh.signers.map((s: any) => s.status));

            if (statusChanged || signersChanged) {
              try { router.refresh(); } catch {}
            }

            return {
              ...prev,
              status: fresh.status,
              hasSignedPdf: Boolean(fresh.signedPdfPath),
              signedHash: fresh.signedHash,
              completedAt: fresh.completedAt ? new Date(fresh.completedAt).toISOString() : null,
              signers: fresh.signers.map((s: any) => ({
                id: s.id,
                role: s.role,
                name: s.name,
                email: s.email,
                phone: s.phone,
                status: s.status,
                token: s.token,
                viewedAt: s.viewedAt ? new Date(s.viewedAt).toISOString() : null,
                signedAt: s.signedAt ? new Date(s.signedAt).toISOString() : null,
                ipAddress: s.ipAddress,
              })),
              auditEvents: (fresh.auditEvents || []).map((e: any) => ({
                id: e.id,
                action: e.action,
                details: e.details,
                ipAddress: e.ipAddress,
                createdAt: new Date(e.createdAt).toISOString(),
              })),
            };
          });
        }
      } catch {
        // Silently ignore poll hiccups
      } finally {
        if (isMounted) setIsLiveSyncing(false);
      }
    }, 2500);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [request.id, request.status, router]);

  const isLocalhostBase =
    !activeBaseUrl ||
    activeBaseUrl.includes("localhost") ||
    activeBaseUrl.includes("127.0.0.1");

  async function savePublicBaseUrl(e: React.FormEvent) {
    e.preventDefault();
    setSavingUrl(true);
    try {
      const res = await fetch("/api/esign/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ esignPublicUrl: customUrlInput.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setActiveBaseUrl(data.resolvedUrl || customUrlInput.trim());
        setShowUrlEditor(false);
        setDeliveryNotice({
          type: "success",
          text: `Public E-Sign base URL updated to ${data.resolvedUrl}. All WhatsApp, SMS & Email links now use it!`,
        });
        router.refresh();
      } else {
        setDeliveryNotice({ type: "error", text: data.error || "Failed to save Public URL." });
      }
    } finally {
      setSavingUrl(false);
    }
  }

  function getSignUrl(token: string) {
    if (activeBaseUrl && !activeBaseUrl.includes("localhost") && !activeBaseUrl.includes("127.0.0.1")) {
      return `${activeBaseUrl.replace(/\/+$/, "")}/sign/${token}`;
    }
    if (typeof window !== "undefined") {
      return `${window.location.origin}/sign/${token}`;
    }
    if (activeBaseUrl) {
      return `${activeBaseUrl.replace(/\/+$/, "")}/sign/${token}`;
    }
    return `/sign/${token}`;
  }

  async function copyLink(signerId: string, token: string) {
    const url = getSignUrl(token);
    await navigator.clipboard.writeText(url);
    setCopiedId(signerId);
    setTimeout(() => setCopiedId(null), 2500);
  }

  function buildShareMessage(
    signer: RequestDetailProps["request"]["signers"][number]
  ) {
    const signUrl = getSignUrl(signer.token);
    const orgName = (request as any).organization?.name || "Our Organization";
    return `Hello ${signer.name},\n\n${orgName} has sent you "${request.title}"${
      request.projectName ? ` (${request.projectName})` : ""
    } for electronic signature.\n\nReview & Sign here:\n${signUrl}`;
  }

  async function sendChannel(
    signer: RequestDetailProps["request"]["signers"][number],
    channel: "WHATSAPP" | "EMAIL" | "SMS",
    useWhatsappApp = false
  ) {
    const key = `${signer.id}:${channel}`;
    setSendingKey(key);
    setDeliveryNotice(null);
    try {
      const res = await fetch("/api/esign/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: request.id,
          signerId: signer.id,
          channel,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setDeliveryNotice({
          type: "error",
          text: data.error || `Failed to dispatch via ${channel}.`,
        });
        return;
      }

      router.refresh();

      if (channel === "WHATSAPP") {
        const waUrl: string = data.dispatch?.whatsapp?.deepLink || "";
        if (useWhatsappApp) {
          const digits = signer.phone.replace(/\D/g, "");
          const normDigits = digits.length === 10 ? `91${digits}` : digits;
          const textParam = encodeURIComponent(data.dispatch?.whatsapp?.message || buildShareMessage(signer));
          window.location.href = normDigits
            ? `whatsapp://send?phone=${normDigits}&text=${textParam}`
            : `whatsapp://send?text=${textParam}`;
        } else if (waUrl) {
          window.open(waUrl, "_blank", "noopener,noreferrer");
        }
        setDeliveryNotice({
          type: "success",
          text: `WhatsApp invite prepared & logged for ${signer.name}.`,
        });
      } else if (channel === "EMAIL") {
        const em = data.dispatch?.email;
        if (em?.sent) {
          setDeliveryNotice({
            type: "success",
            text: `Signing email sent to ${signer.email} via ${em.provider?.toUpperCase() || "SMTP"}.`,
          });
        } else {
          if (em?.mailtoUrl) {
            window.location.href = em.mailtoUrl;
          }
          setDeliveryNotice({
            type: "info",
            text: `Opened your default email client (mailto fallback). Tip: ${
              em?.reason || "Add SMTP_HOST/SMTP_USER/SMTP_PASS or RESEND_API_KEY in .env for 1-click background email."
            }`,
          });
        }
      } else if (channel === "SMS") {
        const sm = data.dispatch?.sms;
        if (sm?.autoSent) {
          setDeliveryNotice({
            type: "success",
            text: `SMS dispatched to ${signer.phone} via ${sm.provider?.toUpperCase() || "Gateway"}.`,
          });
        } else {
          setSmsFallbackModal({
            signerName: signer.name,
            phone: signer.phone,
            smsUrl: sm?.smsUrl || `sms:${signer.phone}`,
            smsText: sm?.smsText || buildShareMessage(signer),
            signUrl: data.signUrl || getSignUrl(signer.token),
            qrDataUrl: data.qrDataUrl || null,
            reason: sm?.reason,
          });
        }
      }
    } catch {
      setDeliveryNotice({
        type: "error",
        text: "Network error while dispatching invitation.",
      });
    } finally {
      setSendingKey(null);
    }
  }

  async function handleVoid() {
    if (!confirm("Void this signature request? Signers will no longer be able to sign it.")) {
      return;
    }
    setVoiding(true);
    try {
      await fetch(`/api/esign/requests/${request.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "void" }),
      });
      router.refresh();
    } finally {
      setVoiding(false);
    }
  }

  async function handleDelete() {
    if (!confirm(`Delete "${request.title}" permanently?`)) return;
    const res = await fetch(`/api/esign/requests/${request.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      router.push("/e-sign");
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3">
          <Link
            href="/e-sign"
            className="p-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 mt-0.5"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900">
                {request.title}
              </h1>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                request.status === "COMPLETED"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : request.status === "PARTIAL"
                  ? "bg-blue-50 text-blue-800 border-blue-200"
                  : request.status === "VOIDED"
                  ? "bg-slate-100 text-slate-600 border-slate-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}>
                {request.status}
              </span>
              {(request.status === "PENDING" || request.status === "PARTIAL") && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                  Live Real-time Sync
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-3">
              <span>
                {CATEGORY_LABELS[request.category as DocumentCategory] ||
                  request.category}
              </span>
              {request.projectName && <span>Project: {request.projectName}</span>}
              <span>Order: {request.signingOrder}</span>
              <span>ID: {request.id}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/esign/requests/${request.id}/pdf?variant=original&download=1`}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            Original PDF
          </a>
          {request.hasSignedPdf && (
            <>
              <a
                href={`/api/esign/requests/${request.id}/pdf?variant=certificate&download=1`}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold"
                title="Download Section 65B Certificate & ID annexures only"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                Certificate Only
              </a>
              <a
                href={`/api/esign/requests/${request.id}/pdf?variant=signed&download=1`}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs"
              >
                <Download className="w-3.5 h-3.5" />
                Full Signed Package
              </a>
            </>
          )}
          {request.status !== "COMPLETED" && request.status !== "VOIDED" && (
            <button
              onClick={handleVoid}
              disabled={voiding}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold cursor-pointer"
            >
              <Ban className="w-3.5 h-3.5" />
              Void
            </button>
          )}
          <button
            onClick={handleDelete}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        </div>
      </div>

      {/* Signers & Share Links */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-slate-900">Signers &amp; Sharing Links</span>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-slate-500">
              Active Base:{" "}
              <code className={`px-1.5 py-0.5 rounded ${isLocalhostBase ? "bg-amber-50 text-amber-800 border border-amber-200" : "bg-emerald-50 text-emerald-700 border border-emerald-200"}`}>
                {activeBaseUrl || "http://localhost:3000"}
              </code>
            </span>
            <button
              type="button"
              onClick={() => setShowUrlEditor((v) => !v)}
              className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
            >
              {showUrlEditor ? "Close URL Settings" : "Configure Public URL"}
            </button>
          </div>
        </div>

        {showUrlEditor && (
          <form onSubmit={savePublicBaseUrl} className="mx-4 mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-2 text-xs">
            <input
              type="url"
              value={customUrlInput}
              onChange={(e) => setCustomUrlInput(e.target.value)}
              placeholder="https://erp.standardroofs.in or https://xxxx.trycloudflare.com"
              className="flex-1 min-w-[240px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900"
            />
            <button
              type="submit"
              disabled={savingUrl}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
            >
              {savingUrl ? "Saving..." : "Save Public HTTPS URL"}
            </button>
          </form>
        )}

        {isLocalhostBase && (
          <div className="mx-4 mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start justify-between gap-3">
            <div>
              <strong>Localhost Detected ({activeBaseUrl || "localhost:3000"}):</strong> WhatsApp &amp; SMS on external phones will NOT make <code>localhost</code> clickable or openable until <code>NEXT_PUBLIC_APP_URL</code> or a Public HTTPS Tunnel URL is configured (e.g., <code>https://erp.standardroofs.in</code> or a Cloudflare Tunnel).
            </div>
            <button
              type="button"
              onClick={() => setShowUrlEditor(true)}
              className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
            >
              Set Public URL
            </button>
          </div>
        )}

        {deliveryNotice && (
          <div
            className={`mx-4 mt-4 p-3 rounded-xl border text-xs font-medium flex items-start justify-between gap-3 ${
              deliveryNotice.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : deliveryNotice.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-800"
                : "bg-indigo-50 border-indigo-200 text-indigo-800"
            }`}
          >
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{deliveryNotice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setDeliveryNotice(null)}
              className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <div className="divide-y divide-slate-100">
          {request.signers.map((s) => (
            <div
              key={s.id}
              className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900">{s.name}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-orange-50 text-orange-800 font-semibold border border-orange-200">
                    {s.role}
                  </span>
                  {s.status === "SIGNED" ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Signed
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                      <Clock className="w-3.5 h-3.5" />
                      {s.status}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-2">
                  <span>{s.email || "No email"}</span>
                  {s.phone && <span>• {s.phone}</span>}
                  {s.viewedAt && (
                    <span className="text-blue-700 font-medium">
                      • Opened {new Date(s.viewedAt).toLocaleString()}
                    </span>
                  )}
                  {s.signedAt && (
                    <span className="text-emerald-700 font-medium">
                      • Signed {new Date(s.signedAt).toLocaleString()}
                    </span>
                  )}
                  {s.ipAddress && <span>• IP: {s.ipAddress}</span>}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyLink(s.id, s.token)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  {copiedId === s.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Signing Link
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={sendingKey === `${s.id}:WHATSAPP`}
                  onClick={() => sendChannel(s, "WHATSAPP", false)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  title="Send clickable signing link via WhatsApp & log in Audit Trail"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  {sendingKey === `${s.id}:WHATSAPP` ? "Sending..." : "WhatsApp"}
                </button>

                <button
                  type="button"
                  disabled={sendingKey === `${s.id}:WHATSAPP`}
                  onClick={() => sendChannel(s, "WHATSAPP", true)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold cursor-pointer"
                  title="Opens directly in WhatsApp Desktop App"
                >
                  WA App
                </button>

                <button
                  type="button"
                  disabled={sendingKey === `${s.id}:EMAIL`}
                  onClick={() => sendChannel(s, "EMAIL")}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  title="Send via SMTP/Resend (or pre-filled Email client fallback)"
                >
                  <Mail className="w-3.5 h-3.5" />
                  {sendingKey === `${s.id}:EMAIL` ? "Sending..." : "Email"}
                </button>

                <button
                  type="button"
                  disabled={sendingKey === `${s.id}:SMS`}
                  onClick={() => sendChannel(s, "SMS")}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  title="Send via Fast2SMS/Twilio or open SMS + QR modal"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  {sendingKey === `${s.id}:SMS` ? "Sending..." : "SMS / QR"}
                </button>

                <Link
                  href={`/sign/${s.token}`}
                  target="_blank"
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  <span>Open Portal</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Cryptographic Hashes & Audit Log */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 shadow-xs">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <ShieldCheck className="w-5 h-5 text-orange-700" />
            <span>Tamper-Evidence Checksums</span>
          </div>
          <div className="text-xs space-y-2">
            <div>
              <div className="font-semibold text-slate-600">
                Original PDF SHA-256:
              </div>
              <code className="block mt-1 p-2 bg-slate-50 border border-slate-200 rounded-lg break-all text-[11px] text-slate-700">
                {request.originalHash}
              </code>
            </div>
            {request.signedHash && (
              <div>
                <div className="font-semibold text-emerald-700">
                  Final Signed PDF SHA-256:
                </div>
                <code className="block mt-1 p-2 bg-emerald-50 border border-emerald-200 rounded-lg break-all text-[11px] text-emerald-900">
                  {request.signedHash}
                </code>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 shadow-xs">
          <div className="font-semibold text-slate-900">Audit Trail</div>
          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {request.auditEvents.map((ev) => (
              <div
                key={ev.id}
                className="text-xs border-l-2 border-orange-600 pl-3 py-0.5"
              >
                <div className="font-semibold text-slate-800">
                  {ev.action} —{" "}
                  <span className="font-normal text-slate-500">
                    {new Date(ev.createdAt).toLocaleString()}
                  </span>
                </div>
                <div className="text-slate-600">{ev.details}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* SMS Fallback + Mobile QR Code Modal */}
      {smsFallbackModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-blue-600" />
                <span className="font-bold text-sm text-slate-900">
                  SMS &amp; Mobile QR • {smsFallbackModal.signerName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSmsFallbackModal(null)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              {smsFallbackModal.qrDataUrl && (
                <div className="flex flex-col items-center bg-slate-50 border border-slate-200 rounded-xl p-4">
                  <img
                    src={smsFallbackModal.qrDataUrl}
                    alt="Scan to Sign QR"
                    className="w-40 h-40 rounded-lg border border-slate-200 bg-white p-1.5"
                  />
                  <span className="text-[11px] font-semibold text-slate-600 mt-2">
                    Scan with phone camera to open signing page directly
                  </span>
                </div>
              )}

              {(smsFallbackModal.signUrl.includes("localhost") || smsFallbackModal.signUrl.includes("127.0.0.1")) && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                  <strong>Localhost Detected:</strong> WhatsApp &amp; SMS on external phones will NOT make <code>localhost</code> clickable or openable until a public <code>https://</code> URL is set.
                </div>
              )}

              <div>
                <div className="font-semibold text-slate-700 mb-1">Direct Signing Link</div>
                <a
                  href={smsFallbackModal.signUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block p-2.5 rounded-xl bg-blue-50/70 border border-blue-200 text-blue-700 hover:underline font-medium break-all"
                >
                  {smsFallbackModal.signUrl}
                </a>
              </div>

              <div>
                <div className="font-semibold text-slate-700 mb-1">SMS Message Ready to Send</div>
                <pre className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700 whitespace-pre-wrap break-all font-sans">
                  {smsFallbackModal.smsText}
                </pre>
              </div>

              {smsFallbackModal.reason && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
                  <strong>Gateway Tip:</strong> {smsFallbackModal.reason}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <a
                  href={smsFallbackModal.smsUrl}
                  className="px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold"
                >
                  Open Device SMS App
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(smsFallbackModal.smsText);
                    setCopiedSms(true);
                    setTimeout(() => setCopiedSms(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                >
                  {copiedSms ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSms ? "Copied SMS Text!" : "Copy SMS Text"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}



