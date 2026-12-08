import { SEVERE_WEATHER } from "@/search-pages/pages";
import {
  SearchPageView,
  searchMetadata,
} from "@/search-pages/search-page-view";

export const dynamic = "force-dynamic";

export const metadata = searchMetadata(SEVERE_WEATHER);

export default function SevereWeather() {
  return SearchPageView({ page: SEVERE_WEATHER });
}
