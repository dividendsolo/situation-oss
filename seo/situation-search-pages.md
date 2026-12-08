# Search pages: the demand, and what shipped (2026-11-25)

Card: situation#1220. Every number below was read on 2026-11-25 from a live
source, named with it.

## Search Console, the site's own demand

Property `situation.dividendsolo.com`, window 2026-10-27 to 2026-11-23,
pulled from the analytics service's `gsc_rows` table (its own daily Search
Console pull, with a service account of its own).

Queries with the most impressions:

| query | impressions | clicks | average position |
|---|---|---|---|
| (queries Google would not name) | 56 | 1 | 7.9 |
| iran live map | 29 | 0 | 61.1 |
| iran war map | 15 | 1 | 73.4 |
| livemap iran | 6 | 0 | 48.8 |
| live map war | 5 | 0 | 71.4 |
| drone strike map | 4 | 0 | 26.5 |
| live map iran | 3 | 0 | 41.0 |
| ukraine war livemap | 3 | 0 | 75.5 |
| frontverlauf ukraine live map | 2 | 0 | 61.5 |
| queens library hack | 1 | 0 | 5.0 |
| queens library hacked | 1 | 0 | 6.0 |
| queens public library ransomware | 1 | 0 | 9.0 |

Pages with impressions: `/iran-war-map` 70 (2 clicks, position 62.8),
`/ukraine-war-map` 46 (position 65.3), the share pages `/s/<id>` 26 rows
(positions 2 to 22), `/privacy` 4, `/` 4, `/desk` 4 (1 click), `/changelog` 3,
`/data` 3, `/terms` 2, `/map` 1, `/vs/godsview-ai` 1.

Three things decide the pages in this card:

- The two war pages carry every impression the site has; a page that names its
  situation's query is the one that gets crawled and shown. `/strait-of-hormuz-map`
  and `/clock` have none, and nothing but the desk links either.
- The cyber lines already reach searches that name them: "queens library hack",
  "queens library hacked" and "queens public library ransomware" all rank on
  page one (positions 5, 6 and 9), through share pages, with the AI and hacking
  wire as their only content.
- Half the site's impressions come from queries in other languages and other
  spellings ("livemap iran", "frontverlauf ukraine live map", "ukraine karte
  live", "ουκρανια χαρτησ πολεμου live"): the page's title and H1 must carry the
  words a person types, not only the desk's own names for the situation.

## The wire's own lines

`headlines` in the production database, the 30 days to 2026-11-25 (19,836
lines in all), counted by each situation's own keywords:

| situation | lines, last 30 days | last 7 days | live surface |
|---|---|---|---|
| AI / Hacking (breach, ransomware, hack, cyber, malware, exploit, vulnerability) | 727 | not counted | `/map/ai_hacking/embed` |
| Weather (its own six keywords: tornado, hurricane, tropical storm, severe weather, flash flood, derecho) | 55 | 12 | the wire alone: `config/situations.yml` gives it no map |
| US Debt & Currency (debt, deficit, treasury, auction, yield) | 121 | not counted | `/clock/embed` |
| Plague Tracker (its own keywords) | 1 | 0 | `/map/plague/embed`, with no place to draw |

## Monthly search volume

Read on 2026-11-26 (UTC) from the analytics service's MCP tool
`keyword_volume` (analytics#7; Google Keyword Planner and Bing Webmaster
Tools, market `us`, cached 30 days in `keyword_volumes`). The tool returned
no error for either source. Google is Keyword Planner's 12-month average in
its own buckets; Bing is exact match and broad match, a month's average over
the six months it keeps. A dash is a keyword Google has no number for.

| situation | search | Google | Bing exact | Bing broad |
|---|---|---|---|---|
| US Debt & Currency | us debt clock | 110,000 | 7,324 | 8,152 |
| US Debt & Currency | debt clock | 40,500 | 3,295 | 16,798 |
| US Debt & Currency | national debt clock | 33,100 | 3,211 | 4,046 |
| US Debt & Currency | national debt clock live | 5,400 | 3 | 89 |
| Plague Tracker | bubonic plague map | 480 | 0 | 0 |
| Plague Tracker | plague map | 170 | 2 | 4 |
| Plague Tracker | plague tracker | 70 | 7 | 11 |
| Plague Tracker | bubonic plague cases map | - | 0 | 0 |
| AI / Hacking | cyber attack map | 880 | 132 | 249 |
| AI / Hacking | cyber attack map live | 880 | 15 | 15 |
| AI / Hacking | live cyber attack map | 880 | 85 | 85 |
| AI / Hacking | ransomware attack map | 10 | 0 | 0 |
| Weather | hurricane tracker | 450,000 | 84,616 | 99,738 |
| Weather | severe weather | 90,500 | 739 | 13,514 |
| Weather | severe weather map | 3,600 | 45 | 418 |
| Weather | tornado map live | 2,900 | 31 | 67 |
| Weather | tornado warning map | 2,900 | 95 | 116 |
| Weather | flood map live | 210 | 0 | 79 |
| Weather | severe weather live | 170 | 0 | 0 |

Every situation the map tracks has a search over 100 a month, so by the
card's rule each one gets a page.

## What shipped, and what did not

Shipped:

- `/cyber-attack-map` (situation `ai_hacking`, "cyber attack map", 880 a
  month on Google): the query in the title, the H1 and the first sentence;
  the situation's live map as the embed; the dated line of how many lines the
  wire carried in the last 24 hours; the newest ten lines, each with its
  source; the other live pages; the questions. It draws no list of places
  (`places: false`): the map puts this wire on countries, not on places a line
  can hit. Searches for the named incidents already reach the site.
- `/severe-weather` (situation `weather`, "severe weather", 90,500 a month):
  the same page without an embed, because `config/situations.yml` gives the
  weather situation no map and there is no other live surface for it. Its
  dated line counts the wire's own lines, and the wire carries 12 tornado and
  hurricane lines a week.
- `/plague-map` (situation `plague`, "bubonic plague map", 480 a month, and
  "plague map", 170): the query in the title, the H1 and the first sentence;
  the plague situation's live map as the embed; the places the wire reported
  a case, a death or a quarantine in the last 7 days; the newest lines. The
  plague wire carried 1 line in the 30 days to 2026-11-25, so on most days the
  page says that no place was reported in the last 7 days.
- The debt clock linked: `/clock` is the debt situation's page for "us debt
  clock" (110,000 a month; title and H1 already carry the query, and it is in
  the sitemap). It had no impression in the window and no link outside the
  desk, so the home page and every search page now link it.

Not shipped:

- A second debt page. `/clock` owns "us debt clock", and two pages on one
  query is cannibalization, so the debt situation gets links, not a copy.
- A page for "hurricane tracker" (450,000 a month). The severe weather wire
  carries hurricane notices, but it draws no storm track, so it is not what
  that search asks for.

## What to read next

Search Console impressions and clicks for `/cyber-attack-map`,
`/severe-weather` and `/plague-map`, four weeks after the deploy, at the site
level and per page (the weekly digest's Tier A row is the same numbers). If
the pages get no impression at all, the next question is the embed and the
internal links, not more pages.
