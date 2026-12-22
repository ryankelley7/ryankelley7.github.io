// Top 50 public-access courses within a 2-hour drive of Greenpoint, Brooklyn.
// Copied from prototype/courses.js (generated Oct 2026); a test checks the two match, apart from
// the website links corrected since, which it lists.
// drive = no-traffic minutes from Greenpoint (OSRM); yards and slope are from the back tees.

export type Region = "Long Island" | "New Jersey" | "Connecticut" | "NYC" | "Hudson Valley" | "Pennsylvania";

export interface Course {
  rank: number;
  id: string;
  name: string;
  town: string;
  region: Region;
  access: string;
  holes: number;
  drive: number;
  miles: number;
  yards: number | null;
  slope: number | null;
  lists: string;
  url: string;
  note?: string;
}

export const COURSES: readonly Course[] = [
  { rank: 1, id: "bethpage-black", name: "Bethpage Black", town: "Farmingdale, NY", region: "Long Island", access: "State park", holes: 18, drive: 51, miles: 32, yards: 7465, slope: 155, lists: "Golfweek NY #1 · Golfweek Top 100 You Can Play #8 · GOLF Top 100 You Can Play #5", url: "https://parks.ny.gov/golf/11/details.aspx" },
  { rank: 2, id: "ballyowen", name: "Ballyowen", town: "Hamburg, NJ", region: "New Jersey", access: "Resort", holes: 18, drive: 77, miles: 52, yards: 7094, slope: 134, lists: "Golfweek NJ #1 · GolfPass NJ #10", url: "https://www.crystalgolfresort.com/golf/courses/ballyowen" },
  { rank: 3, id: "yale-golf-course", name: "Yale Golf Course", town: "New Haven, CT", region: "Connecticut", access: "Daily fee", holes: 18, drive: 119, miles: 79, yards: 7054, slope: 144, lists: "Golfweek CT #1 · Golf Digest CT #2", url: "https://yalegolf.yale.edu" },
  { rank: 4, id: "neshanic-valley", name: "Neshanic Valley", town: "Neshanic Station, NJ", region: "New Jersey", access: "Municipal", holes: 27, drive: 81, miles: 53, yards: 7069, slope: 132, lists: "Golfweek NJ #3 · GolfPass NJ #3", url: "https://www.neshanicvalleygolf.com" },
  { rank: 5, id: "great-river", name: "Great River", town: "Milford, CT", region: "Connecticut", access: "Daily fee", holes: 18, drive: 108, miles: 71, yards: 7090, slope: 146, lists: "Golfweek CT #3 · Golf Digest CT #14", url: "https://www.greatrivergolfclub.com" },
  { rank: 6, id: "bally-s-golf-links-at-ferry-point", name: "Bally's Golf Links at Ferry Point", town: "Bronx, NY", region: "NYC", access: "Municipal", holes: 18, drive: 29, miles: 15, yards: null, slope: null, lists: "Golfweek NY #4 · Golf Digest NY #39", url: "https://casinos.ballys.com/golf-links-ferry-point/" },
  { rank: 7, id: "rock-spring", name: "Rock Spring", town: "West Orange, NJ", region: "New Jersey", access: "Municipal", holes: 18, drive: 43, miles: 20, yards: 6611, slope: 136, lists: "Golfweek NJ #5", url: "https://rockspringgolf.com" },
  { rank: 8, id: "knoll-west", name: "Knoll West", town: "Parsippany, NJ", region: "New Jersey", access: "Municipal", holes: 18, drive: 55, miles: 33, yards: 6878, slope: 131, lists: "Golfweek NJ #6", url: "https://www.knollgolfclub.com/west-course" },
  { rank: 9, id: "the-links-at-union-vale", name: "The Links at Union Vale", town: "LaGrangeville, NY", region: "Hudson Valley", access: "Daily fee", holes: 18, drive: 120, miles: 77, yards: 6954, slope: 137, lists: "Golfweek NY #7", url: "https://www.luvgolf.com" },
  { rank: 10, id: "bethpage-red", name: "Bethpage Red", town: "Farmingdale, NY", region: "Long Island", access: "State park", holes: 18, drive: 51, miles: 32, yards: 7092, slope: 133, lists: "Golfweek NY #8 · GOLF Top 100 You Can Play #65", url: "https://parks.ny.gov/golf/11/details.aspx" },
  { rank: 11, id: "the-architects-golf-club", name: "The Architects Golf Club", town: "Phillipsburg, NJ", region: "New Jersey", access: "Daily fee", holes: 18, drive: 99, miles: 71, yards: 6863, slope: 134, lists: "Golfweek NJ T8", url: "https://www.thearchitectsclub.com" },
  { rank: 12, id: "crystal-springs", name: "Crystal Springs", town: "Hamburg, NJ", region: "New Jersey", access: "Resort", holes: 18, drive: 81, miles: 54, yards: 6816, slope: 139, lists: "Golfweek NJ T8 · GolfPass NJ #17", url: "https://www.crystalgolfresort.com/golf/courses/crystal-springs" },
  { rank: 13, id: "richter-park", name: "Richter Park", town: "Danbury, CT", region: "Connecticut", access: "Municipal", holes: 18, drive: 91, miles: 64, yards: 6547, slope: 130, lists: "Golfweek CT #8", url: "https://www.richterpark.com" },
  { rank: 14, id: "heron-glen", name: "Heron Glen", town: "Ringoes, NJ", region: "New Jersey", access: "Daily fee", holes: 18, drive: 94, miles: 63, yards: 7065, slope: 137, lists: "Golfweek NJ #10 · GolfPass NJ #1", url: "https://www.heronglen.com" },
  { rank: 15, id: "pound-ridge", name: "Pound Ridge", town: "Pound Ridge, NY", region: "Hudson Valley", access: "Daily fee", holes: 18, drive: 76, miles: 48, yards: 7165, slope: 148, lists: "Golfweek NY #11 · GolfPass NY #12", url: "https://www.poundridgegolf.com" },
  { rank: 16, id: "crystal-springs-wild-turkey", name: "Crystal Springs – Wild Turkey", town: "Hamburg, NJ", region: "New Jersey", access: "Resort", holes: 18, drive: 82, miles: 54, yards: 7202, slope: 135, lists: "Golfweek NJ #12", url: "https://www.crystalgolfresort.com/golf/courses/wild-turkey" },
  { rank: 17, id: "mansion-ridge", name: "Mansion Ridge", town: "Monroe, NY", region: "Hudson Valley", access: "Daily fee", holes: 18, drive: 79, miles: 50, yards: 6889, slope: 145, lists: "Golfweek NY #14 · GolfPass NY #25", url: "https://www.mansionridgegc.com" },
  { rank: 18, id: "francis-a-byrne", name: "Francis A. Byrne", town: "West Orange, NJ", region: "New Jersey", access: "Municipal", holes: 18, drive: 43, miles: 22, yards: 6788, slope: 126, lists: "Golfweek NJ T14", url: "https://essexcountyparks.org/golf/francis-byrne-golf-course" },
  { rank: 19, id: "the-view-at-morgan-hill", name: "The View at Morgan Hill", town: "Easton, PA", region: "Pennsylvania", access: "Daily fee", holes: 18, drive: 104, miles: 76, yards: 6500, slope: 129, lists: "Golfweek PA #10 (2024)", url: "https://www.theclubatmorganhill.com" },
  { rank: 20, id: "hominy-hill", name: "Hominy Hill", town: "Colts Neck, NJ", region: "New Jersey", access: "Municipal", holes: 18, drive: 81, miles: 53, yards: 6797, slope: 135, lists: "Golf Digest NJ public guide", url: "https://www.monmouthcountyparks.com/page.aspx?ID=2582" },
  { rank: 21, id: "eisenhower-park-red", name: "Eisenhower Park – Red", town: "East Meadow, NY", region: "Long Island", access: "Municipal", holes: 18, drive: 41, miles: 25, yards: 7107, slope: 136, lists: "Golf Digest Long Island public list", url: "https://www.nassaucountyny.gov/1782/Eisenhower-Red-Course" },
  { rank: 22, id: "harbor-links", name: "Harbor Links", town: "Port Washington, NY", region: "Long Island", access: "Municipal", holes: 18, drive: 39, miles: 21, yards: 6938, slope: 130, lists: "Golf Digest Long Island public list", url: "https://www.harborlinks.com" },
  { rank: 23, id: "centennial", name: "Centennial", town: "Carmel, NY", region: "Hudson Valley", access: "Daily fee", holes: 27, drive: 92, miles: 62, yards: 7115, slope: 142, lists: "Golf Digest feature · GolfPass NY #23", url: "https://www.centennialgolf.com" },
  { rank: 24, id: "hudson-hills", name: "Hudson Hills", town: "Ossining, NY", region: "Hudson Valley", access: "Municipal", holes: 18, drive: 64, miles: 38, yards: 6935, slope: 139, lists: "Golf Digest metro NY feature", url: "https://golf.westchestercountyny.gov/hudson-hills/" },
  { rank: 25, id: "willow-creek", name: "Willow Creek", town: "Mount Sinai, NY", region: "Long Island", access: "Daily fee", holes: 18, drive: 88, miles: 57, yards: 6611, slope: 136, lists: "Golf Digest Long Island public list", url: "https://willowcreekgcc.com" },
  { rank: 26, id: "middle-bay", name: "Middle Bay", town: "Oceanside, NY", region: "Long Island", access: "Daily fee", holes: 18, drive: 42, miles: 24, yards: 6819, slope: 135, lists: "Golf Digest Long Island public list", url: "https://www.thegolfclubatmiddlebay.com" },
  { rank: 27, id: "mill-pond", name: "Mill Pond", town: "Medford, NY", region: "Long Island", access: "Daily fee", holes: 18, drive: 84, miles: 57, yards: 6304, slope: 126, lists: "Golf Digest Long Island public list", url: "https://www.golfatmillpond.com" },
  { rank: 28, id: "rock-hill", name: "Rock Hill", town: "Manorville, NY", region: "Long Island", access: "Daily fee", holes: 18, drive: 100, miles: 67, yards: 7050, slope: 136, lists: "Golf Digest Long Island public list", url: "https://rockhillgolfclub.com" },
  { rank: 29, id: "cherry-creek-the-links", name: "Cherry Creek – The Links", town: "Riverhead, NY", region: "Long Island", access: "Daily fee", holes: 18, drive: 113, miles: 75, yards: 7187, slope: 129, lists: "Golf Digest Long Island public list", url: "https://www.cherrycreeklinks.com" },
  { rank: 30, id: "crab-meadow", name: "Crab Meadow", town: "Northport, NY", region: "Long Island", access: "Municipal", holes: 18, drive: 69, miles: 41, yards: 6598, slope: 131, lists: "Golf Digest Long Island public list", url: "https://www.crabmeadow.com" },
  { rank: 31, id: "hendricks-field", name: "Hendricks Field", town: "Belleville, NJ", region: "New Jersey", access: "Municipal", holes: 18, drive: 33, miles: 15, yards: 6150, slope: 123, lists: "Golf Digest NJ courses you can play", url: "https://essexcountyparks.org/parks/hendricks-field-golf-course" },
  { rank: 32, id: "knob-hill", name: "Knob Hill", town: "Manalapan, NJ", region: "New Jersey", access: "Daily fee", holes: 18, drive: 86, miles: 52, yards: 6408, slope: 136, lists: "GolfPass NJ #2", url: "https://www.knobhillgolfclub.com" },
  { rank: 33, id: "river-vale", name: "River Vale", town: "River Vale, NJ", region: "New Jersey", access: "Municipal", holes: 18, drive: 49, miles: 27, yards: 6504, slope: 134, lists: "GolfPass NJ #4", url: "https://www.rivervalecc.com" },
  { rank: 34, id: "whitney-farms", name: "Whitney Farms", town: "Monroe, CT", region: "Connecticut", access: "Daily fee", holes: 18, drive: 109, miles: 73, yards: 6534, slope: 127, lists: "GolfPass CT #5", url: "https://www.whitneyfarmsgc.com" },
  { rank: 35, id: "west-point", name: "West Point", town: "West Point, NY", region: "Hudson Valley", access: "Municipal", holes: 18, drive: 83, miles: 55, yards: 6007, slope: 126, lists: "GolfPass NY #6", url: "https://westpoint.armymwr.com/programs/west-point-golf-course", note: "Army course, open to the public; visitors need ID to enter the base." },
  { rank: 36, id: "rutgers-university", name: "Rutgers University", town: "Piscataway, NJ", region: "New Jersey", access: "Daily fee", holes: 18, drive: 67, miles: 42, yards: 6337, slope: 130, lists: "GolfPass NJ #7", url: "https://www.golfpass.com/courses/9235-rutgers-university-golf-course/scorecard-and-layout" },
  { rank: 37, id: "phillip-j-rotella", name: "Phillip J. Rotella", town: "Thiells, NY", region: "Hudson Valley", access: "Municipal", holes: 18, drive: 68, miles: 39, yards: 6482, slope: 134, lists: "GolfPass NY #7", url: "https://townofhaverstraw.gov" },
  { rank: 38, id: "skyview", name: "SkyView", town: "Sparta, NJ", region: "New Jersey", access: "Daily fee", holes: 18, drive: 81, miles: 55, yards: 6002, slope: 135, lists: "GolfPass NJ #8", url: "https://www.skyviewgolf.com" },
  { rank: 39, id: "patriot-hills", name: "Patriot Hills", town: "Stony Point, NY", region: "Hudson Valley", access: "Municipal", holes: 18, drive: 65, miles: 40, yards: 6485, slope: 136, lists: "GolfPass NY #10", url: "https://patriothillsgolfclub.com" },
  { rank: 40, id: "spooky-brook", name: "Spooky Brook", town: "Somerset, NJ", region: "New Jersey", access: "Municipal", holes: 18, drive: 77, miles: 49, yards: 6655, slope: 128, lists: "GolfPass NJ #11", url: "https://www.somersetcountyparks.org" },
  { rank: 41, id: "shawnee-inn", name: "Shawnee Inn", town: "Shawnee on Delaware, PA", region: "Pennsylvania", access: "Resort", holes: 27, drive: 109, miles: 80, yards: 6800, slope: 126, lists: "GolfPass PA #11", url: "https://www.shawneeinn.com" },
  { rank: 42, id: "quail-brook", name: "Quail Brook", town: "Somerset, NJ", region: "New Jersey", access: "Municipal", holes: 18, drive: 72, miles: 47, yards: 6630, slope: 131, lists: "GolfPass NJ #12", url: "https://www.somersetcountyparks.org" },
  { rank: 43, id: "oak-hills-park", name: "Oak Hills Park", town: "Norwalk, CT", region: "Connecticut", access: "Municipal", holes: 18, drive: 73, miles: 46, yards: 6317, slope: 132, lists: "GolfPass CT #12", url: "https://www.oakhillsgc.com" },
  { rank: 44, id: "old-bridge", name: "Old Bridge", town: "Matawan, NJ", region: "New Jersey", access: "Municipal", holes: 18, drive: 67, miles: 41, yards: 6509, slope: 121, lists: "GolfPass NJ #13", url: "https://www.obnjgolf.com" },
  { rank: 45, id: "casperkill", name: "Casperkill", town: "Poughkeepsie, NY", region: "Hudson Valley", access: "Daily fee", holes: 18, drive: 119, miles: 82, yards: 6690, slope: 130, lists: "GolfPass NY #13", url: "https://www.casperkillgolf.com" },
  { rank: 46, id: "mountain-view", name: "Mountain View", town: "Ewing, NJ", region: "New Jersey", access: "Municipal", holes: 18, drive: 102, miles: 66, yards: 6682, slope: null, lists: "GolfPass NJ #14", url: "https://golfmercercounty.com/mountain-view/" },
  { rank: 47, id: "ridgefield", name: "Ridgefield", town: "Ridgefield, CT", region: "Connecticut", access: "Municipal", holes: 18, drive: 93, miles: 64, yards: 6444, slope: 129, lists: "GolfPass CT #14", url: "https://www.ridgefieldgc.com" },
  { rank: 48, id: "galloping-hill", name: "Galloping Hill", town: "Kenilworth, NJ", region: "New Jersey", access: "Municipal", holes: 18, drive: 42, miles: 21, yards: 6855, slope: 138, lists: "GolfPass NJ #15", url: "https://www.gallopinghillgolfcourse.com" },
  { rank: 49, id: "royce-brook", name: "Royce Brook", town: "Hillsborough, NJ", region: "New Jersey", access: "Daily fee", holes: 18, drive: 80, miles: 48, yards: null, slope: null, lists: "GolfPass NJ #18", url: "https://www.roycebrook.com" },
  { rank: 50, id: "cherry-creek-the-woods", name: "Cherry Creek – The Woods", town: "Riverhead, NY", region: "Long Island", access: "Daily fee", holes: 18, drive: 115, miles: 74, yards: 6550, slope: 132, lists: "GolfPass NY #19", url: "https://www.thewoodsatcherrycreek.com" },
];
