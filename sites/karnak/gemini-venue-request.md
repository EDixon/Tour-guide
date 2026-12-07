# Request for Gemini: practical facts for Karnak Temple, Luxor (Egypt) (cafés and toilets)

Paste everything below the line into Gemini. Paste its answer back to Claude, who will merge it into the tour. Gemini has live access to Google Maps data, which Claude does not.

---

I am visiting Karnak Temple, Luxor (Egypt) with a toddler and a pushchair on a day in March 2027 (give the usual opening hours, and say if Ramadan changes them; Ramadan 2027 is expected to end about 9 March 2027). For each place below, find the facts and answer as ONE JSON array, nothing else. Use null where you cannot find a fact. Do not guess, and do not fill gaps with typical values. Use British English and no em dashes.

Places: the café by the Sacred Lake and the toilets inside the temple complex and at the visitor centre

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
- cafe: the café by the Sacred Lake inside Karnak Temple (or the nearest named café or kiosk inside the site)
- vc: Karnak visitor centre (toilets, shop; fees)
- toilets-oam: toilets by the Open Air Museum, Karnak (fee, hours)
- toilets-lake: toilets east of the Sacred Lake, Karnak (fee, hours)
