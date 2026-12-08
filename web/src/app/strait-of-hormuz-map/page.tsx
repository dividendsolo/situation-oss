import { HORMUZ_MAP } from "@/search-pages/pages";
import {
  SearchPageView,
  searchMetadata,
} from "@/search-pages/search-page-view";

export const dynamic = "force-dynamic";

export const metadata = searchMetadata(HORMUZ_MAP);

export default function HormuzMap() {
  return SearchPageView({ page: HORMUZ_MAP });
}
