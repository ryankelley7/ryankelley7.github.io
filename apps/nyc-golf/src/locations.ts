// Regional display points only. Never use these for turn-by-turn directions.
// © OpenStreetMap contributors (ODbL) except the public address matches marked below.
// See MAP.md for sources, checks and licence. Multiple layouts can share one site.
interface Position {
  readonly site: string;
  readonly lat: number;
  readonly lng: number;
}

const bethpage = { site: "Bethpage", lat: 40.7463, lng: -73.4536 }; // OSM way/29468839
const crystalSprings = { site: "Crystal Springs", lat: 41.1595, lng: -74.5521 }; // NJ
const mercerOaks = { site: "Mercer Oaks", lat: 40.2822, lng: -74.6513 }; // Census

export const LOCATIONS: Readonly<Record<string, Position | undefined>> = {
  "bethpage-black": bethpage,
  "ballyowen": { site: "Ballyowen", lat: 41.1428, lng: -74.5846 }, // NJ
  "neshanic-valley": { site: "Neshanic Valley", lat: 40.528, lng: -74.7173 }, // OSM way/698906445
  "bally-s-golf-links-at-ferry-point": { site: "Bally's Golf Links at Ferry Point", lat: 40.8148, lng: -73.8297 }, // OSM relation/976095
  "rock-spring": { site: "Rock Spring", lat: 40.7678, lng: -74.268 }, // OSM way/39680135
  "bethpage-red": bethpage,
  "the-architects-golf-club": { site: "The Architects Golf Club", lat: 40.7098, lng: -75.1478 }, // OSM way/42062157
  "crystal-springs": crystalSprings,
  "richter-park": { site: "Richter Park", lat: 41.4124, lng: -73.5191 }, // OSM way/43434973
  "heron-glen": { site: "Heron Glen", lat: 40.4718, lng: -74.8495 }, // OSM way/41776712
  "pound-ridge": { site: "Pound Ridge", lat: 41.1797, lng: -73.5665 }, // Census
  "crystal-springs-wild-turkey": crystalSprings,
  "mansion-ridge": { site: "Mansion Ridge", lat: 41.2968, lng: -74.1844 }, // Census
  "francis-a-byrne": { site: "Francis A. Byrne", lat: 40.7878, lng: -74.2687 }, // OSM way/40136694
  "hominy-hill": { site: "Hominy Hill", lat: 40.2742, lng: -74.2001 }, // OSM way/40144959
  "eisenhower-park-red": { site: "Eisenhower Park – Red", lat: 40.7391, lng: -73.5705 }, // OSM way/458679623
  "harbor-links": { site: "Harbor Links", lat: 40.8267, lng: -73.6659 }, // OSM relation/14774635
  "centennial": { site: "Centennial", lat: 41.4243, lng: -73.6561 }, // OSM way/140291258
  "hudson-hills": { site: "Hudson Hills", lat: 41.1952, lng: -73.8225 }, // OSM way/138337246
  "willow-creek": { site: "Willow Creek", lat: 40.9261, lng: -72.9963 }, // OSM relation/21365942
  "middle-bay": { site: "Middle Bay", lat: 40.6261, lng: -73.6227 }, // OSM way/213739932
  "mill-pond": { site: "Mill Pond", lat: 40.8444, lng: -72.9649 }, // OSM way/403984983
  "crab-meadow": { site: "Crab Meadow", lat: 40.9185, lng: -73.3265 }, // OSM way/49415135
  "hendricks-field": { site: "Hendricks Field", lat: 40.7938, lng: -74.1669 }, // OSM relation/14121465
  "knob-hill": { site: "Knob Hill", lat: 40.2622, lng: -74.3768 }, // NJ
  "river-vale": { site: "River Vale", lat: 41.0247, lng: -74.0094 }, // Census
  "west-point": { site: "West Point", lat: 41.3898, lng: -73.9932 }, // OSM way/135580102
  "rutgers-university": { site: "Rutgers University", lat: 40.5183, lng: -74.4704 }, // OSM way/39854594
  "phillip-j-rotella": { site: "Phillip J. Rotella", lat: 41.2045, lng: -74.0281 }, // OSM way/59677410
  "skyview": { site: "SkyView", lat: 41.0556, lng: -74.6479 }, // OSM way/40720134
  "patriot-hills": { site: "Patriot Hills", lat: 41.2266, lng: -74.0244 }, // OSM way/135578549
  "spooky-brook": { site: "Spooky Brook", lat: 40.5069, lng: -74.5596 }, // OSM way/202645759
  "quail-brook": { site: "Quail Brook", lat: 40.5149, lng: -74.5148 }, // OSM way/40164392
  "oak-hills-park": { site: "Oak Hills Park", lat: 41.114, lng: -73.4435 }, // OSM way/43398908
  "old-bridge": { site: "Old Bridge", lat: 40.4144, lng: -74.2719 }, // OSM way/1295721420
  "mountain-view": { site: "Mountain View", lat: 40.2832, lng: -74.8275 }, // OSM way/41775614
  "ridgefield": { site: "Ridgefield", lat: 41.3594, lng: -73.5345 }, // OSM way/43434790
  "galloping-hill": { site: "Galloping Hill", lat: 40.6852, lng: -74.2826 }, // OSM relation/227731
  "royce-brook": { site: "Royce Brook", lat: 40.5138, lng: -74.6005 }, // OSM way/677331775
  "putnam-county": { site: "Putnam County", lat: 41.3905, lng: -73.7628 }, // OSM way/298027583
  "tamarack-west": { site: "Tamarack – West", lat: 40.4198, lng: -74.4516 }, // OSM way/525670496
  "bowling-green": { site: "Bowling Green", lat: 41.0277, lng: -74.5317 }, // OSM relation/5362327
  "farmstead": { site: "Farmstead", lat: 41.0519, lng: -74.7036 }, // OSM relation/3956372
  "hickory-hill": { site: "Hickory Hill", lat: 41.2466, lng: -74.329 }, // OSM way/283696266
  "mercer-oaks-west": mercerOaks,
  "mercer-oaks-east": mercerOaks,
  "black-bear": { site: "Crystal Springs – Black Bear", lat: 41.1162, lng: -74.5736 }, // OSM way/220048565
  "fox-hollow": { site: "Fox Hollow", lat: 40.6183, lng: -74.7049 }, // OSM node/5742212193
  "berkshire-valley": { site: "Berkshire Valley", lat: 41.003, lng: -74.5122 }, // OSM relation/270447
  "preakness-west": { site: "Preakness Valley – West", lat: 40.917, lng: -74.2323 }, // OSM way/273592481
};
