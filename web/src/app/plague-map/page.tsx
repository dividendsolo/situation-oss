import { PLAGUE_MAP } from "@/search-pages/pages";
import {
  SearchPageView,
  searchMetadata,
} from "@/search-pages/search-page-view";

export const dynamic = "force-dynamic";

export const metadata = searchMetadata(PLAGUE_MAP);

export default function PlagueMap() {
  return SearchPageView({ page: PLAGUE_MAP });
}
