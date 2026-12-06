# Copenhagen: public transport research (December 2026 day, two adults and a two-year-old in a pushchair)

Researched 6 December 2026. Public sources only. Nothing here is confidential or internal to Roboverse Reply; no personal data was used in any request.

Status labels:
- CONFIRMED-OFFICIAL: I opened an operator or authority page (m.dk, dinoffentligetransport.dk, visitcopenhagen.com) that says it.
- CONFIRMED-WIKI: I opened Wikipedia or its API; named as the source, not an operator.
- DERIVED: my arithmetic from confirmed figures; not published as such.
- UNCONFIRMED: inferred, or only seen in a search snippet.
- not found: could not find a figure.

Two rules for the planner:
1. The bus and harbour bus figures come from the DOT PDF timetables "valid from 13.12.2026" (new timetable starts Sunday 13 December 2026, so it applies on 20 to 31 December). The earlier PDFs (valid from 18 October 2026) were also read for the harbour bus and weekday and Saturday times are identical.
2. The m.dk line pages state frequency as bands, not timetables ("approximately every 3 minutes"). Use them as published.

## 1. Summary table of useful hops

| Hop | Mode and line | In-vehicle minutes | Headway as published | Status | Source |
|---|---|---|---|---|---|
| Nørreport to Kongens Nytorv | Metro M1 or M2 (shared track, 1 stop) | 2 | Rush hour (07 to 09 and 14 to 18) about every 2 min per line page; other day and evening and weekends about every 3 min | Time CONFIRMED-WIKI; headway CONFIRMED-OFFICIAL | A, B |
| Kongens Nytorv to Marmorkirken | Metro M3 or M4 (1 stop) | not published; about 1.5 average per stop (DERIVED) | M3 page: rush about 2 min, other day and weekends about 3 min. M4 page: same wording. Combined M3 plus M4 frequency on the shared section is not published | Headway CONFIRMED-OFFICIAL; time DERIVED | C, D, E |
| Marmorkirken to Østerport | Metro M3 or M4 (1 stop) | not published; about 1.5 (DERIVED) | as above | as above | C, D, E |
| Kongens Nytorv to Østerport | Metro M3 or M4 (2 stops) | not published; about 3 (DERIVED) | as above | DERIVED | C, D |
| Rådhuspladsen to Kongens Nytorv | Metro M3 or M4 (2 stops, via Gammel Strand) | not published; about 3 (DERIVED) | as above | DERIVED | C, D |
| Gammel Strand to Kongens Nytorv | Metro M3 or M4 (1 stop) | not published; about 1.5 (DERIVED) | as above | DERIVED | C, D |
| Christianshavn to Kongens Nytorv | Metro M1 or M2 (1 stop) | 1 | as M1/M2 above | Time CONFIRMED-WIKI (table gives Kongens Nytorv 2 and Christianshavn 3 minutes from Nørreport) | A, B |
| København H to Nørreport | Metro needs a change at Kongens Nytorv (M3/M4 then M1/M2). S-train is direct, two stops via Vesterport | metro: not published; S-train: not found | S-train core: about every 2 min (Wikipedia, not official) | UNCONFIRMED | F, G |
| Det Kongelige Bibliotek to Nyhavn | Harbour bus 992 (northbound, calls at Knippelsbro in between) | 11 (for example 10.45 to 10.56) | Weekdays about every 30 min 07.00 to about 18.00, then hourly at :30 to 21.30; Saturday every 45 min; Sundays and public holidays every 45 min (shown as pairs one minute apart, odd, see section 5) | CONFIRMED-OFFICIAL timetable; interpretation of the weekday box UNCONFIRMED | H, I |
| Nyhavn to Det Kongelige Bibliotek | Harbour bus 991 (southbound, via Knippelsbro) | 11 (for example 10.52 to 11.03) | same pattern | as above | J |
| Nyhavn to Operaen | Harbour bus 992 | 4 (10.56 to 11.00) | as above | as above | H |
| Hovedbanegården (Frihedsstøtten) to Sankt Annæ Plads, Skuespilhuset (by Nyhavn) | Bus 26 | 11 (for example 13.08 to 13.19) | Weekdays and Saturdays about every 15 min until about 20.00 then every 20 min; Sundays about every 20 min from 08.00 | CONFIRMED-OFFICIAL timetable | K |
| Østerport to Indiakaj and Langeliniekaj | Bus 27 | 2 to Indiakaj, 5 to Langeliniekaj (weekday only) | Weekdays every 20 min with extra trips at peaks; Saturdays and Sundays every 20 min | CONFIRMED-OFFICIAL | L |

No city bus was found that links Østerport or Kastellet directly to Marmorkirken, Amalienborg or Nyhavn (section 4). The metro (M3 or M4) is the only direct public transport link found for Østerport to Marmorkirken to Kongens Nytorv.

## 2. Metro: station order and which lines serve each station

### M3 Cityringen (17 stations, loop)
København H, Rådhuspladsen, Gammel Strand, Kongens Nytorv, Marmorkirken, Østerport, Trianglen, Poul Henningsens Plads, Vibenshus Runddel, Skjolds Plads, Nørrebro, Nørrebros Runddel, Nuuks Plads, Aksel Møllers Have, Frederiksberg, Frederiksberg Allé, Enghave Plads (then back to København H). CONFIRMED-WIKI (M3 article and station list). The m.dk M3 page confirms 17 stations and transfers at Frederiksberg and Kongens Nytorv but its map is an unordered string. Source: M, N, C.

### M4 (Orientkaj to København Syd)
M4 shares the M3 stations and track between København H and Østerport. Order: Orientkaj, Nordhavn, Østerport, Marmorkirken, Kongens Nytorv, Gammel Strand, Rådhuspladsen, København H, then Havneholmen, Enghave Brygge, Sluseholmen, Mozarts Plads, København Syd (direction reversed from the north end). CONFIRMED-OFFICIAL (m.dk M4 page: "the M4 shares stations and tracks with the M3 line"). Source: D. M4 example times from that page: København Syd to Rådhuspladsen 10 min; Mozarts Plads to Kongens Nytorv 11; Sluseholmen to Østerport 14; Enghave Brygge to København H 5.

### M1 and M2 through the centre
Order west to east: Vanløse, Flintholm, Lindevang, Fasanvej, Frederiksberg, Forum, Nørreport, Kongens Nytorv, Christianshavn, then M1 continues Islands Brygge, DR Byen, Sundby, Bella Center, Ørestad, Vestamager; M2 continues Amagerbro and on to Københavns Lufthavn. M1 and M2 share track from Vanløse to Christianshavn. CONFIRMED-WIKI (station table gives Nørreport 0, Kongens Nytorv 2, Christianshavn 3, Forum 2, Frederiksberg 3 minutes from Nørreport). The m.dk M1 page lists 15 stations but DR Byen appears last, which looks like a list error (not relied on). The m.dk map strings also show names I did not recognise (Solbjerg, Universitetet, Den Blå Planet); these do not affect the centre but I have not explained them. Source: A, O.

### Stations near each tour stop
| Station | Lines | Interchange | Nearest tour stops (straight line from tour file coordinates, DERIVED) |
|---|---|---|---|
| Rådhuspladsen | M3, M4 | none | City Hall Square 170 m; Vor Frue Kirke about 440 m |
| Gammel Strand | M3, M4 | none | Strøget 130 m; Christiansborg 260 m; Børsen 375 m; Black Diamond 520 m; Round Tower about 470 m |
| Kongens Nytorv | M1, M2, M3, M4 (the only station with all four) | all four lines | Kongens Nytorv 140 m; Nyhavn 270 m; Højbro Plads about 350 m |
| Marmorkirken | M3, M4 | none | Marmorkirken 70 m; Amalienborg 315 m; Nyhavn 585 m; Rosenborg about 710 m; Gefion about 710 m |
| Nørreport | M1, M2 | S-train, regional trains | Round Tower 335 m; Rosenborg 450 m; Vor Frue about 445 m |
| Østerport | M3, M4 | S-train, regional trains | Kastellet 440 m; Gefion about 690 m; Little Mermaid about 740 m |
| Christianshavn | M1, M2 | M1/M2 change | Radisson Blu Scandinavia 645 m; Langebro 790 m; Black Diamond 565 m |
| København H | M3, M4 | S-train, regional, intercity | Central Station; City Hall Square 440 m |

Lines served: m.dk station pages (CONFIRMED-OFFICIAL): Kongens Nytorv, Marmorkirken, Nørreport, Rådhuspladsen, Gammel Strand, Østerport, Christianshavn, København H. Source: P.

Note on the start hotel: the nearest metro station among those researched is Christianshavn at 645 m straight line (DERIVED from the tour file position and Wikipedia coordinates). I did not look for a nearer station.

### In-vehicle time and headway (as published)
- M1, M2, M3, M4 all publish the same bands (m.dk line pages, CONFIRMED-OFFICIAL): rush hour 07 to 09 and 14 to 18 "approximately every 2 minutes"; day, evening, off-peak and weekend "approximately every 3 minutes"; night after Friday and Saturday 01 to 07 "approximately every 8 minutes"; night after Sunday to Thursday 01 to 07 "approximately every 20 minutes". The line pages carry no weekday versus weekend split for daytime. Sources: B, C, D, E.
- Contradiction: Wikipedia's Copenhagen Metro article gave "3 minutes at peak, 4 to 5 otherwise" for M3 and different night figures. The operator pages above are the better source and are used here.
- Adjacent-station times between central stops are not published on the pages I could open. Published whole-line figures: M3 full circuit about 28 minutes; longest journey København H to Skjolds Plads 14 minutes (9 stops), so DERIVED average about 1.5 minutes per stop (m.dk M3 page, source C). The Wikipedia M3 article gives 25 minutes in one place and 28 in another.
- Wikipedia M1/M2 times from Nørreport (source A): Forum 2, Frederiksberg 3, Kongens Nytorv 2, Christianshavn 3. Wikipedia also states Nørreport to Vanløse 9 minutes.

## 3. Station coordinates

No official coordinates were found. These come from the English Wikipedia API (prop=coordinates), CONFIRMED-WIKI. For Nørreport, Østerport and København H the metro stations share a site with the railway station and Wikipedia only gives the railway station point; treat these as station-complex centres, not metro entrances. Source: Q.

| Station | Latitude | Longitude | What the point is |
|---|---|---|---|
| Rådhuspladsen | 55.6764 | 12.5681 | metro station (Wikipedia article "Rådhuspladsen station") |
| Gammel Strand | 55.6778 | 12.5797 | metro station |
| Kongens Nytorv | 55.67933 | 12.58517 | metro station (55 deg 40.76 min N, 12 deg 5.11 min E per Wikipedia) |
| Marmorkirken | 55.6853 | 12.5887 | metro station |
| Nørreport | 55.68333 | 12.57167 | railway station (metro shares the site) |
| Østerport | 55.69222 | 12.5875 | railway station (metro shares the site) |
| Christianshavn | 55.67222 | 12.59122 | metro station |
| København H (Copenhagen Central) | 55.67278 | 12.56444 | main railway station (metro shares the site; Wikipedia has no separate metro page) |
| Forum | 55.68175 | 12.55278 | metro station |

Entrances and exact lift positions: not found.

## 4. Step-free access and the pushchair rule

Lifts (m.dk station pages, CONFIRMED-OFFICIAL, source P):
- Kongens Nytorv: six in total, two to each platform and two to street level.
- Marmorkirken, Nørreport, Rådhuspladsen, Gammel Strand, Østerport, Christianshavn, København H: two each.
- Marmorkirken platforms are about 30 metres below ground on the lowest platform, so expect a lift ride rather than stairs. m.dk page, source P.
- København H metro has a pedestrian tunnel to the railway platforms (m.dk page says so; Wikipedia says the metro can be reached 24/7 from the platforms).
- Lift outage status is not published on the static pages. The Status and planned changes page loads dynamically and could not be read. Planner note: with one pushchair and two lifts per station, an outage is the likeliest practical failure; the app cannot check it in advance.

Pushchair rule (m.dk "Bikes, scooters and prams", CONFIRMED-OFFICIAL, source R): "You can take 2 children under 12 years old for free on your own ticket. Children travelling with you for free are allowed in prams, strollers or pushchairs if space permits. The Metro is designed with flex areas, the areas with folding seats, for prams that have to share space with wheelchairs, bicycles, scooters and large luggage." There is no requirement to fold the pushchair on this page. Bikes and larger scooters are banned in the weekday rush (07.00 to 09.00 and 15.30 to 17.30 by that page), but prams are not.

## 5. Buses

What I could confirm (DOT PDF timetables valid from 13 December 2026, source K, L, S, T, and da.wikipedia stop list for 26, source U):

### Bus 26 Bellahøj to Sankt Annæ Plads (Skuespilhuset)
Relevant stops in order toward Nyhavn: Hovedbanegården Frihedsstøtten, Hovedbanegården Tivoli, Glyptoteket, Stormbroen Nationalmuseet, Gammel Strand St. Christiansborg, Holmens Kirke, Tordenskjoldsgade, Nyhavnsbroen, Sankt Annæ Plads Skuespilhuset. The DOT timetable's own stop list agrees (Hovedbanegården Frihedsstøtten, Stormbroen Nationalmuseet, Gammel Strand St. Christiansborg, Holmens Kirke, Tordenskjoldsgade, Nyhavnsbroen, Sankt Annæ Plads Skuespilhuset). CONFIRMED-OFFICIAL.
- Ride time Hovedbanegården (Frihedsstøtten) to Sankt Annæ Plads: 11 minutes on the timing points (weekday 13.08 to 13.19; Saturday 11.36 to 11.47; Sunday 12.35 to 12.46). Intermediate stop times (Gammel Strand St.) are not printed.
- Headway: weekdays and Saturdays about every 15 minutes from the morning to about 20.00, then every 20 minutes; Sundays and public holidays about every 20 minutes from 08.00, every 30 minutes before that; last trips just after 00.00 (timing points read from the boxed repeat patterns, reading UNCONFIRMED in detail but the pattern is clear).
- Use: Central Station or Christiansborg to Nyhavn without the metro; it does not go to Østerport, Marmorkirken or Amalienborg.
- Correction to the brief: line 26 does not serve Østerport, Kastellet or the Little Mermaid. A web search snippet suggesting otherwise is wrong; the line ends at Sankt Annæ Plads.

### Bus 27 Østerport St. to Færgeterminal Søndre Frihavn
Stops: Østerport St. (Oslo Plads), Indiakaj, Langeliniekaj (Midt and Østmolen), Færgeterminal Søndre Frihavn. CONFIRMED-OFFICIAL (DOT PDF).
- Weekdays: Østerport to Indiakaj 2 minutes and to Langeliniekaj 5 minutes (for example 5.50, 5.52, 5.55); only about every second trip calls at Indiakaj and Langeliniekaj in the pattern shown; weekday daytime pattern at Østerport every 20 minutes with a 10-minute pattern in the morning peak.
- Saturdays and Sundays: every 20 minutes, calls at Indiakaj only (+2 minutes); the Langeliniekaj column shows dashes (not served).
- Whether any of these stops is near the Little Mermaid: stop positions not found, so any walking distance would be invented. The Little Mermaid is at the Langelinie promenade (tour file 55.69287, 12.59929). Treat as UNCONFIRMED. The m.dk Marmorkirken page lists the Little Mermaid at 17 minutes from Marmorkirken (m.dk's own figure, mode not stated; source P).
- Neither bus 26 nor 27 stops at Kastellet or at a stop named after the Little Mermaid or Kastellet. UNCONFIRMED in the sense that I only have stop names; no stop on the DOT lists carries those names.

### Other lines named in the brief
- 1A (Avedøre to Hellerup): since the 2019 "Nyt Bynet" change it no longer runs through Indre By; it runs Nørrebro, Blegdamsvej, Trianglen, Østerbrogade, Svanemøllen, Strandvejen. It does not link the tour sights. CONFIRMED-WIKI (da.wikipedia Linje 1A; DOT 1A PDFs exist). Source V.
- 2A (Tingbjerg to Refshaleøen, Operaen): serves Christianshavn and the Opera area per da.wikipedia; not read in detail; no direct tour use found. UNCONFIRMED. Source W.
- 15E: Rævehøjvej (DTU) to Nørreport only, a commuter express (Ferieplan from 28 December 2026). No use for the sights. CONFIRMED-OFFICIAL. Source X.
- 350S: Ballerup St. to Nørreport St. only. No use. CONFIRMED-OFFICIAL. Source Y.
- 23 (Valby St. to Klampenborg St.): DOT timing points include Hovedbanegården, Kongens Nytorv, Nordhavn St., Svanemøllen. Weekday boxed pattern suggests about every 30 minutes at midday; Hovedbanegården to Kongens Nytorv about 12 minutes. I could not read its full stop list, so whether it calls at Østerport, Marmorkirken or Amalienborg is UNCONFIRMED. Source Z. If it matters, check on Rejseplanen.
- Bredgade and Store Kongensgade (Marmorkirken and Amalienborg area): da.wikipedia states that after the 2019 changes the northern part of Store Kongensgade and Bredgade lost its buses. UNCONFIRMED for 2026 but consistent with the above (no bus found there). Source V.

## 6. Harbour bus (Havnebus 991, 992) and the Nyhavn to Opera shuttle (993)

CONFIRMED-OFFICIAL where marked; sources H, I, J, AA, AB.

- Stops in order (991 southbound, from Orientkaj St.): Orientkaj St., Refshaleøen, Nordre Toldbod, Operaen, Nyhavn, Knippelsbro, Det Kongelige Bibliotek, Bryggebroen, Islands Brygge Syd, Enghave Brygge, Teglholmen. 992 runs the reverse way. (Names from the DOT timetable PDFs; Holmen Nord is not served; da.wikipedia lists the same stops.)
- Winter 2026 timetable CONFIRMED-OFFICIAL (DOT PDFs "valid from 13.12.2026" and "valid from 18.10.2026", the latter identical for weekdays and Saturday):
  - 992 (northbound): Det Kongelige Bibliotek, Knippelsbro, Nyhavn, Operaen. Example Saturday: DKB 10.45, Knippelsbro 10.49, Nyhavn 10.56, Operaen 11.00. DKB to Nyhavn 11 min; Nyhavn to Operaen 4 min.
  - 991 (southbound): Operaen, Nyhavn, Knippelsbro, DKB. Example Saturday: Nyhavn 10.52, Knippelsbro 10.59, DKB 11.03. Nyhavn to DKB 11 min.
  - Weekdays (mandag til fredag): the 991 sheet shows Orientkaj departures at :00 and :30 repeating from about 07.00 to 18.00 (Nyhavn about :37 and :07, DKB about :48 and :18), then hourly (18.00, 19.00, 20.00 at Orientkaj). The 992 sheet shows the same pattern from Teglholmen at :00 and :30, then hourly at :30 until 21.30. Reading of the boxed repeat is mine, UNCONFIRMED in detail.
  - Saturdays: every 45 minutes from about 10.15 to about 20.00.
  - Sundays and public holidays (the "søn- og helligdage" table): every 45 minutes, but the sheet prints trips in pairs one minute apart (for example 10.15 and 10.16). I read that as a printing quirk or two boats at the 45-minute pitch; UNCONFIRMED. Plan for about every 45 minutes either way.
  - The 18 October 2026 version of 992 shows Sundays at the same 45-minute pitch without the paired rows; the 13 December version differs only on Sundays and holidays.
- It runs in December 2026: the sheets are valid from 13 December 2026 and DOT's harbour bus page lists 991, 992 and 993 as operating. No December suspension notice was found. 24, 25 and 26 December: whether the Sunday or holiday table applies on 24 December (not a legal holiday) is UNCONFIRMED.
- Line 993 (Nyhavn to Operaen shuttle): CONFIRMED-OFFICIAL (DOT harbour bus page, source AA): runs only as a shuttle for performances on the Opera's main stage starting after 19.00, from about 1 to 1.5 hours before the performance, and back after the show. da.wikipedia adds that in the winter half-year it also runs at weekends for performances starting after 14.00 (source AB, CONFIRMED-WIKI). It is not a daytime service. For sightseeing, use 991 or 992 to Operaen instead.
- Capacity: DOT says maximum 80 passengers because of maritime rules, and a cap of 30 children because of life jackets; in summer and good-weather weekends it fills quickly and you may not get on. da.wikipedia: each boat has room for four wheelchairs or prams, and boarding is over the bow. Winter risk is lower but a full boat on a Sunday cannot be ruled out. Sources AA, AB.
- Pushchair on board: confirmed by the capacity figure above; DOT's FAQ answer on prams was behind a collapsed element and was not read. UNCONFIRMED in the operator's own words.
- Fares: same as bus and metro (see section 7). DOT: two children under 12 travel free with an adult on the harbour bus. Source AA.

## 7. S-train (Central Station to Nørreport)

- S-trains A, B, Bx, C, E and H stop at both København H and Nørreport via Vesterport; this is the core tunnel route (Wikipedia, CONFIRMED-WIKI, source G). Wikipedia says core trains run about every two minutes, doubled on Sundays for the wider network; no official ride time was found. Ride time: not found.
- Metro option for the same leg: København H (M3 or M4) to Kongens Nytorv, change, then M1 or M2 to Nørreport. That is a change with a pushchair and lifts; the S-train is one train, two stops, and Nørreport has a transfer tunnel between S-train and metro (Wikipedia).
- Verdict: it is useful for exactly this one leg (Central to Nørreport) because it avoids a change. For every other leg in the tour it adds nothing over the metro. The same ticket covers it (visitcopenhagen.com, source AC). Lift availability at the S-train platforms: not found.

## 8. Fares and tickets

CONFIRMED-OFFICIAL, DOT and m.dk pages read on 6 December 2026 (neither page prints a date; DOT's January 2027 price news confirms current prices apply):
- Single ticket, 2 zones: 24 kr, valid 1 hour 15 minutes; 3 zones: 30 kr, valid 1 hour 30 minutes; 4 zones 40 kr, 1 hour 45 minutes. The ticket gives unlimited journeys on bus, train, metro and harbour bus within the zones and the time (DOT, source AD). The whole of central Copenhagen sits in zone 1, so the 2-zone ticket is the base product (Visit Copenhagen says airport is zone 4; m.dk M3 page says M3 runs through zones 1 and 2).
- Children: one adult can take two children under 12 free on the same ticket, however far (DOT single ticket page; m.dk tickets page; m.dk pram page; DOT harbour bus page). Children aged 12 to 15 pay half price. Your daughter travels free.
- Where to buy: the Rejsebillet app (single tickets; it replaced the "DOT Billetter" app by the end of 2025 per m.dk, so do not look for DOT Tickets), the Rejsekort app or Basiskort (check in and out; 20 per cent off-peak discount on weekdays 11 to 13 and 18 to 07 and all weekends and public holidays; no discount on single tickets), ticket machines at metro and train stations (payment card or cash), SMS ticket to 1415, or on the bus if the driver has change (not for harbour bus on a card; harbour bus staff sell for cash while they have change). Sources: AD, AA, AE.
- Rejsekort Anywhere: not mentioned on any page I opened. not found.
- City Pass: 100 kr for 24 hours, zones 1 to 4 (m.dk, source AD). With children free, a 2-zone single at 24 kr lasts 75 minutes and allows changes, so the 100 kr pass only pays off at about five separate tickets (5 x 24 = 120 kr, DERIVED). For a short central day, single tickets are normally cheaper. City Pass and Eventbilletter prices stay at 2026 level in 2027 (DOT news, source AF).
- No price change for single tickets from 17 January 2027 (DOT news 17 November 2026), so the figures above stay valid after the visit.
- Rule of thumb for the planner: one 24 kr ticket per adult lasts 75 minutes and allows a change between metro, bus and harbour bus, so hops that start within 75 minutes of the first boarding need no new ticket.

## 9. December 2026 specifics

- Timetable change on Sunday 13 December 2026: Movia changes "a long list" of bus timetables; DSB and Lokaltog change too. Source AG (CONFIRMED-OFFICIAL). The bus and harbour bus figures above are from the new timetables, so they are valid for 20 to 31 December. Weekday vs school-holiday: line 15E switches to a "Ferieplan" from 28 December 2026 (DOT PDF, source X); no other line I checked has a holiday plan, but I only read 15E, 23, 26, 27, 350S, 991 and 992.
- Metro 24 hours: the Metro runs 24 hours a day, seven days a week, with fewer trains at night (m.dk home page "All the time, around the clock, every day"; Visit Copenhagen, source AC, "Last updated: October 2026"). Night frequency from m.dk line pages: every 8 minutes after Friday and Saturday nights, every 20 minutes after Sunday to Thursday nights, 01 to 07. CONFIRMED-OFFICIAL.
- Christmas Eve, Christmas Day and Boxing Day (24, 25, 26 December), New Year's Eve: no metro, bus or harbour bus special timetable found. DOT's home page has a "Julens køreplaner" section according to a search snippet, but I could not open it (the pages I could fetch did not contain it), so UNCONFIRMED. In Denmark the 25th and 26th are public holidays; the buses and harbour buses use the "søn- og helligdage" tables on those days (convention, UNCONFIRMED for 2026). 24 December is not a public holiday but many services run to a reduced pattern; not found for 2026. Visit Copenhagen notes shops and attractions close early or stay closed on 24 December.
- New Year's Eve: City Hall Square (Rådhuspladsen) is a main midnight gathering point (Visit Copenhagen, source AH), so expect heavy crowds at Rådhuspladsen station that night. Not relevant if the visit is earlier.
- Planned engineering works on M1, M2, M3, M4 or bus diversions in December 2026: not found. The m.dk "Status and planned changes" page loads its data dynamically and could not be read. The only maintenance notices found were noisy night work 8 to 13 November 2026 (rail grinding, weeds, 21.30 to 04.45) and 6 to 18 September 2026, both outside December (m.dk maintenance page, source AI). Metro Service replaced M1/M2 by metrobuses on night works in past years, and the metro operator changes to a new operator from September 2027 (search snippet, UNCONFIRMED); neither affects December 2026.
- Bus 31 had a diversion for a Christmas parade ("Juleoptog") on a date given only as "den 28" in a search snippet (UNCONFIRMED; not on the tour's routes).
- Fares: no December change.
- What to do on the day (the one visit rule): cannot fix after the visit, so treat the figures above as best-supported. Re-check Rejseplanen the evening before for any diversions, but build the plan so it works without them.

## 10. What is confirmed and what is not (short)

Confirmed from operator pages: metro lines per station, lifts per station, pushchair and child rules, headway bands, 24-hour running, single ticket prices and validity, bus 26 and 27 stop lists and times, harbour bus 991 and 992 winter timetables from 13 December 2026, the 993 shuttle rules, the 13 December 2026 timetable change.

Confirmed from Wikipedia only: M3 and M1/M2 station order, minutes from Nørreport to Kongens Nytorv and Christianshavn, all coordinates.

Not found: official station coordinates and entrances, adjacent-station metro times for M3/M4 (only the derived average), combined M3 plus M4 headway on the shared section, any Christmas-week special timetable, any December 2026 engineering works, Rejsekort Anywhere, S-train ride time, bus stop coordinates (so no honest walking distance from Langeliniekaj or Indiakaj to the Little Mermaid), whether bus 23 serves Østerport or Marmorkirken.

Corrections to assumptions in the brief:
- Bus 26 does not go to Østerport, Kastellet or the Little Mermaid; it ends at Sankt Annæ Plads (by Nyhavn) and links Central Station, Christiansborg and Nyhavn.
- No bus serves Kastellet or the Little Mermaid by name. Bus 27 reaches Indiakaj and (weekdays only) Langeliniekaj.
- 15E and 350S run to Nørreport from the outskirts only and serve no sight.
- Harbour bus 993 is an opera-night shuttle, not a daytime service.
- Metro lines M3 and M4 both serve København H, Rådhuspladsen, Gammel Strand, Kongens Nytorv, Marmorkirken and Østerport.

## Sources

- A: https://en.wikipedia.org/wiki/List_of_Copenhagen_Metro_stations (station table, time from Nørreport)
- B: https://m.dk/en/routes-and-timetables/vanloese-vestamager/ (M1) and https://m.dk/en/routes-and-timetables/vanloese-koebenhavns-lufthavn/ (M2)
- C: https://m.dk/en/routes-and-timetables/cityring/ (M3)
- D: https://m.dk/en/routes-and-timetables/orientkaj-koebenhavn-syd/ (M4 and example times)
- E: https://en.wikipedia.org/wiki/M3_(Copenhagen_Metro) (station order)
- F: https://en.wikipedia.org/wiki/Copenhagen_Central_Station
- G: https://en.wikipedia.org/wiki/N%C3%B8rreport_railway_station and https://en.wikipedia.org/wiki/S-train_(Copenhagen)
- H: https://stdotwebshopprodpwe.blob.core.windows.net/dot-imagesanddocuments/buslines/992-0992-131226.pdf
- I: https://stdotwebshopprodpwe.blob.core.windows.net/dot-imagesanddocuments/buslines/992-0992-181026.pdf
- J: https://stdotwebshopprodpwe.blob.core.windows.net/dot-imagesanddocuments/buslines/991-0991-131226.pdf (and 991-0991-181026.pdf)
- K: https://stdotwebshopprodpwe.blob.core.windows.net/dot-imagesanddocuments/buslines/26-0026-131226.pdf
- L: https://stdotwebshopprodpwe.blob.core.windows.net/dot-imagesanddocuments/buslines/27-0027-131226.pdf
- M: https://m.dk/en/ (home page, station list, 24 hours)
- N: https://en.wikipedia.org/wiki/Copenhagen_Metro
- O: https://m.dk/en/routes-and-timetables/orientkaj-koebenhavn-syd/ (map string)
- P: https://m.dk/en/plan-your-trip/kongens-nytorv/ , /marmorkirken/ , /noerreport/ , /raadhuspladsen/ , /gammel-strand/ , /oesterport/ , /christianshavn/ , /koebenhavn-h/ (all under https://m.dk/en/plan-your-trip/)
- Q: https://en.wikipedia.org/w/api.php?action=query&prop=coordinates&format=json&titles=... (Kongens Nytorv station, Marmorkirken station, Gammel Strand station, Rådhuspladsen station, Christianshavn station, Forum station, Copenhagen Central Station, Nørreport railway station, Østerport railway station)
- R: https://m.dk/en/travel-with-the-metro/contact-and-customer-service/bikes-scooters-and-prams/
- S: https://dinoffentligetransport.dk/planlaeg-din-rejse/koereplaner-for-bus-og-havnebus/koereplan?line=26
- T: https://dinoffentligetransport.dk/planlaeg-din-rejse/koereplaner-for-bus-og-havnebus/koereplan?line=27
- U: https://da.wikipedia.org/wiki/Linje_26
- V: https://da.wikipedia.org/wiki/Linje_1A
- W: https://da.wikipedia.org/wiki/Linje_2A
- X: https://stdotwebshopprodpwe.blob.core.windows.net/dot-imagesanddocuments/buslines/15E-0015-281226.pdf
- Y: https://stdotwebshopprodpwe.blob.core.windows.net/dot-imagesanddocuments/buslines/350S-0350-131226.pdf
- Z: https://stdotwebshopprodpwe.blob.core.windows.net/dot-imagesanddocuments/buslines/23-0023-131226.pdf
- AA: https://dinoffentligetransport.dk/saadan-rejser-du/havnebusser (harbour bus, 993, children, capacity)
- AB: https://da.wikipedia.org/wiki/Havnebus
- AC: https://www.visitcopenhagen.com/copenhagen/planning/public-transport (updated October 2026)
- AD: https://dinoffentligetransport.dk/find-billetter/enkeltbilletter/enkeltbillet-2-8-zoner and https://m.dk/en/travel-with-the-metro/tickets/
- AE: https://m.dk/en/travel-with-the-metro/copenhagen-public-transport-a-complete-guide-for-visitors/
- AF: https://dinoffentligetransport.dk/nyheder/enkelte-billetpriser-justeres-fra-januar-2027
- AG: https://dinoffentligetransport.dk/nyheder/koereplanskifte-13-december-2026
- AH: https://www.visitcopenhagen.com/copenhagen/this-is-copenhagen/seasons/new-years-eve-in-copenhagen
- AI: https://m.dk/en/operation-and-service/maintenance-of-the-metro/
