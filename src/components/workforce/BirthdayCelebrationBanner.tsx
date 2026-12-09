"use client";

import React, { useState } from "react";
import { Cake, Sparkles, PartyPopper, X } from "lucide-react";

export interface BirthdayPerson {
  id: string;
  name: string;
  employeeCode: string;
  dateLabel?: string;
  daysUntil?: number;
}

const CONFETTI_DOTS = [
  { left: "6%", delay: "0s", color: "bg-pink-400" },
  { left: "16%", delay: "0.25s", color: "bg-amber-300" },
  { left: "28%", delay: "0.5s", color: "bg-emerald-400" },
  { left: "42%", delay: "0.15s", color: "bg-sky-400" },
  { left: "58%", delay: "0.4s", color: "bg-violet-400" },
  { left: "72%", delay: "0.1s", color: "bg-rose-400" },
  { left: "84%", delay: "0.35s", color: "bg-yellow-300" },
  { left: "93%", delay: "0.2s", color: "bg-teal-400" },
];

export default function BirthdayCelebrationBanner({
  todaysBirthdays = [],
  upcomingBirthdays = [],
}: {
  todaysBirthdays?: BirthdayPerson[];
  upcomingBirthdays?: BirthdayPerson[];
}) {
  const [previewPerson, setPreviewPerson] = useState<BirthdayPerson | null>(null);
  const [dismissedToday, setDismissedToday] = useState(false);

  const activeCelebration =
    previewPerson || (!dismissedToday && todaysBirthdays.length > 0 ? todaysBirthdays[0] : null);

  if (!activeCelebration && upcomingBirthdays.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2.5">
      {activeCelebration && (
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-fuchsia-600 via-indigo-600 to-amber-500 text-white p-4 sm:p-5 shadow-lg border border-white/20">
          {/* Animated floating confetti dots */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {CONFETTI_DOTS.map((d, i) => (
              <span
                key={i}
                style={{ left: d.left, animationDelay: d.delay }}
                className={`absolute top-2 w-2.5 h-2.5 rounded-full ${d.color} opacity-80 animate-bounce`}
              />
            ))}
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-sm border border-white/30 flex items-center justify-center shrink-0 animate-pulse">
                <Cake className="w-6 h-6 text-yellow-200" />
              </div>
              <div>
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-yellow-200">
                  <PartyPopper className="w-4 h-4" />
                  <span>{previewPerson ? "Birthday Wish Preview" : "Happy Birthday Today!"}</span>
                </div>
                <div className="text-base sm:text-lg font-black tracking-tight mt-0.5">
                  Wishing {activeCelebration.name} ({activeCelebration.employeeCode}) a wonderful Birthday!
                  {todaysBirthdays.length > 1 && !previewPerson && (
                    <span className="text-xs font-semibold text-white/90 ml-2">
                      +{todaysBirthdays.length - 1} more today
                    </span>
                  )}
                </div>
                <p className="text-xs text-white/85 mt-0.5">
                  Thank you for being a valued part of the team. Wishing you health, success, and happiness!
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (previewPerson) setPreviewPerson(null);
                else setDismissedToday(true);
              }}
              className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
              title="Close celebration banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {upcomingBirthdays.length > 0 && !activeCelebration && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-pink-50 via-indigo-50 to-amber-50 border border-indigo-200/80 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="w-4 h-4 text-pink-600 shrink-0" />
            <span className="font-bold text-slate-800">Upcoming Birthdays (Next 30 Days):</span>
            {upcomingBirthdays.slice(0, 4).map((b) => (
              <span
                key={b.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-800 font-semibold"
              >
                {b.name} ({b.dateLabel || ""}{b.daysUntil !== undefined ? ` • ${b.daysUntil === 0 ? "Today" : `${b.daysUntil}d`}` : ""})
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setPreviewPerson(upcomingBirthdays[0])}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] shadow-2xs cursor-pointer transition"
          >
            <Cake className="w-3.5 h-3.5" />
            <span>Preview Birthday Wish</span>
          </button>
        </div>
      )}
    </div>
  );
}
