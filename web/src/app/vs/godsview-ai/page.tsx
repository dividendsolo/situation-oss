import { GODSVIEW_AI } from "@/vs/pages";
import { VsPageView, vsMetadata } from "@/vs/view";

export const dynamic = "force-dynamic";

export const metadata = vsMetadata(GODSVIEW_AI);

export default function GodsViewAi() {
  return VsPageView({ page: GODSVIEW_AI });
}
