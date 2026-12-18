import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal } from "@/lib/decimal";

// Basic in-memory rate limit: max 20 requests per minute per IP
const rateBucket = new Map<string, { count: number; resetAt: number }>();

const ALLOWED_ORIGINS = [
  "https://www.standardroofs.in",
  "https://standardroofs.in",
  "https://erp.standardroofs.in",
  "http://localhost:3000",
];

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.some((o) => origin.startsWith(o)) ? origin : "https://www.standardroofs.in";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-sr-webhook-key",
  };
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get("origin");
  return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const headers = corsHeaders(origin);

  try {
    // 1. Origin allowlist (if Origin header is present)
    if (origin && !ALLOWED_ORIGINS.some((o) => origin.startsWith(o))) {
      return NextResponse.json({ success: false, error: "Origin not allowed." }, { status: 403, headers });
    }

    // 2. Webhook API key check (read from env, never hardcoded)
    const configuredKey = process.env.WEBSITE_LEAD_WEBHOOK_KEY || process.env.SR_WEBHOOK_KEY;
    const providedKey = request.headers.get("x-sr-webhook-key");
    if (configuredKey && providedKey !== configuredKey) {
      return NextResponse.json({ success: false, error: "Invalid webhook key." }, { status: 401, headers });
    }

    // 3. Basic IP rate limiting
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const now = Date.now();
    const bucket = rateBucket.get(ip);
    if (bucket && bucket.resetAt > now) {
      if (bucket.count >= 20) {
        return NextResponse.json({ success: false, error: "Rate limit exceeded. Try again later." }, { status: 429, headers });
      }
      bucket.count += 1;
    } else {
      rateBucket.set(ip, { count: 1, resetAt: now + 60_000 });
    }

    const body = await request.json();
    const {
      name,
      phone,
      email,
      location,
      serviceNeeded,
      length,
      breadth,
      budget,
      projectDetails,
      source = "standardroofs.in/contact",
    } = body;

    if (!name?.trim() || !phone?.trim()) {
      return NextResponse.json(
        { success: false, error: "Name and Phone are required." },
        { status: 400, headers }
      );
    }

    const lead = await prisma.websiteLead.create({
      data: {
        companyId: "standard-roofs",
        source: String(source),
        name: String(name).trim(),
        phone: String(phone).trim(),
        email: email ? String(email).trim() : null,
        location: location ? String(location).trim() : null,
        serviceNeeded: serviceNeeded ? String(serviceNeeded).trim() : null,
        lengthFt: length !== undefined && length !== null && length !== "" ? toDecimal(length).toFixed(2) : null,
        breadthFt: breadth !== undefined && breadth !== null && breadth !== "" ? toDecimal(breadth).toFixed(2) : null,
        budget: budget ? String(budget).trim() : null,
        projectDetails: projectDetails ? String(projectDetails).trim() : null,
        status: "NEW",
      },
    });

    return NextResponse.json({ success: true, leadId: lead.id }, { status: 201, headers });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500, headers });
  }
}
