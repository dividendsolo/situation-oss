import { getAuth } from "@/auth/server";
import { crossSite, sameSite } from "@/session/guard";
import { resetPassword } from "@/session/passwords";
import { seeOther } from "@/session/redirect";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  if (!sameSite(request)) return crossSite(request);
  const { token } = await params;
  const form = await request.formData();
  const outcome = await resetPassword(
    getAuth(),
    token,
    String(form.get("password") ?? ""),
    String(form.get("password_confirmation") ?? ""),
    request.headers,
  );
  return seeOther(request, outcome);
}
