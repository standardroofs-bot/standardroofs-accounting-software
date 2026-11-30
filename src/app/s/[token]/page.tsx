import { redirect } from "next/navigation";

export default async function ShortSignRedirectPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  redirect(`/sign/${token}`);
}
