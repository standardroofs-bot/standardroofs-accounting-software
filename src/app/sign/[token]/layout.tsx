import type { Metadata } from "next";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const hdrs = await headers();
  const proto = hdrs.get("x-forwarded-proto") || "https";
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host") || "localhost:3000";
  const origin = `${proto}://${host}`;
  const logoUrl = `${origin}/og-logo.png`;
  const pageUrl = `${origin}/sign/${token}`;

  let docTitle = "Electronic Signature Request";
  let signerName = "";
  try {
    const signer = await prisma.eSignSigner.findUnique({
      where: { token },
      select: {
        name: true,
        request: { select: { title: true } },
      },
    });
    if (signer?.request?.title) {
      docTitle = signer.request.title;
      signerName = signer.name || "";
    }
  } catch {
    // Fallback to generic metadata if DB lookup fails
  }

  const title = `${docTitle} — Standard Roofs e-Sign`;
  const description = signerName
    ? `Hello ${signerName}, please review and sign "${docTitle}" sent by Standard Roofs.`
    : `Review and sign "${docTitle}" securely via Standard Roofs e-Sign.`;

  return {
    metadataBase: new URL(origin),
    title,
    description,
    openGraph: {
      title,
      description,
      url: pageUrl,
      type: "website",
      siteName: "Standard Roofs",
      images: [
        {
          url: logoUrl,
          secureUrl: logoUrl,
          type: "image/png",
          width: 512,
          height: 512,
          alt: "Standard Roofs Logo",
        },
      ],
    },
    twitter: {
      card: "summary",
      title,
      description,
      images: [logoUrl],
    },
  };
}

export default function SignTokenLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
