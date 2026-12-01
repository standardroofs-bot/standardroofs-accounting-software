import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export interface GlobalSearchItem {
  id: string;
  type: "Account" | "People" | "Customer" | "Vendor" | "Invoice" | "Project" | "Material";
  title: string;
  subtitle: string;
  href: string;
}

export async function GET(request: Request) {
  const tenant = await getActiveTenantContext();
  if (!tenant) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  if (!q) {
    return NextResponse.json({ success: true, results: [] });
  }

  const [people, accounts, customers, suppliers, invoices, projects, materials] =
    await Promise.all([
      prisma.employeeOrLabour.findMany({
        where: {
          companyId: tenant.companyId,
          status: "ACTIVE",
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { employeeCode: { contains: q, mode: "insensitive" } },
            { empCode: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
            { designation: { contains: q, mode: "insensitive" } },
            { role: { contains: q, mode: "insensitive" } },
          ],
        },
        select: { id: true, name: true, employeeCode: true, empCode: true, designation: true, role: true },
        take: 5,
      }),
      prisma.account.findMany({
        where: {
          active: true,
          OR: [
            { code: { contains: q, mode: "insensitive" } },
            { name: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } },
          ],
        },
        select: { id: true, code: true, name: true, type: true },
        take: 5,
      }),
      prisma.customer.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { companyName: { contains: q, mode: "insensitive" } },
            { gstNumber: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
          ],
        },
        select: { id: true, name: true, companyName: true, gstNumber: true },
        take: 5,
      }),
      prisma.supplier.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { companyName: { contains: q, mode: "insensitive" } },
            { gstNumber: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
          ],
        },
        select: { id: true, name: true, companyName: true, gstNumber: true },
        take: 5,
      }),
      prisma.invoice.findMany({
        where: {
          OR: [
            { invoiceNumber: { contains: q, mode: "insensitive" } },
            { customer: { name: { contains: q, mode: "insensitive" } } },
          ],
        },
        select: {
          id: true,
          invoiceNumber: true,
          invoiceType: true,
          customer: { select: { name: true } },
        },
        orderBy: { date: "desc" },
        take: 5,
      }),
      prisma.project.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { code: { contains: q, mode: "insensitive" } },
            { siteLocation: { contains: q, mode: "insensitive" } },
          ],
        },
        select: { id: true, code: true, name: true, siteLocation: true },
        take: 5,
      }),
      prisma.materialItem.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { itemCode: { contains: q, mode: "insensitive" } },
            { category: { contains: q, mode: "insensitive" } },
            { hsnSacCode: { contains: q, mode: "insensitive" } },
          ],
        },
        select: { id: true, itemCode: true, name: true, category: true },
        take: 5,
      }),
    ]);

  const results: GlobalSearchItem[] = [
    ...people.map((p) => ({
      id: `ppl-${p.id}`,
      type: "People" as const,
      title: p.name,
      subtitle: `${p.employeeCode || p.empCode || ""} · ${p.designation || p.role || "Staff"}`.replace(/^ · /, ""),
      href: `/people?search=${encodeURIComponent(p.name)}`,
    })),
    ...accounts.map((a) => ({
      id: `acc-${a.id}`,
      type: "Account" as const,
      title: `${a.code} — ${a.name}`,
      subtitle: `${a.type} Ledger`,
      href: "/accounts",
    })),
    ...invoices.map((inv) => ({
      id: `inv-${inv.id}`,
      type: "Invoice" as const,
      title: inv.invoiceNumber,
      subtitle: `${inv.customer?.name || "Customer"} · ${inv.invoiceType}`,
      href: `/invoices/${inv.id}`,
    })),
    ...customers.map((c) => ({
      id: `cus-${c.id}`,
      type: "Customer" as const,
      title: c.name,
      subtitle: c.gstNumber ? `GSTIN: ${c.gstNumber}` : c.companyName || "Customer",
      href: "/customers",
    })),
    ...suppliers.map((s) => ({
      id: `sup-${s.id}`,
      type: "Vendor" as const,
      title: s.name,
      subtitle: s.gstNumber ? `GSTIN: ${s.gstNumber}` : s.companyName || "Vendor",
      href: "/vendors",
    })),
    ...projects.map((pr) => ({
      id: `prj-${pr.id}`,
      type: "Project" as const,
      title: `${pr.code} — ${pr.name}`,
      subtitle: pr.siteLocation,
      href: `/projects/${pr.id}`,
    })),
    ...materials.map((m) => ({
      id: `mat-${m.id}`,
      type: "Material" as const,
      title: `${m.itemCode} — ${m.name}`,
      subtitle: m.category,
      href: "/inventory",
    })),
  ];

  return NextResponse.json({ success: true, results });
}
