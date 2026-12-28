CineVenn's Swipe page showed movies that aren't out yet or are only in theaters. Now it shows only movies that are out and can be streamed or rented at home in the US.

- **Popular movies** come from TMDB's `/discover/movie`, filtered to the US, to streaming (subscription, free or with ads) or renting, and to release dates up to today. `/movie/popular` has no such filter and is no longer used.
- **What a friend wants** is checked against where it can be watched during its first year. If TMDB can't answer, the movie waits until it can. Asking ends after 2 seconds per deck, so a slow TMDB doesn't hold the page up, and the next deck goes on with the rest.
- **Movies only for sale are left out.** TMDB lists a movie that is in US theaters since yesterday as available to buy, which looks like a pre-order.
- **Search is unchanged**, so a movie seen in a theater can still be marked. So are My movies and the matches.
- **`TODO.md`** has the ideas for showing more similar movies. None of them is built.

R7 in SPEC.md is extended, and E19, a decision and a row in the Definition of done are new.

**Known limit:** a movie that a friend wants still shows without a check when it is more than a year old or has no release date. The agreed acceptance tests expect that, and are unchanged.

No check is loosened. In `api/library_test.go` the made-up TMDB now answers `/discover/movie` instead of `/movie/popular`, because that is what the API asks for.

Sensitive paths: `README.md`, whose last section mentions `TODO.md`. `api/store.go` is untouched, but `api/library.go` adds one field, the release date, to the saved movie details. Details saved before have only the year, which is used until they are fetched again within 30 days. The API changes, and merging doesn't deploy it.
