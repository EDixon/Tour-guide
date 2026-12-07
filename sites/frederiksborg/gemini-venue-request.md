# Request for Gemini: practical facts for Frederiksborg Castle, Hillerød (Denmark) (cafés and toilets)

Paste everything below the line into Gemini. Paste its answer back to Claude, who will merge it into the tour. Gemini has live access to Google Maps data, which Claude does not.

---

I am visiting Frederiksborg Castle, Hillerød (Denmark) with a toddler and a pushchair on Monday 7 December 2026. For each place below, find the facts and answer as ONE JSON array, nothing else. Use null where you cannot find a fact. Do not guess, and do not fill gaps with typical values. Use British English and no em dashes.

Places: the three places to eat and drink at the castle, and the public toilets

For each place return:
{
  "id": "<id given below>",
  "name": "<name>",
  "google_rating": <number or null>,
  "google_rating_count": <number or null>,
  "rating_date": "<today's date, YYYY-MM-DD>",
  "hours": {"mon": "HH:MM-HH:MM or closed", "tue": "...", "wed": "...", "thu": "...", "fri": "...", "sat": "...", "sun": "..."},
  "hours_source": "<where the hours came from: Google Maps, the operator's own website (give the URL), or both. If they disagree, say so>",
  "closed_dates": ["YYYY-MM-DD"],
  "pram": "yes | no | unknown",
  "pram_evidence": "<a short paraphrase of what reviews or the operator say about prams, steps, space between tables, a lift or ramp, with the source URL. null if nothing found>",
  "baby_friendly": "<high chairs, children's menu, baby changing, quiet corner: only what a source states, with the source URL. null if nothing found>",
  "step_free": "yes | no | unknown",
  "notes": "<anything else a parent would want to know in under 25 words, with the source>"
}

Rules: ratings and review counts must be what Google Maps shows today. Hours must be the winter hours for the date of my visit. Mark anything you inferred rather than read as null. Do not include any personal data.

Ids and places:
- pantry: The Pantry (Fadeburet), coffee counter at Frederiksborg Castle, Hillerød
- rabarber: Rabarbergaarden Slottet, museum restaurant, Frederiksborg Castle
- havehuset: Café Havehuset, Rendelæggerbakken 2, Hillerød
- toilets: the public toilets and baby-changing space by the castle inner courtyard (hours and baby-changing only)
