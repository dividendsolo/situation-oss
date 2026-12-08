import { CSP_NONCE_HEADER, nonceOf } from "@/http/csp";
import { errorResponse, isErrorStatus } from "@/http/error-document";

export const dynamic = "force-dynamic";

async function errorPage(
  request: Request,
  { params }: { params: Promise<{ status: string }> },
) {
  const { status } = await params;
  if (!isErrorStatus(status)) {
    return new Response("Not found", { status: 404 });
  }
  return errorResponse(status, nonceOf(request.headers.get(CSP_NONCE_HEADER)));
}

export const GET = errorPage;
export const POST = errorPage;
