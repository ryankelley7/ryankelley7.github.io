# To do: a deck that learns from what someone has seen

Asked for by Ryan on 2026-12-26. Nothing here is agreed or started: each step goes into SPEC.md first, when Ryan says so.

Today the deck shows what friends want, then TMDB's popular movies in the same order for everyone (R7 in SPEC.md). What someone has seen only takes that movie out of their deck.

## Steps

- [ ] **Find similar movies.** For the movies someone marked `seen` or `want` most recently, ask TMDB for `/movie/{id}/recommendations`, and for `/movie/{id}/similar`, which goes by genres and keywords. Both would be new in the contract's list of TMDB's parts.
- [ ] **Put them in order by counting.** A movie that comes up for five of someone's movies goes before one that comes up for two. Leave out what they have marked, and what isn't out at home yet, as in R7.
- [ ] **Mix them in.** What friends want stays first, because that is what makes a match. After that, for example, three similar movies and then a popular one, so that the deck doesn't narrow down to one kind.
- [ ] **Use "Not interested" too.** Show fewer movies that come up only for ones the person turned down. Only their own marks may count, and only for their own deck: friends never learn of them.
- [ ] **Start well.** Someone with fewer than about five marks gets the popular movies, as today.
- [ ] **Say why.** A line on the card, such as "Because you've seen Heat".
- [ ] **Check that it helps.** Compare how many of the cards someone marks `want`, before and after. The marks and their times are saved already, but not whether a card was a similar or a popular one.

## To decide first

- Does "Seen" mean that someone liked the movie? Today it doesn't say. Either every seen movie counts the same, or marking one also asks whether they liked it, which is one more tap.

## Limits

- TMDB's [API terms](https://www.themoviedb.org/api-terms-of-use) don't allow its data in connection with machine learning or AI (section 1.C, read on 2026-12-26). So no trained model and no AI picks: only plain rules, such as counting. Read them again before building this.
- Every similar list is one more request to TMDB for each movie. Ask for a few movies at a time and keep the answers, for 30 days at most.
