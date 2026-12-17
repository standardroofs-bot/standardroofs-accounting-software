"use client";

import { Printer, ArrowLeft, MessageCircle, Mail } from "lucide-react";
import Link from "next/link";

interface PrintButtonProps {
  backUrl?: string;
  title?: string;
  shareSubject?: string;
  shareText?: string;
  shareEmail?: string | null;
}

export default function PrintButton({
  backUrl = "/invoices",
  title = "Print / Save as PDF (A4)",
  shareSubject,
  shareText,
  shareEmail,
}: PrintButtonProps) {
  const waHref = shareText ? `https://wa.me/?text=${encodeURIComponent(shareText)}` : null;
  const mailHref = shareText
    ? `mailto:${encodeURIComponent(shareEmail || "")}?subject=${encodeURIComponent(shareSubject || "Standard Roofs Document")}&body=${encodeURIComponent(shareText)}`
    : null;

  return (
    <div className="max-w-[210mm] mx-auto mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden px-4">
      <Link
        href={backUrl}
        className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-bold flex items-center gap-1.5"
      >
        <ArrowLeft size={14} /> Back
      </Link>
      <div className="flex items-center gap-2">
        {waHref && (
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow flex items-center gap-1.5"
          >
            <MessageCircle size={14} /> Share WhatsApp
          </a>
        )}
        {mailHref && (
          <a
            href={mailHref}
            className="px-3 py-2 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-xs font-bold shadow flex items-center gap-1.5"
          >
            <Mail size={14} /> Share Email
          </a>
        )}
        <button
          type="button"
          onClick={() => window.print()}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow flex items-center gap-2 cursor-pointer transition active:scale-95"
        >
          <Printer size={16} /> {title}
        </button>
      </div>
    </div>
  );
}
