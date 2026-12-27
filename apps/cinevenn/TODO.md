# To do: a deck that learns from what someone has seen

Asked for by Ryan on 2026-12-26, and started on 2026-12-27 when Ryan asked for a deck that follows each person's taste. What is ticked is R25 in SPEC.md, which says how it works now. The rest isn't agreed: it goes into SPEC.md first, when Ryan says so.

## Steps

- [x] **Find similar movies.** For the movies someone marked `seen` or `want` most recently, ask TMDB for `/movie/{id}/recommendations`, and for `/movie/{id}/similar`, which goes by genres and keywords. Both would be new in the contract's list of TMDB's parts.
- [x] **Put them in order by counting.** A movie that comes up for five of someone's movies goes before one that comes up for two. Leave out what they have marked, and what isn't out at home yet, as in R7.
- [x] **Mix them in.** What friends want stays first, because that is what makes a match. After that, for example, three similar movies and then a popular one, so that the deck doesn't narrow down to one kind.
- [x] **Use "Not interested" too.** Show fewer movies that come up only for ones the person turned down. Only their own marks may count, and only for their own deck: friends never learn of them.
- [x] **Start well.** Someone with fewer than about five marks gets the popular movies, as today.
- [ ] **Say why.** A line on the card, such as "Because you've seen Heat".
- [ ] **Check that it helps.** Compare how many of the cards someone marks `want`, before and after. The marks and their times are saved already, but not whether a card was a similar or a popular one.

## Limits

- TMDB's [API terms](https://www.themoviedb.org/api-terms-of-use) don't allow its data in connection with machine learning or AI (section 1.C, read on 2026-12-26). So no trained model and no AI picks: only plain rules, such as counting. Read them again before building this.
- Every similar list is one more request to TMDB for each movie. Ask for a few movies at a time and keep the answers, for 30 days at most.
