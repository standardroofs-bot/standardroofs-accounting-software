import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { notifyManagersOfHrAttendanceUpdate } from "@/lib/attendanceApproval";
import { recordAttendanceAuditAndNotify } from "@/lib/attendanceActivity";
import { getTodayISTDateString } from "@/lib/payrollAttendanceSync";

export const dynamic = "force-dynamic";

function normalizeCode(val: unknown): string {
  return String(val ?? "").trim().toUpperCase();
}

function normalizeDate(val: unknown): string | null {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number") {
    // Excel serial date
    const d = XLSX.SSF.parse_date_code(val);
    if (d && d.y && d.m && d.d) {
      return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
    }
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{2}[/-]\d{2}[/-]\d{4}$/.test(s)) {
    const [dd, mm, yyyy] = s.split(/[/-]/);
    return `${yyyy}-${mm}-${dd}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function normalizeMonth(val: unknown): string | null {
  if (!val) return null;
  const s = String(val).trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.slice(0, 7);
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 7);
  return null;
}

function getField(row: Record<string, any>, keys: string[]): any {
  const lowerMap = new Map<string, any>();
  for (const [k, v] of Object.entries(row)) {
    lowerMap.set(k.trim().toLowerCase().replace(/[^a-z0-9]/g, ""), v);
  }
  for (const key of keys) {
    const norm = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (lowerMap.has(norm)) return lowerMap.get(norm);
  }
  return undefined;
}

export async function POST(req: NextRequest) {
  try {
    const tenant = await getActiveTenantContext();
    if (!tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const role = String(tenant.session?.role || "").toUpperCase();
    if (!["SUPER_ADMIN", "MANAGING_DIRECTOR", "HR_MANAGER"].includes(role)) {
      return NextResponse.json(
        { success: false, error: "Only HR Manager, Managing Director, or Super Admin can import historical records." },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const importType = String(formData.get("importType") || "attendance").toLowerCase();
    const mode = String(formData.get("mode") || "preview").toLowerCase();

    if (!file) {
      return NextResponse.json({ success: false, error: "Please upload an .xlsx, .xls, or .csv file." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return NextResponse.json({ success: false, error: "Workbook has no sheets." }, { status: 400 });
    }
    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" }) as Record<string, any>[];

    const personnel = await prisma.employeeOrLabour.findMany({
      where: { companyId: tenant.companyId },
      select: {
        id: true,
        employeeCode: true,
        name: true,
        category: true,
        companyUnit: true,
        designation: true,
        role: true,
        dailyWage: true,
        monthlySalary: true,
      },
    });
    const byCode = new Map(personnel.map((p) => [p.employeeCode.trim().toUpperCase(), p]));

    const matched: any[] = [];
    const unmatched: Array<{ rowNumber: number; employeeCode: string; reason: string }> = [];

    if (importType === "attendance") {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const code = normalizeCode(getField(row, ["employeeCode", "empCode", "code", "id"]));
        const emp = byCode.get(code);
        if (!emp) {
          unmatched.push({ rowNumber: i + 2, employeeCode: code || "—", reason: "Employee/Labour code not found in active company" });
          continue;
        }
        const dateStr = normalizeDate(getField(row, ["date", "attendanceDate"]));
        if (!dateStr) {
          unmatched.push({ rowNumber: i + 2, employeeCode: code, reason: "Invalid or missing date (use YYYY-MM-DD)" });
          continue;
        }
        const rawStatus = String(getField(row, ["status", "attendanceStatus"]) || "P").trim().toUpperCase();
        const status = ["P", "H", "1H", "A", "L", "PL", "UP"].includes(rawStatus) ? rawStatus : "P";
        const morningSite = String(getField(row, ["morningSite", "site", "siteName", "amSite"]) || "").trim() || null;
        const eveningSite = String(getField(row, ["eveningSite", "pmSite"]) || "").trim() || morningSite;
        const dailyAdvance = Number(getField(row, ["dailyAdvance", "advance"]) || 0) || 0;
        const otHours = Number(getField(row, ["otHours", "ot"]) || 0) || 0;
        const remarks = String(getField(row, ["remarks", "notes", "workNotes"]) || "").trim() || null;

        matched.push({
          employeeId: emp.id,
          employeeCode: emp.employeeCode,
          employeeName: emp.name,
          category: emp.category,
          companyUnit: emp.companyUnit,
          date: dateStr,
          status,
          morningSite,
          eveningSite,
          dailyAdvance,
          otHours,
          remarks,
        });
      }

      if (mode === "commit") {
        let upserted = 0;
        for (const m of matched) {
          const targetDate = new Date(`${m.date}T00:00:00.000Z`);
          await prisma.attendanceRecord.upsert({
            where: { employeeId_date: { employeeId: m.employeeId, date: targetDate } },
            update: {
              status: m.status,
              siteName: m.morningSite,
              morningSite: m.morningSite,
              eveningSite: m.eveningSite,
              dailyAdvance: m.dailyAdvance,
              otHours: m.otHours,
              workNotes: m.remarks,
              category: m.category,
              companyUnit: m.companyUnit,
              companyId: tenant.companyId,
            },
            create: {
              employeeId: m.employeeId,
              date: targetDate,
              status: m.status,
              siteName: m.morningSite,
              morningSite: m.morningSite,
              eveningSite: m.eveningSite,
              dailyAdvance: m.dailyAdvance,
              otHours: m.otHours,
              workNotes: m.remarks,
              category: m.category,
              companyUnit: m.companyUnit,
              companyId: tenant.companyId,
            },
          });
          upserted++;
        }
        const latestDate = matched.map((m) => m.date).sort().pop() || getTodayISTDateString();
        await notifyManagersOfHrAttendanceUpdate({
          companyId: tenant.companyId,
          dateStr: latestDate,
          actorName: tenant.session?.name || "HR Manager",
          detail: `Excel import (${upserted} rows)`,
        });
        if (tenant.userId) {
          await recordAttendanceAuditAndNotify({
            companyId: tenant.companyId,
            date: latestDate,
            actorId: tenant.userId,
            actorName: tenant.session?.name || "HR Manager",
            actorEmail: tenant.session?.email || "",
            actorRole: tenant.role,
            actionType: "EXCEL_IMPORT",
            summary: `Imported ${upserted} attendance rows via Excel — awaiting Manager & Senior Manager approval`,
            notifyTitle: "HR updated attendance — Action Required: Manager & Senior Manager Approval",
            notifyType: "APPROVAL",
          }).catch(() => {});
        }
        return NextResponse.json({
          success: true,
          mode: "commit",
          importType,
          importedCount: upserted,
          unmatchedCount: unmatched.length,
        });
      }

      return NextResponse.json({
        success: true,
        mode: "preview",
        importType,
        totalRows: rows.length,
        matchedCount: matched.length,
        unmatchedCount: unmatched.length,
        unmatchedRows: unmatched.slice(0, 50),
        previewRows: matched.slice(0, 50),
      });
    }

    // importType === "salary"
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const code = normalizeCode(getField(row, ["employeeCode", "empCode", "code", "id"]));
      const emp = byCode.get(code);
      if (!emp) {
        unmatched.push({ rowNumber: i + 2, employeeCode: code || "—", reason: "Employee/Labour code not found in active company" });
        continue;
      }
      const month = normalizeMonth(getField(row, ["month", "payrollMonth", "period"]));
      if (!month) {
        unmatched.push({ rowNumber: i + 2, employeeCode: code, reason: "Invalid or missing month (use YYYY-MM)" });
        continue;
      }
      const rawHalf = String(getField(row, ["halfPeriod", "cycle", "half"]) || "FULL").trim().toUpperCase();
      const halfPeriod = ["FULL", "FIRST_HALF", "SECOND_HALF"].includes(rawHalf) ? rawHalf : "FULL";
      const totalWorkingDays = Number(getField(row, ["totalWorkingDays", "workingDays"]) || 26) || 26;
      const daysPresent = Number(getField(row, ["daysPresent", "presentDays", "present"]) || 0) || 0;
      const leaveDays = Number(getField(row, ["leaveDays", "absentDays", "leaves"]) || 0) || 0;
      const grossSalary = Number(getField(row, ["grossSalary", "gross"]) || 0) || 0;
      const otAndIncentive = Number(getField(row, ["otAndIncentive", "ot", "incentive"]) || 0) || 0;
      const advanceDeduction = Number(getField(row, ["advanceDeduction", "advancesDeducted", "advance"]) || 0) || 0;
      const netSalary = Number(getField(row, ["netSalary", "netPayable", "netPaid", "net"]) || Math.max(0, grossSalary + otAndIncentive - advanceDeduction)) || 0;
      const paymentStatus = String(getField(row, ["paymentStatus", "status"]) || "PAID").trim().toUpperCase();
      const notes = String(getField(row, ["notes", "remarks"]) || "Imported Historical Archive").trim();

      matched.push({
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        employeeName: emp.name,
        category: emp.category,
        companyUnit: emp.companyUnit,
        designation: emp.designation || emp.role || null,
        month,
        halfPeriod,
        totalWorkingDays,
        daysPresent,
        leaveDays,
        grossSalary,
        otAndIncentive,
        advanceDeduction,
        netSalary,
        paymentStatus,
        notes,
      });
    }

    if (mode === "commit") {
      let upserted = 0;
      for (const m of matched) {
        const cycleType =
          m.category === "TAMIL_LABOUR"
            ? "BI_MONTHLY_TAMIL"
            : m.category === "HINDI_LABOUR"
            ? "BI_MONTHLY_HINDI"
            : "MONTHLY_OFFICE";
        const itemCategory =
          m.category === "TAMIL_LABOUR"
            ? "TAMIL_LABOUR"
            : m.category === "HINDI_LABOUR"
            ? "HINDI_CREW"
            : "OFFICE";

        const run = await prisma.payrollRun.upsert({
          where: {
            cycleType_month_halfPeriod_companyFilter_companyId: {
              cycleType,
              month: m.month,
              halfPeriod: m.halfPeriod,
              companyFilter: "ALL",
              companyId: tenant.companyId,
            },
          },
          update: {},
          create: {
            cycleType,
            month: m.month,
            halfPeriod: m.halfPeriod,
            companyFilter: "ALL",
            companyId: tenant.companyId,
            status: "PAID",
          },
        });

        const existingItem = await prisma.payrollItem.findFirst({
          where: { payrollRunId: run.id, employeeId: m.employeeId },
        });

        if (existingItem) {
          await prisma.payrollItem.update({
            where: { id: existingItem.id },
            data: {
              employeeName: m.employeeName,
              employeeCode: m.employeeCode,
              category: itemCategory,
              company: m.companyUnit,
              totalWorkingDays: m.totalWorkingDays,
              daysPresent: m.daysPresent,
              leaveDays: m.leaveDays,
              grossSalary: m.grossSalary,
              otAndIncentive: m.otAndIncentive,
              advanceDeduction: m.advanceDeduction,
              netSalary: m.netSalary,
              paymentStatus: m.paymentStatus,
              notes: m.notes,
              designation: m.designation,
            },
          });
        } else {
          await prisma.payrollItem.create({
            data: {
              payrollRunId: run.id,
              employeeId: m.employeeId,
              employeeName: m.employeeName,
              employeeCode: m.employeeCode,
              category: itemCategory,
              company: m.companyUnit,
              totalWorkingDays: m.totalWorkingDays,
              daysPresent: m.daysPresent,
              leaveDays: m.leaveDays,
              grossSalary: m.grossSalary,
              otAndIncentive: m.otAndIncentive,
              advanceDeduction: m.advanceDeduction,
              netSalary: m.netSalary,
              paymentStatus: m.paymentStatus,
              notes: m.notes,
              designation: m.designation,
            },
          });
        }
        upserted++;
      }

      return NextResponse.json({
        success: true,
        mode: "commit",
        importType,
        importedCount: upserted,
        unmatchedCount: unmatched.length,
      });
    }

    return NextResponse.json({
      success: true,
      mode: "preview",
      importType,
      totalRows: rows.length,
      matchedCount: matched.length,
      unmatchedCount: unmatched.length,
      unmatchedRows: unmatched.slice(0, 50),
      previewRows: matched.slice(0, 50),
    });
  } catch (err: any) {
    console.error("Historical Import Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to process Excel import" },
      { status: 500 }
    );
  }
}
