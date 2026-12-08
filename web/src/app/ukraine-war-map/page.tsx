import { UKRAINE_WAR_MAP } from "@/search-pages/pages";
import {
  SearchPageView,
  searchMetadata,
} from "@/search-pages/search-page-view";

export const dynamic = "force-dynamic";

export const metadata = searchMetadata(UKRAINE_WAR_MAP);

export default function UkraineWarMap() {
  return SearchPageView({ page: UKRAINE_WAR_MAP });
}
