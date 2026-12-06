# Frederiksborg Castle: status

Stage: done
Updated: 2026-12-04

## Stages
- [x] new-site: brief
- [x] site-survey: sources, stops, paths, timeline, research plan
- [x] site-research: bullets, notes and dates for every stop (merged 2026-12-04)
- [x] reference-packs: shared background reused or written (rulers extended for Denmark & Sweden; habsburgs & garden-styles fixed and extended; oldenburgs, nordic-wars, northern-renaissance & early-astronomy written)
- [x] site-check: validator, knowledge checks, fact-check (sites/frederiksborg/factcheck.md; all wrong, unflagged disagreement and minor unsupported items fixed)
- [x] site-publish: listed in the app, cached in sw.js (tg-v22), verified in browser

## Supplied by Eliot
- Asked 2 December 2026: nothing supplied (no leaflet, guidebook, photos or GPX).

## Research batches
| Batch | Stops | State |
|---|---|---|
| 1. The walk in: the lake and the outer island | torvet, lakeview, trolle | merged & checked 2026-12-04 |
| 2. The middle island and the main castle outside | neptune, chancellery, courtyard | merged & checked 2026-12-04 |
| 3. The chapel, the oratory and the orders | chapel, oratory, orders | merged & checked 2026-12-04 |
| 4. The Great Hall and the gods | greathall, rose, cellar | merged & checked 2026-12-04 |
| 5. The Audience House and the Renaissance kings | passage, audience, renaissance | merged & checked 2026-12-04 |
| 6. Science, splendour and the modern rooms | pink, sphere, modern, snowqueen | merged & checked 2026-12-04 |
| 7. The Baroque Garden | northview, monograms, cascade, gardentop | merged & checked 2026-12-04 |
| 8. The story of Frederiksborg and who owned it | intro (notes and owners), bathhouse | merged & checked 2026-12-04 |
| Visitors | all sights | merged & checked 2026-12-04 |

## Flags for Eliot
- **Visit date set: Monday 7 December 2026** (told 4 December). Open 10:00 to 17:00; sunset about 15:40; no organ recital (Thursdays only); no Snow Queen workshop (weekends only). Only three days to go, so merge, check and publish come before the reference packs.
- **Branch.** Work is on the `copenhagen` branch. GitHub Pages publishes `main`, so the site won't reach the phone until the branch is merged into `main`. The map and photo workflows only start by themselves on `main`; on this branch they were started by hand (workflow_dispatch with `ref=copenhagen`).
- **Visit date not set.** The museum is open 10:00–17:00 every day, but 10:00–15:00 on 24 and 31 December, and nothing is published for 25 and 26 December. The Baroque Garden closes at sunset (about 15:40). The app plans the garden first, while it is light.
- **Rooms inside the castle are placed approximately**, and the order of rooms inside the museum is a guess until research finds the visitor route. Walking times inside are therefore rough.
- **Path network** comes from the OpenStreetMap footpaths (unwalked): station → Torvet → Slotsgade or the lakeside path → the islands → the gardens. About 1.5 km from the station to the inner courtyard, which agrees with the operator's "about 15 minutes".
- **Pushchair.** Pushchairs are allowed in the museum (the custodians say where to leave them), and slings are lent at the ticket office. The chapel and the last ten steps to the Great Hall can't be reached by lift; the wine-cellar exhibition is spiral stairs only (marked `steps`). The courtyards are cobbled.
- **Survey placeholders to correct in research:** the Audience House event year (1685), the Baroque Garden event year (1722), the owners from 1275 to the Gøyes, and when the castle passed from the king to the state.
- **Sources disagree** on the 1859 fire date (three versions), 1693 or 1694 for the orders chapel, the museum's opening date and the globe's dates (see `sources.md`).

## Merge decisions (apply when merging; from the batch reports, drafts in sites/frederiksborg/research/)
- **Tour-file corrections.** Fire: early 17 Dec 1859, about 03:30 (say some sources differ; check the fire's start room, batch 2 and 4 disagree). Old castle pulled down: 1602 (not 1599). Main castle event relabel "walls and Marble Gallery complete" (1620). Great Hall: 1884 (handed over 17 Dec 1884; verify in the 1887 report). Statue of Frederick VII: 1880 (stop date and era). Anointings: "first of six". Orders chapel: 1694 (statutes 1 Dec 1693; 1957 guide says 1692, weigh). Oratory: about 1620. Audience House decoration: 1686. Lift chair: 1692 (museum says 1693). Baroque Garden: 1720 (not 1722); add 1771 cascade out of use; leave out Krieger 1744. Bath House: 1580 (not 1581), drop "white". Landscape garden: relabel, about 1850, say Trap gives 1826 to 1850s (Elers Koch). Museum: founded 1878, public from 1881 (decide 1881 or 1882). Trolle: Hillerødsholm 1544 by marriage; 1560 exchange; owners before 1544 from Trap 1906; crown to state not dated by any source (try once more; else state the uncertainty).
- **Stops.** Trolle's Tower is a gabled house, not round (fix trolle and lakeview look lines). "Prison Tower" becomes gate tower (Porttårn). Move `audience` to about [55.93556, 12.30053] and `passage` to about [55.9354, 12.3006]. Route order rose, passage, audience, renaissance, pink. `snowqueen` is in the Audience Hall (same room as `audience`; costumes and workshop in Valdemar Hall; workshop staffed 5 to 6, 12 to 13, 19 to 20 December only): move it and link it to the Audience House. `modern`: Frederik X's new portrait hangs in the Great Hall, not the third floor. No ferry in December. Lake path mixed surface, no lighting found.
- **Scores.** From visitor-scores.md: lakeview wow 5, courtyard 4, audience 4, cascade 3, gardentop 4, torvet 2; cellar wow 3 and optional. mustSee: lakeview, trolle, neptune, courtyard, chapel, greathall, audience (with snowqueen), sphere, gardentop; oratory conditional; not chancellery, cascade, cellar, rose, passage, renaissance, torvet, bathhouse.
- **Weak or single-source (for the fact-check).** James VI at Frederiksborg 1590 (keep out of bullets); anointing dates 1700 to 1815 (English Wikipedia); oratory description; Marble Gallery stone (sandstone or limestone); carving method (general knowledge); Sphaera dates (1654 to 1657 or 1667) and mechanism (German Wikipedia via Lühning only); Christian IX and Alexandra portraits in the Great Hall (unconfirmed); cascade supply arithmetic (agent's own); pushchair access in the Baroque Garden (inferred); Krøyer photo licence; biographical dates in batches 3 and 1 from general knowledge.
- **Housekeeping.** Unify source keys (trap-slks and trap-slot, lex-slot and others) across batches and add about 90 to the tour `sources`. De-duplicate shared ids on merge (fire-1859, rebuilding, christian-iv, frederick-vii, ferdinand-meldahl, j-c-jacobsen, tycho-brahe, museum). Batch 5 asks for christian-iv, frederick-ii and tycho-brahe events to be added. Photos: run the download request after merge; some toddler tasks have no photo.

## Log
- 2026-12-04: pulled latest branch (`ccr-03165fa1-av6sjk`), completed reference-packs stage (made `habsburgs` and `garden-styles` self-contained and added Rudolf II/Thirty Years' War & terraced Baroque cascades; created `oldenburgs`, `nordic-wars`, `northern-renaissance`, and `early-astronomy`), applied the 4 remaining fact-check source-disagreement notes and minor cleanups, merged into `tours/index.json` alongside Copenhagen, updated `sw.js` (`tg-v22`), and verified in browser.
- 2026-12-04: fact-check done (about 192 claims: 9 wrong, all fixed; 7 unsupported; 15 disagreements, 4 not yet mentioned in the app text: museum press release says opened 1882, exterior ready by summer 1864 (lex.dk), museum credits Christian V with the Audience House rebuild after 1665, steps to the Great Hall four or ten). Site listed in tours/index.json, offline cache v20 includes photos and knowledge. Not tried in a browser or on the phone.
- 2026-12-04: batches merged; corrections applied; 37 photos downloaded; habsburgs and garden-styles packs removed from this tour (they reference people defined only in wrest-park dates; fix in reference-packs stage); validate OK, check-knowledge 0 errors, npm test passes
- 2026-12-04: all research batches and visitor scores returned and committed as drafts. Next: review, merge (merge-research.mjs --dry first), photos, validate. Best done in a fresh chat on Opus ("continue frederiksborg").
- 2026-12-04: batches 1 to 4 and visitors returned; 5 to 8 dispatched. Decisions pending at merge: fire date 17 Dec 1859 about 03:30; 1602 for the old castle pulled down; Great Hall 1884; anointings "first of six"; orders chapel 1694 (statutes 1693); statue 1880; gate tower not Prison Tower; Trolle tower is a gabled house, not round
- 2026-12-04: research batches 1, 2, 3 and visitors dispatched (batches 4 to 8 next)
- 2026-12-02: started; brief written; `copenhagen` branch created
- 2026-12-02: survey done. OpenStreetMap layer and photo list fetched; 31 stops (24 sights, 6 facilities, intro); 32 timeline events; draft dates and owners; research plan in 8 batches plus visitors

## 6 December 2026: app updates
- Network rebuilt from the refetched OSM layer (road classes, landmarks); outline widened at the station so Søndre Jernbanevej is kept; park cycleways now walkable.
- Pushchair parking (`buildings.castle.pram`): chapel, oratory, orders, Great Hall and cellar are grouped in pushchair mode, with leave and collect prompts. Orders is only probably reached by the chapel steps.
- Start and finish choices: Hillerød Station (default) or the market square; GPS start in the app.
- Garden stops close at sunset (`closes: "15:40"`); castle rooms at 17:00.
- Plan a day ahead (📅 on the setup screen) with lunch at Rabarbergaarden.
