// What a visit to each course costs and how to book it, as read on CHECKED. What could not be found is
// left out, and the page says so. Every price is for an adult on a weekend morning who lives in New York
// City and has no county or town card.

export const CHECKED = "December 25, 2026";

export interface Price {
  /** The green fee and any booking fee, on foot. Null where walking is not allowed or has no price. */
  walk: number | null;
  /** The same with a share of a cart. */
  ride: number | null;
  /** "course" for the course's own current price, "older" for its own but off-season or from an earlier
   * year, "listing" for another site's figure. */
  from: "course" | "older" | "listing";
  /** The season or the date the price is for. */
  dated?: string;
  source?: string;
}

export interface Visit {
  /** Missing when no weekend price is published. */
  price?: Price;
  /** What the price covers, or why there is none. */
  basis?: string;
  /** Where to book, when it is not the course's website. */
  book?: string;
  window?: string;
  limits?: string;
  residents?: string;
  singles?: string;
  season?: string;
  checkIn?: string;
  stay?: string;
  who?: string;
}

export const VISITS: Readonly<Record<string, Visit | undefined>> = {
  "bethpage-black": { price: { walk: 85, ride: null, from: "course", dated: "2025 fee sheet, in use for 2026", source: "https://parks.ny.gov/visit/golf-courses/bethpage-state-park-golf-courses" }, basis: "NYS resident rate. Non-NYS residents pay $160", book: "https://foreupsoftware.com/index.php/booking/19765/2431#welcome", window: "7 days ahead for NYS residents and 5 for others, by unofficial sources. Check when booking", residents: "NYS residents pay half on Black and about half on Red", season: "Black Apr 15 to Nov 15, closed most Mondays; Red Apr 1 to Nov 29; Green Mar 14 to Nov 29; Blue and Yellow year-round", checkIn: "$15 fee for cancelling within 6 hours or not showing", who: "Anyone may book; ID checked for the resident rate" },
  "ballyowen": { basis: "Not published; prices include a cart", book: "https://www.crystalgolfresort.com/golf", stay: "Optional golf-and-stay packages; not required", who: "Anyone may book; no hotel stay needed" },
  "neshanic-valley": { price: { walk: null, ride: 105, from: "course", dated: "2026", source: "https://www.somersetcountygolf.us/" }, basis: "Not registered; $77 registered", window: "3 days ahead if not registered; 7 days online if registered", residents: "Registration costs $85 for residents and $255 for others", season: "Weekend play starts at 6 AM in season", who: "Anyone may book" },
  "bally-s-golf-links-at-ferry-point": { basis: "Most recent published figure is $264 Fri-Sun for non-NYC residents, dated 2023, on where2golf.com", window: "Up to 14 days ahead", residents: "Lower rate for NYC residents", season: "Closed for winter; reopens spring 2027" },
  "rock-spring": { basis: "Dynamic; no nonresident list price", window: "7 days ahead" },
  "bethpage-red": { price: { walk: 53, ride: 75, from: "course", dated: "2025 fee sheet, in use for 2026", source: "https://parks.ny.gov/visit/golf-courses/bethpage-state-park-golf-courses" }, basis: "NYS resident rate. Non-NYS residents pay $100", book: "https://foreupsoftware.com/index.php/booking/19765/2431#welcome", window: "7 days ahead for NYS residents and 5 for others, by unofficial sources. Check when booking", residents: "NYS residents pay half on Black and about half on Red", season: "Black Apr 15 to Nov 15, closed most Mondays; Red Apr 1 to Nov 29; Green Mar 14 to Nov 29; Blue and Yellow year-round", checkIn: "$15 fee for cancelling within 6 hours or not showing", who: "Anyone may book; ID checked for the resident rate" },
  "the-architects-golf-club": { basis: "Dynamic; no list price" },
  "crystal-springs": { basis: "Not published; prices include a cart", book: "https://www.crystalgolfresort.com/golf", stay: "Optional golf-and-stay packages; not required", who: "Anyone may book; no hotel stay needed" },
  "richter-park": { price: { walk: null, ride: 105, from: "course", dated: "2026", source: "https://www.richterpark.com/rates/" }, basis: "Nonresident; cart is complimentary", window: "10 days ahead with a resident ID; shorter for others, not confirmed", residents: "Danbury residents pay $62 walking or $82 riding", who: "Anyone may book" },
  "heron-glen": { price: { walk: null, ride: 94, from: "course", dated: "2026", source: "https://www.heronglen.com/green-fees/" }, basis: "Nonresident; cart required until 1:30 PM, May to October", window: "7 days ahead; 10 for Hunterdon residents", residents: "County residents pay $53", who: "Anyone may book" },
  "pound-ridge": { price: { walk: null, ride: 265, from: "course", dated: "2026-05-01", source: "https://www.poundridgegolf.com/golf/course-rates" }, basis: "Before 1 PM; $190 after 1 PM; $170 in April", residents: "No residency rules", season: "Opens in early April; closed on Tuesdays", who: "Anyone may book" },
  "crystal-springs-wild-turkey": { price: { walk: null, ride: 160, from: "listing", dated: "no date given", source: "https://www.where2golf.com/usa-new-england/crystal-springs-resort-wild-turkey-golf-club/" }, basis: "Undated third-party range of $160-173 at weekends", book: "https://www.crystalgolfresort.com/golf", stay: "Optional golf-and-stay packages; not required", who: "Open to the public according to a directory or the press, not the course itself" },
  "mansion-ridge": { price: { walk: null, ride: 129, from: "listing", dated: "no date given", source: "https://www.1golf.eu/en/club/the-golf-club-at-mansion-ridge" }, basis: "Undated third-party figure", who: "Open to the public according to a directory or the press, not the course itself" },
  "francis-a-byrne": { price: { walk: 85, ride: 110, from: "course", dated: "2026", source: "https://essexcountyparks.org/" }, basis: "Without a county card; $65 with one", residents: "County card cuts the weekend fee by $15-20", season: "Closed for winter", who: "Anyone may book" },
  "hominy-hill": { price: { walk: 93, ride: 114.57, from: "course", dated: "2026-03-01", source: "https://www.co.monmouth.nj.us/documents/129/Hominy-Hill-Fees-and-Charges-Updated-January-23-2026.pdf" }, basis: "Peak hours without a pass; $57 with a player pass; $79 after peak", book: "https://foreupsoftware.com/index.php/booking/20290#/teetimes", window: "7 days ahead at 8 PM with a pass; terms for others not confirmed", residents: "A golf pass or player pass cuts the weekend fee to about $57", singles: "Unreserved times are first come, first served", season: "Separate winter rates", who: "Anyone may book" },
  "eisenhower-park-red": { price: { walk: 70, ride: 95, from: "course", dated: "2026 in-season", source: "https://www.nassaucountyny.gov/2036/In-Season-Fees" }, basis: "Rate for golfers without a Nassau Leisure Pass; cart $50 per cart", residents: "Lower rate with a Nassau Leisure Pass", season: "Red closes for winter", who: "Anyone may play at the nonresident rate" },
  "harbor-links": { price: { walk: null, ride: 133.75, from: "course", dated: "2026", source: "https://www.harborlinks.com/" }, basis: "8-11 AM nonresident rate; $139.05 before 8 AM, $108.15 from 11 AM; cart required and included", window: "1-9 days ahead for nonresidents, 1-14 for residents", residents: "North Hempstead residents pay $103-108", singles: "No reservation fee for walk-up golfers", checkIn: "Check in 60 minutes before; $25 no-show or under 48 hours", who: "Anyone may book" },
  "centennial": { basis: "Dynamic; site says rates range \"from $60\". Undated listings show $115-135 at weekends" },
  "hudson-hills": { price: { walk: 132, ride: 154, from: "course", dated: "2026-04-25 to 09-25", source: "https://golf.westchestercountyny.gov/greens-and-rental-fees/" }, basis: "Without a county Park Pass; $94 with one; $99 before Apr 25", window: "7 days ahead for pass holders; shorter for others, exact number not confirmed", residents: "Westchester Park Pass cuts the weekend fee by $15 ($35 at Hudson Hills)", season: "Closed for winter; opens March 17 2027", who: "Anyone may book; no Park Pass needed" },
  "willow-creek": {  },
  "middle-bay": { window: "8 days ahead", season: "Closes in late fall" },
  "mill-pond": { price: { walk: null, ride: 99, from: "course", dated: "2026 season", source: "https://www.golfatmillpond.com/" }, basis: "Cart required before 1 PM at weekends", window: "7 days ahead", residents: "Lower rate with a Brookhaven resident card", season: "Off-season rates from Oct 13 2026", checkIn: "Check in 30 minutes before", who: "Anyone may book" },
  "crab-meadow": { basis: "Town raised fees by $5 in 2026; amounts not found" },
  "hendricks-field": { price: { walk: 65, ride: 90, from: "course", dated: "2026", source: "https://essexcountyparks.org/" }, basis: "Without a county card; $50 with one", residents: "County card cuts the weekend fee by $15-20", season: "Closed for winter", who: "Anyone may book" },
  "knob-hill": {  },
  "river-vale": { price: { walk: null, ride: 130, from: "course", dated: "2026", source: "https://www.rivervalecc.com/" }, basis: "Midday; $85 after 3 PM", window: "7 days ahead", limits: "Memberships take early times; public midday rate is the first one posted", residents: "River Vale residents pay $100", season: "Shotgun starts in November and December", who: "Public may book when members have not reserved the time" },
  "west-point": { basis: "Third-party estimate and one player report of $91 with cart", window: "8 days ahead for the general public", residents: "Military rates with ID", checkIn: "Get a visitor pass at the West Point Visitor Center first", who: "Open to the public; needs base access" },
  "rutgers-university": { price: { walk: 60, ride: 82, from: "course", dated: "2026-04-20 to 10-14", source: "https://ipo.rutgers.edu/node/955" }, residents: "Discounts for Rutgers staff and students", season: "About March 1 to December 15", who: "Open to the general public" },
  "phillip-j-rotella": { price: { walk: 104, ride: 127, from: "course", dated: "2026", source: "https://www.rotellagolfcourse.com/rates/" }, basis: "Without a frequent-player card; $89 with one", who: "Anyone may book" },
  "skyview": { price: { walk: null, ride: 130, from: "course", source: "https://skyviewgolf.com/" }, basis: "Until 11 AM; $115 from 11 AM to 3 PM", window: "7 days ahead", who: "Anyone may book" },
  "patriot-hills": { price: { walk: null, ride: 135, from: "course", dated: "2026", source: "https://www.patriothillsgolfclub.com/" }, basis: "Before 1 PM; $105 to 3:50 PM", window: "10 days ahead", residents: "Stony Point residents pay $60", season: "Closed for winter", who: "Anyone may book" },
  "spooky-brook": { price: { walk: 64, ride: null, from: "course", dated: "2026", source: "https://www.somersetcountygolf.us/" }, basis: "Not registered; $39 registered", window: "3 days ahead if not registered; 7 days online if registered", residents: "Registration costs $85 for residents and $255 for others", season: "Weekend play starts at 6 AM in season", who: "Anyone may book" },
  "quail-brook": { price: { walk: 64, ride: null, from: "course", dated: "2026", source: "https://www.somersetcountygolf.us/" }, basis: "Not registered; $39 registered", window: "3 days ahead if not registered; 7 days online if registered", residents: "Registration costs $85 for residents and $255 for others", season: "Weekend play starts at 6 AM in season", who: "Anyone may book" },
  "oak-hills-park": { price: { walk: 68, ride: null, from: "course", dated: "2026", source: "https://www.oakhillsgc.com/" }, basis: "Peak daily fee", who: "Anyone may book" },
  "old-bridge": { price: { walk: 89, ride: 114, from: "course", dated: "2026", source: "https://www.obnjgolf.com/rates/" }, basis: "Nonresident adult before 2 PM", window: "10 days ahead, released at 6 PM the evening before", residents: "Lower rate for township residents", singles: "Walk-ins allowed", checkIn: "Arrive 20-30 minutes before; cancel 48 hours ahead", who: "Anyone may book" },
  "mountain-view": { price: { walk: 72, ride: 92, from: "course", dated: "2026", source: "https://golfmercercounty.com/rates/" }, basis: "Nonmember", window: "5 days ahead for nonmembers; 7 for members", residents: "Members pay $34-40", season: "Year-round; play starts at 8 AM or later in winter", who: "Anyone may book" },
  "ridgefield": { basis: "Member rates only on the page read", residents: "Members pay $33-38", singles: "Singles must phone; the shop adds them to a group", season: "Closed until April" },
  "galloping-hill": { price: { walk: 70, ride: 89, from: "older", dated: "November 2026", source: "https://www.gallopinghillgolfcourse.com/rates/" }, basis: "Without a Player's Card", window: "5 days ahead without a card", residents: "Player's Card: $45 resident, $200 nonresident", who: "Anyone may book" },
  "royce-brook": { price: { walk: null, ride: 115, from: "course", dated: "2026", source: "https://www.roycebrook.com/" }, basis: "Until 12:50 PM; $85 to 2:50 PM", window: "10 days ahead", who: "Public may book when members have not reserved the time" },
  "putnam-county": {  },
  "tamarack-west": { price: { walk: 73, ride: 96, from: "course", dated: "2026", source: "https://www.middlesexcountygolf.com/" }, basis: "Without a county card", residents: "Lower rate for county residents", who: "Anyone may book" },
  "bowling-green": { basis: "Dynamic; no list price", window: "14 days ahead" },
  "farmstead": { price: { walk: null, ride: 81, from: "course", source: "https://www.farmsteadgolf.com/" }, basis: "Cart required before 2 PM", who: "Anyone may book" },
  "hickory-hill": { who: "Open to the public according to a directory or the press, not the course itself" },
  "mercer-oaks-west": { price: { walk: 72, ride: 92, from: "course", dated: "2026", source: "https://golfmercercounty.com/rates/" }, basis: "Nonmember", window: "5 days ahead for nonmembers; 7 for members", residents: "Members pay $34-40", season: "Year-round; play starts at 8 AM or later in winter", who: "Anyone may book" },
  "mercer-oaks-east": { price: { walk: 72, ride: 92, from: "course", dated: "2026", source: "https://golfmercercounty.com/rates/" }, basis: "Nonmember", window: "5 days ahead for nonmembers; 7 for members", residents: "Members pay $34-40", season: "Year-round; play starts at 8 AM or later in winter", who: "Anyone may book" },
  "black-bear": { basis: "Not published; prices include a cart", book: "https://www.crystalgolfresort.com/golf", stay: "Optional golf-and-stay packages; not required", who: "Anyone may book; no hotel stay needed" },
  "fox-hollow": { basis: "Undated listing of $99" },
  "berkshire-valley": { price: { walk: null, ride: 84, from: "listing", dated: "2026-04-24", source: "https://www.greenfeetracker.com/new-york/new-york/berkshire-valley-golf-course" }, window: "7 days ahead without a card; 10 with one", residents: "Out-of-county card costs $275", who: "Open to the public according to a directory or the press, not the course itself" },
  "preakness-west": { price: { walk: 62, ride: 80, from: "course", dated: "2026-01-01", source: "https://www.preaknessvalleygolf.com/rates/" }, basis: "Without a Passaic County ID", window: "4 days ahead; 14 with a county ID", residents: "Lower rate with a Passaic County ID", singles: "No walk-ups", checkIn: "Check in 30 minutes before; $25 no-show", who: "Anyone may book" },
};
