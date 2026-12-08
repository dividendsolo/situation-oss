import { baseUrl } from "@/session/redirect";

export function GET(request: Request) {
  const { search } = new URL(request.url);
  return new Response(null, {
    status: 301,
    headers: { Location: new URL(`/${search}`, baseUrl(request)).toString() },
  });
}
