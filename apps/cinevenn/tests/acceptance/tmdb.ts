// A stand-in for TMDB with made-up movies, so no test needs the live service or a real token.
import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export const TMDB_TOKEN = "made-up-token";
export const ACTION = 28;
export const COMEDY = 35;
export const DRAMA = 18;
const GENRES = [
  { id: ACTION, name: "Action" },
  { id: COMEDY, name: "Comedy" },
  { id: DRAMA, name: "Drama" },
];

const PAGE_SIZE = 20;
export const MOVIE_COUNT = 45;

// Movie 1 is the most popular and movie 45 the least. Odd ones are comedies and even ones action.
// Ratings rise with the number, so the order by rating is the reverse of the order by popularity.
const popular = Array.from({ length: MOVIE_COUNT }, (_, index) => {
  const id = index + 1;
  return {
    id,
    title: `Movie ${String(id).padStart(2, "0")}`,
    release_date: `${1980 + id}-06-01`,
    genre: id % 2 ? COMEDY : ACTION,
    overview: `What happens in movie ${id}.`,
    vote_average: 4 + id / 10,
    popularity: 1000 - id,
    votes: 100,
    poster_path: `/poster-${id}.jpg` as string | null,
  };
});

/** Found only by searching: too unpopular for the deck, with gaps in what TMDB knows about it. */
export const OBSCURE = 900;
export const HTML_TITLE = '<img src=x onerror="document.title=1"> & Sons';
/** Found only by searching too. They are for the import from Netflix, which has to tell movies of one name apart. */
export const COLON = 910;
export const DUST_1984 = 911;
export const DUST_2021 = 912;
export const TWIN_1990 = 913;
export const TWIN_2005 = 914;
const named = (id: number, title: string, release_date: string, votes: number) => ({ id, title, release_date, votes, genre: DRAMA, overview: "", vote_average: 5, popularity: 0, poster_path: null });
const movies = [
  ...popular,
  { ...named(OBSCURE, HTML_TITLE, "", 100), vote_average: 0 },
  named(COLON, "Night Train: Homecoming", "2017-07-07", 900),
  named(DUST_1984, "Dust", "1984-12-14", 300),
  named(DUST_2021, "Dust", "2021-10-22", 9000),
  named(TWIN_1990, "Twin Lakes", "1990-05-04", 500),
  named(TWIN_2005, "Twin Lakes", "2005-05-06", 700),
];
type Known = (typeof movies)[number];

const base = ({ genre: _, votes, ...movie }: Known) => ({ ...movie, original_title: movie.title, adult: false, video: false, vote_count: votes });
const inList = (movie: Known) => ({ ...base(movie), genre_ids: [movie.genre] });
const inFull = (movie: Known) => ({ ...base(movie), genres: GENRES.filter(({ id }) => id === movie.genre), runtime: 100 });

const service = (provider_name: string, display_priority: number) => ({ provider_name, display_priority, provider_id: display_priority + 1, logo_path: "/logo.png" });
export const WATCH_LINK = "https://www.themoviedb.org/movie/1/watch?locale=US";
// Movie 1 can be streamed and rented in the US, movie 3 only in another country, and the rest nowhere.
const PLACES: Record<number, object> = {
  1: {
    GB: { link: "https://www.themoviedb.org/movie/1/watch?locale=GB", flatrate: [service("Brit Stream", 0)] },
    US: {
      link: WATCH_LINK,
      flatrate: [service("Second Stream", 5), service("First Stream", 1)],
      ads: [service("Free Stream", 9), service("First Stream", 1)],
      rent: [service("Rent Shop", 2)],
      buy: [service("Rent Shop", 2), service("Buy Shop", 3)],
    },
  },
  3: { GB: { link: "https://www.themoviedb.org/movie/3/watch?locale=GB", flatrate: [service("Brit Stream", 0)] } },
};

export interface FakeTmdb {
  url: string;
  /** While true, every request fails as if TMDB were broken. */
  down: boolean;
  close(): Promise<void>;
}

export async function startTmdb(): Promise<FakeTmdb> {
  const send = (response: ServerResponse, status: number, body: unknown) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
  const server: Server = createServer((request, response) => {
    if (fake.down) return send(response, 500, { success: false, status_code: 11 });
    if (request.headers.authorization !== `Bearer ${TMDB_TOKEN}`) return send(response, 401, { success: false, status_code: 7 });
    const { pathname, searchParams } = new URL(request.url ?? "/", "http://tmdb");
    const path = pathname.replace(/^\/3/, "");
    const list = (found: Known[]) => {
      const page = Number(searchParams.get("page") ?? 1);
      send(response, 200, {
        page,
        results: found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(inList),
        total_pages: Math.ceil(found.length / PAGE_SIZE),
        total_results: found.length,
      });
    };
    if (path === "/genre/movie/list") return send(response, 200, { genres: GENRES });
    if (path === "/movie/popular") return list(popular);
    if (path === "/discover/movie") {
      const genres = (searchParams.get("with_genres") ?? "").split(/[,|]/).filter(Boolean).map(Number);
      return list(popular.filter((movie) => !genres.length || genres.includes(movie.genre)));
    }
    if (path === "/search/movie") {
      const words = (searchParams.get("query") ?? "").toLowerCase();
      return list(movies.filter((movie) => movie.title.toLowerCase().includes(words)));
    }
    const watched = movies.find(({ id }) => path === `/movie/${id}/watch/providers`);
    if (watched) return send(response, 200, { id: watched.id, results: PLACES[watched.id] ?? {} });
    const movie = movies.find(({ id }) => path === `/movie/${id}`);
    return movie ? send(response, 200, inFull(movie)) : send(response, 404, { success: false, status_code: 34 });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const fake: FakeTmdb = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/3`,
    down: false,
    close: () => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
  return fake;
}
