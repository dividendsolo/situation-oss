# SEO Roast Roadmap: situation.dividendsolo.com (2026-11-17)

Verdict: Google indexes every page you want ranked and ranks none of them above position 60, because the map pages read the same every day and link to each other only from the footer.

Source data: Search Console, 2026-10-18 to 2026-11-14 (28 days), and URL Inspection on 2026-11-17 for every page with an impression in that window plus the money pages. Money pages: `/iran-war-map`, `/ukraine-war-map`, `/strait-of-hormuz-map`, then `/desk` (the conversion is the free week on the desk).

| # | Tier | Issue | Revenue impact | Fix | Owner | Status |
|---|---|---|---|---|---|---|
| 1 | REVENUE | The map pages carried no dated line of what changed, so each crawl saw the same lead and lists in a new order | Google has no fresh, quotable sentence on the pages it crawls most | A dated "Updated <day>, <time> UTC" line with the places reported hit in the last 24 hours, read from the same data as the list; `dateModified` was already in the JSON-LD | agent | shipped in #1054 |
| 2 | REVENUE | The Iran page's top query is "iran live map" (5 impressions, position 73, plus "live map iran" 2 at 61 and "livemap iran" 1 at 44); the title, H1 and lead said "Iran war map" and "Iran strike map" only | The page ranks for the query it does not name | Title "Iran live map: the Iran war map of strikes today", H1 and first sentence name both | agent | shipped in #1054 |
| 3 | REVENUE | The three map pages linked each other only from the footer (0 body links, nav and footer excluded); the home page links them only from its footer | Internal links pass no contextual weight to the money pages | Body section "The other live maps" on each map page, linking the other two by name; the home page body link is #1069 | agent | map pages shipped in #1054; home page #1069 |
| 4 | REVENUE | The map pages take 1.5 s to 3.0 s to the first byte on a cold guest cache (0.25 s to 0.5 s warm) | A slow first byte on the pages Googlebot hits about 3,000 times a week lowers crawl rate and page experience | #1070 | agent | card |
| 5 | REVENUE | `/map/ai_hacking/embed` and `/session/new` are indexed, with no robots meta | Thin pages in the index drag the template's quality and compete with `/map` | `noindex, follow` on the embeds and the sign-in form, #1071 | agent | card |
| 6 | REVENUE | `/s/<id>` share pages: of 29 inspected, 23 are still indexed (last crawled on or before 2026-11-12) and 6 recrawled since are "Excluded by 'noindex' tag". The cause is #960's `noindex, follow`, as designed; Google drops the rest as it recrawls them. These pages held the best positions in the window (2 to 10) | Keeping them out removes the site's only page-one results; letting them in needs readable slugs | A decision for James, #1072 | James | card |
| 7 | REVENUE | The share links on the map pages redirect | Each map page sends crawl budget into redirects | #1038 | agent | card |
| 8 | COMPOUNDING | The map embed links back only with "OPEN THE MAP" to a relative `/map`; no brand anchor | Sites that embed the map pass no link to the brand | A "Situation" attribution linking to the home page, #1073 | agent | card |
| 9 | COMPOUNDING | `/mcp-server` is in the sitemap and no page links to it | An orphan page Google is told about and cannot reach | #1039 | agent | card |

Passed: robots.txt is default-allow and blocks only five AI training crawlers; `sitemap.xml` is XML and lists every public page; an unknown path returns 404 (`/no-such-page-xyz`, `/s/abc`); one locale; the prices ($5, $50, $99) are in the raw HTML for GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot and Bingbot; every money page is indexed with its own canonical.

Not run: point 4, unavailable, no Ahrefs (no DR or referring-domain number here). Point 3, not run: the money page is the 3D map and this host does not open it; a person can check whether the map takes half the viewport with no result card or hub link over it, whether the first viewport says what the product is, and whether anything usable appears without a login.

## Fluff (ignore until rows above ship)

- Four meta descriptions run over 160 characters (#1040); the map pages have no `lastmod` in the sitemap; two German queries ("ukraine karte live") reach the English Ukraine page at position 81 and 97.
