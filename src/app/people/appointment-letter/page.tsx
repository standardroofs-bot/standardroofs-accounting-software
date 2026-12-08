"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Printer, FileText } from "lucide-react";

interface EmployeeOption {
  id: string;
  employeeCode: string;
  name: string;
  role?: string | null;
  category: string;
  primaryResponsibilities?: string | null;
  workTiming?: string | null;
  timingCalendarNotes?: string | null;
  bonusPolicyNote?: string | null;
}

const DEFAULT_RESPONSIBILITIES =
  "Execute assigned site/office duties diligently, maintain daily reporting with your Reporting Manager, adhere to company safety & quality standards, and uphold Standard Roofs' code of conduct.";
const DEFAULT_WORK_TIMING =
  "Monday to Saturday, 09:00 AM to 06:00 PM (with 1-hour lunch break). Site-assigned staff follow project site schedules.";
const DEFAULT_TIMING_CALENDAR =
  "Sunday is the weekly off. Paid Leaves (PL) and Unpaid Leaves (UP) are governed by the annual company holiday & leave calendar and require prior approval from your Reporting Manager and HR.";
const DEFAULT_BONUS =
  "Performance-Based Bonus: Any annual or periodic bonus is strictly discretionary and depends upon individual performance and company profitability. There is no guaranteed bonus promise.";

export default function AppointmentLetterPage() {
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [responsibilities, setResponsibilities] = useState(DEFAULT_RESPONSIBILITIES);
  const [workTiming, setWorkTiming] = useState(DEFAULT_WORK_TIMING);
  const [timingCalendar, setTimingCalendar] = useState(DEFAULT_TIMING_CALENDAR);
  const [bonusNote, setBonusNote] = useState(DEFAULT_BONUS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/labour?limit=500", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const list: EmployeeOption[] = d.employees || d.data || d.rows || [];
        setEmployees(list);
        if (list.length > 0) {
          setSelectedId(list[0].id);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const selected = employees.find((e) => e.id === selectedId) || null;

  useEffect(() => {
    if (!selected) return;
    setResponsibilities(selected.primaryResponsibilities || DEFAULT_RESPONSIBILITIES);
    setWorkTiming(selected.workTiming || DEFAULT_WORK_TIMING);
    setTimingCalendar(selected.timingCalendarNotes || DEFAULT_TIMING_CALENDAR);
    setBonusNote(selected.bonusPolicyNote || DEFAULT_BONUS);
  }, [selected]);

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-5">
      <div className="print:hidden flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <Link
            href="/people"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 text-sm font-medium"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to People
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-5 h-5 text-blue-600" />
              Appointment Letter Generator
            </h1>
            <p className="text-xs text-slate-500">
              Printable &amp; PDF-ready appointment letter with company policy terms
            </p>
          </div>
        </div>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
        >
          <Printer className="w-4 h-4" />
          Print / Save PDF
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Controls */}
        <div className="print:hidden bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Select Employee</label>
            {loading ? (
              <div className="text-xs text-slate-500">Loading employees...</div>
            ) : (
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.employeeCode} — {emp.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              1. Primary Responsibilities
            </label>
            <textarea
              rows={3}
              value={responsibilities}
              onChange={(e) => setResponsibilities(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">2. Work Timing</label>
            <textarea
              rows={2}
              value={workTiming}
              onChange={(e) => setWorkTiming(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              3. Timing Calendar (Paid &amp; Unpaid Leaves)
            </label>
            <textarea
              rows={3}
              value={timingCalendar}
              onChange={(e) => setTimingCalendar(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              4. Bonus (Performance-Based)
            </label>
            <textarea
              rows={3}
              value={bonusNote}
              onChange={(e) => setBonusNote(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
            />
          </div>
        </div>

        {/* Printable Letter */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-8 shadow-sm print:border-0 print:shadow-none space-y-5 text-slate-800">
          <div className="border-b-2 border-slate-800 pb-4 flex justify-between items-start">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">STANDARD ROOFS</h2>
              <p className="text-xs text-slate-500">Letter of Appointment</p>
            </div>
            <div className="text-right text-xs text-slate-500">
              Date: {new Date().toISOString().slice(0, 10)}
            </div>
          </div>

          <div className="text-sm space-y-1">
            <p>
              <strong>To:</strong> {selected?.name || "Employee Name"}{" "}
              {selected?.employeeCode ? `(${selected.employeeCode})` : ""}
            </p>
            <p>
              <strong>Designation:</strong> {selected?.role || selected?.category || "Staff"}
            </p>
          </div>

          <p className="text-sm leading-relaxed">
            We are pleased to offer you an appointment with <strong>Standard Roofs</strong> under the
            following terms and conditions:
          </p>

          <div className="space-y-4 text-sm leading-relaxed">
            <div>
              <h3 className="font-bold text-slate-900">1. Primary Responsibilities</h3>
              <p className="text-slate-700 mt-0.5">{responsibilities}</p>
            </div>
            <div>
              <h3 className="font-bold text-slate-900">2. Work Timing</h3>
              <p className="text-slate-700 mt-0.5">{workTiming}</p>
            </div>
            <div>
              <h3 className="font-bold text-slate-900">
                3. Timing Calendar (Paid and Unpaid Leaves)
              </h3>
              <p className="text-slate-700 mt-0.5">{timingCalendar}</p>
            </div>
            <div>
              <h3 className="font-bold text-slate-900">4. Bonus</h3>
              <p className="text-slate-700 mt-0.5">{bonusNote}</p>
            </div>
          </div>

          <div className="pt-10 grid grid-cols-2 gap-8 text-xs text-slate-600">
            <div>
              <div className="border-t border-slate-400 pt-2 font-semibold">
                Authorized Signatory (Standard Roofs)
              </div>
            </div>
            <div>
              <div className="border-t border-slate-400 pt-2 font-semibold">
                Employee Acceptance Signature
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
