import { CYBER_ATTACK_MAP } from "@/search-pages/pages";
import {
  SearchPageView,
  searchMetadata,
} from "@/search-pages/search-page-view";

export const dynamic = "force-dynamic";

export const metadata = searchMetadata(CYBER_ATTACK_MAP);

export default function CyberAttackMap() {
  return SearchPageView({ page: CYBER_ATTACK_MAP });
}
