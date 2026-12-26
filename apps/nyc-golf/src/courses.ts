// The top 50: the 50 best-ranked golf courses that an ordinary golfer can book, all within 1.5 hours of NYC.
// SPEC.md says how they were chosen and ranked. Yards and slope are from the back tees.
// An id never changes, because saved records are keyed by it. A course that leaves this list moves to
// past-courses.ts, so that its saved rounds still show.
// Prices and booking rules are in visits.ts, and drives in drives.json.

export type Region = "Long Island" | "New Jersey" | "Connecticut" | "NYC" | "Hudson Valley";

export interface Course {
  rank: number;
  id: string;
  name: string;
  town: string;
  region: Region;
  access: string;
  holes: number;
  yards: number | null;
  slope: number | null;
  /** Its places on the published lists. */
  lists: string;
  url: string;
  note?: string;
}

export const COURSES: readonly Course[] = [
  { rank: 1, id: "bethpage-black", name: "Bethpage Black", town: "Farmingdale, NY", region: "Long Island", access: "State park", holes: 18, yards: 7465, slope: 155, lists: "Golfweek NY #1 · Golfweek Top 100 You Can Play #8 · GOLF Top 100 You Can Play #5", url: "https://parks.ny.gov/visit/golf-courses/bethpage-state-park-golf-courses" },
  { rank: 2, id: "ballyowen", name: "Ballyowen", town: "Hamburg, NJ", region: "New Jersey", access: "Resort", holes: 18, yards: 7094, slope: 134, lists: "Golfweek NJ #1 · GolfPass NJ #10", url: "https://www.crystalgolfresort.com/golf/courses/ballyowen" },
  { rank: 3, id: "neshanic-valley", name: "Neshanic Valley", town: "Neshanic Station, NJ", region: "New Jersey", access: "Municipal", holes: 27, yards: 7069, slope: 132, lists: "Golfweek NJ #3 · GolfPass NJ #3", url: "https://www.neshanicvalleygolf.com" },
  { rank: 4, id: "bally-s-golf-links-at-ferry-point", name: "Bally's Golf Links at Ferry Point", town: "Bronx, NY", region: "NYC", access: "Municipal", holes: 18, yards: 7407, slope: 146, lists: "Golfweek NY #4 · Golf Digest NY #39", url: "https://casinos.ballys.com/golf-links-ferry-point/" },
  { rank: 5, id: "rock-spring", name: "Rock Spring", town: "West Orange, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 6611, slope: 136, lists: "Golfweek NJ #5", url: "https://rockspringgolf.com" },
  { rank: 6, id: "bethpage-red", name: "Bethpage Red", town: "Farmingdale, NY", region: "Long Island", access: "State park", holes: 18, yards: 7092, slope: 133, lists: "Golfweek NY #8 · GOLF Top 100 You Can Play #65", url: "https://parks.ny.gov/visit/golf-courses/bethpage-state-park-golf-courses" },
  { rank: 7, id: "the-architects-golf-club", name: "The Architects Golf Club", town: "Phillipsburg, NJ", region: "New Jersey", access: "Semi-private", holes: 18, yards: 6863, slope: 134, lists: "Golfweek NJ T8", url: "https://www.thearchitectsclub.com" },
  { rank: 8, id: "crystal-springs", name: "Crystal Springs", town: "Hamburg, NJ", region: "New Jersey", access: "Resort", holes: 18, yards: 6816, slope: 139, lists: "Golfweek NJ T8 · GolfPass NJ #17", url: "https://www.crystalgolfresort.com/golf/courses/crystal-springs" },
  { rank: 9, id: "richter-park", name: "Richter Park", town: "Danbury, CT", region: "Connecticut", access: "Municipal", holes: 18, yards: 6547, slope: 130, lists: "Golfweek CT #8", url: "https://www.richterpark.com" },
  { rank: 10, id: "heron-glen", name: "Heron Glen", town: "Ringoes, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 7065, slope: 137, lists: "Golfweek NJ #10 · GolfPass NJ #1", url: "https://www.heronglen.com" },
  { rank: 11, id: "pound-ridge", name: "Pound Ridge", town: "Pound Ridge, NY", region: "Hudson Valley", access: "Daily fee", holes: 18, yards: 7165, slope: 148, lists: "Golfweek NY #11 · GolfPass NY #12", url: "https://www.poundridgegolf.com" },
  { rank: 12, id: "crystal-springs-wild-turkey", name: "Crystal Springs – Wild Turkey", town: "Hamburg, NJ", region: "New Jersey", access: "Resort", holes: 18, yards: 7202, slope: 135, lists: "Golfweek NJ #12", url: "https://www.crystalgolfresort.com/golf/courses/wild-turkey" },
  { rank: 13, id: "mansion-ridge", name: "Mansion Ridge", town: "Monroe, NY", region: "Hudson Valley", access: "Daily fee", holes: 18, yards: 6889, slope: 145, lists: "Golfweek NY #14 · GolfPass NY #25", url: "https://www.mansionridgegc.com" },
  { rank: 14, id: "francis-a-byrne", name: "Francis A. Byrne", town: "West Orange, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 6788, slope: 126, lists: "Golfweek NJ T14", url: "https://essexcountyparks.org/golf/francis-byrne-golf-course" },
  { rank: 15, id: "hominy-hill", name: "Hominy Hill", town: "Colts Neck, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 6797, slope: 135, lists: "Golf Digest NJ public guide", url: "https://www.monmouthcountyparks.com/page.aspx?ID=2582" },
  { rank: 16, id: "eisenhower-park-red", name: "Eisenhower Park – Red", town: "East Meadow, NY", region: "Long Island", access: "Municipal", holes: 18, yards: 7107, slope: 136, lists: "Golf Digest Long Island public list", url: "https://www.nassaucountyny.gov/1782/Eisenhower-Red-Course" },
  { rank: 17, id: "harbor-links", name: "Harbor Links", town: "Port Washington, NY", region: "Long Island", access: "Municipal", holes: 18, yards: 6938, slope: 130, lists: "Golf Digest Long Island public list", url: "https://www.harborlinks.com" },
  { rank: 18, id: "centennial", name: "Centennial", town: "Carmel, NY", region: "Hudson Valley", access: "Daily fee", holes: 27, yards: 7115, slope: 142, lists: "Golf Digest feature · GolfPass NY #23", url: "https://www.centennialgolf.com" },
  { rank: 19, id: "hudson-hills", name: "Hudson Hills", town: "Ossining, NY", region: "Hudson Valley", access: "Municipal", holes: 18, yards: 6935, slope: 139, lists: "Golf Digest metro NY feature", url: "https://golf.westchestercountyny.gov/hudson-hills/" },
  { rank: 20, id: "willow-creek", name: "Willow Creek", town: "Mount Sinai, NY", region: "Long Island", access: "Semi-private", holes: 18, yards: 6611, slope: 136, lists: "Golf Digest Long Island public list", url: "https://willowcreekgcc.com" },
  { rank: 21, id: "middle-bay", name: "Middle Bay", town: "Oceanside, NY", region: "Long Island", access: "Daily fee", holes: 18, yards: 6819, slope: 135, lists: "Golf Digest Long Island public list", url: "https://www.thegolfclubatmiddlebay.com" },
  { rank: 22, id: "mill-pond", name: "Mill Pond", town: "Medford, NY", region: "Long Island", access: "Municipal", holes: 18, yards: 6304, slope: 126, lists: "Golf Digest Long Island public list", url: "https://www.golfatmillpond.com" },
  { rank: 23, id: "crab-meadow", name: "Crab Meadow", town: "Northport, NY", region: "Long Island", access: "Municipal", holes: 18, yards: 6598, slope: 131, lists: "Golf Digest Long Island public list", url: "https://www.crabmeadow.com" },
  { rank: 24, id: "hendricks-field", name: "Hendricks Field", town: "Belleville, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 6150, slope: 123, lists: "Golf Digest NJ courses you can play", url: "https://essexcountyparks.org/parks/hendricks-field-golf-course" },
  { rank: 25, id: "knob-hill", name: "Knob Hill", town: "Manalapan, NJ", region: "New Jersey", access: "Semi-private", holes: 18, yards: 6408, slope: 136, lists: "GolfPass NJ #2", url: "https://www.knobhillgolfclub.com" },
  { rank: 26, id: "river-vale", name: "River Vale", town: "River Vale, NJ", region: "New Jersey", access: "Semi-private", holes: 18, yards: 6504, slope: 134, lists: "GolfPass NJ #4", url: "https://www.rivervalecc.com" },
  { rank: 27, id: "west-point", name: "West Point", town: "West Point, NY", region: "Hudson Valley", access: "Military base", holes: 18, yards: 6007, slope: 126, lists: "GolfPass NY #6", url: "https://westpoint.armymwr.com/programs/west-point-golf-course", note: "Army course, open to the public; visitors need ID to enter the base." },
  { rank: 28, id: "rutgers-university", name: "Rutgers University", town: "Piscataway, NJ", region: "New Jersey", access: "University", holes: 18, yards: 6337, slope: 130, lists: "GolfPass NJ #7", url: "https://www.golfpass.com/courses/9235-rutgers-university-golf-course/scorecard-and-layout" },
  { rank: 29, id: "phillip-j-rotella", name: "Phillip J. Rotella", town: "Thiells, NY", region: "Hudson Valley", access: "Municipal", holes: 18, yards: 6482, slope: 134, lists: "GolfPass NY #7", url: "https://www.rotellagolfcourse.com/" },
  { rank: 30, id: "skyview", name: "SkyView", town: "Sparta, NJ", region: "New Jersey", access: "Daily fee", holes: 18, yards: 6002, slope: 135, lists: "GolfPass NJ #8", url: "https://www.skyviewgolf.com" },
  { rank: 31, id: "patriot-hills", name: "Patriot Hills", town: "Stony Point, NY", region: "Hudson Valley", access: "Municipal", holes: 18, yards: 6485, slope: 136, lists: "GolfPass NY #10", url: "https://patriothillsgolfclub.com" },
  { rank: 32, id: "spooky-brook", name: "Spooky Brook", town: "Somerset, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 6655, slope: 128, lists: "GolfPass NJ #11", url: "https://www.somersetcountyparks.org" },
  { rank: 33, id: "quail-brook", name: "Quail Brook", town: "Somerset, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 6630, slope: 131, lists: "GolfPass NJ #12", url: "https://www.somersetcountyparks.org" },
  { rank: 34, id: "oak-hills-park", name: "Oak Hills Park", town: "Norwalk, CT", region: "Connecticut", access: "Municipal", holes: 18, yards: 6317, slope: 132, lists: "GolfPass CT #12", url: "https://www.oakhillsgc.com" },
  { rank: 35, id: "old-bridge", name: "Old Bridge", town: "Matawan, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 6509, slope: 121, lists: "GolfPass NJ #13", url: "https://www.obnjgolf.com" },
  { rank: 36, id: "mountain-view", name: "Mountain View", town: "Ewing, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 6682, slope: null, lists: "GolfPass NJ #14", url: "https://golfmercercounty.com/mountain-view/" },
  { rank: 37, id: "ridgefield", name: "Ridgefield", town: "Ridgefield, CT", region: "Connecticut", access: "Municipal", holes: 18, yards: 6444, slope: 129, lists: "GolfPass CT #14", url: "https://www.ridgefieldgc.com" },
  { rank: 38, id: "galloping-hill", name: "Galloping Hill", town: "Kenilworth, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 6855, slope: 138, lists: "GolfPass NJ #15", url: "https://www.gallopinghillgolfcourse.com" },
  { rank: 39, id: "royce-brook", name: "Royce Brook", town: "Hillsborough, NJ", region: "New Jersey", access: "Semi-private", holes: 18, yards: 6946, slope: 132, lists: "GolfPass NJ #18", url: "https://www.roycebrook.com" },
  { rank: 40, id: "putnam-county", name: "Putnam County", town: "Mahopac, NY", region: "Hudson Valley", access: "Municipal", holes: 18, yards: 6745, slope: 129, lists: "GolfPass NY #20", url: "https://www.putnamcountygc.com/" },
  { rank: 41, id: "tamarack-west", name: "Tamarack – West", town: "East Brunswick, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 6226, slope: 111, lists: "GolfPass NJ #20", url: "https://www.middlesexcountygolf.com/" },
  { rank: 42, id: "bowling-green", name: "Bowling Green", town: "Jefferson, NJ", region: "New Jersey", access: "Daily fee", holes: 18, yards: 6863, slope: 134, lists: "GolfPass NJ #8 (2025)", url: "https://www.bowlinggreengolf.com/" },
  { rank: 43, id: "farmstead", name: "Farmstead", town: "Lafayette, NJ", region: "New Jersey", access: "Daily fee", holes: 27, yards: null, slope: null, lists: "GolfPass NJ #13 (2025)", url: "https://www.farmsteadgolf.com/" },
  { rank: 44, id: "hickory-hill", name: "Hickory Hill", town: "Warwick, NY", region: "Hudson Valley", access: "Municipal", holes: 18, yards: 6797, slope: 123, lists: "GolfPass NY #14 (2025)", url: "https://www.orangecountyny.gov/" },
  { rank: 45, id: "mercer-oaks-west", name: "Mercer Oaks – West", town: "West Windsor, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 7040, slope: 137, lists: "GolfPass NJ #19 (2025)", url: "https://golfmercercounty.com/rates/" },
  { rank: 46, id: "mercer-oaks-east", name: "Mercer Oaks – East", town: "West Windsor, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 7182, slope: 131, lists: "GolfPass NJ #12 (2024)", url: "https://golfmercercounty.com/rates/" },
  { rank: 47, id: "black-bear", name: "Crystal Springs – Black Bear", town: "Franklin, NJ", region: "New Jersey", access: "Resort", holes: 18, yards: 6673, slope: 129, lists: "GolfPass NJ #13 (2024)", url: "https://www.crystalgolfresort.com/golf/courses/black-bear/" },
  { rank: 48, id: "fox-hollow", name: "Fox Hollow", town: "Branchburg, NJ", region: "New Jersey", access: "Semi-private", holes: 18, yards: 6403, slope: 126, lists: "GolfPass NJ #15 (2024)", url: "https://www.foxhollowgc.com/" },
  { rank: 49, id: "berkshire-valley", name: "Berkshire Valley", town: "Oak Ridge, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 6810, slope: 134, lists: "GolfPass NJ #17 (2024)", url: "http://www.golfmorriscounty.com/fees/berkshire-valley-fees.html" },
  { rank: 50, id: "preakness-west", name: "Preakness Valley – West", town: "Wayne, NJ", region: "New Jersey", access: "Municipal", holes: 18, yards: 6360, slope: 126, lists: "GolfPass NJ #18 (2024)", url: "https://www.preaknessvalleygolf.com/rates/" },
];
