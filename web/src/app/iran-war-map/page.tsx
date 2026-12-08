import { IRAN_WAR_MAP } from "@/search-pages/pages";
import {
  SearchPageView,
  searchMetadata,
} from "@/search-pages/search-page-view";

export const dynamic = "force-dynamic";

export const metadata = searchMetadata(IRAN_WAR_MAP);

export default function IranWarMap() {
  return SearchPageView({ page: IRAN_WAR_MAP });
}
