import { codeOf, type Known } from "../api";
import { confirmed } from "../dialog";
import { busy, type Child, el, land, put, redraw } from "../dom";
import { inviteBox } from "../invite-link";
import { outOfDate, problem, wordsFor } from "../notices";
import { friendAddress } from "../route";
import type { Session, View } from "../session";
import { asUsername, usernameField } from "../username";

export function friendsPage(session: Session): View {
  const title = el("h1", { tabindex: -1 }, "Friends");
  const page = el("div", { class: "column page" });
  /** Says what came of the last thing that was done here. */
  const says = el("p", { class: "small", role: "status" });
  const say = (words: string) => (says.textContent = words);

  // --- Who asks, who is a friend, and who was asked ---

  const requests = el("div");
  const list = el("div", { class: "stack" });
  const asked = el("div");
  /** Says that the list may be out of date, for as long as it may be. */
  let stale: HTMLElement | null = null;

  /** A name with the username below it, which tells apart two people with the same name. */
  const who = ({ name, username }: Known, id: string) => el("span", { id }, name, username !== undefined && el("span", { class: "small" }, `@${username}`));

  function button(name: string, id: string, about: string, main: boolean, press: () => Promise<unknown>): HTMLButtonElement {
    const made = el("button", { type: "button", class: `button${main ? " button-main" : ""}`, id, "aria-describedby": about, onclick: () => void busy(made, press).then(() => land(title)) }, name);
    return made;
  }

  function requestRow(other: Known): HTMLElement {
    const { id, name } = other;
    const about = `asks-${id}`;
    async function accept(): Promise<void> {
      say("");
      const there = await session.accept(other);
      if (!there) say(`${name} has taken their request back.`);
      else if (session.isFriend(id)) say(`You and ${name} are friends now.`);
    }
    return el("li", { class: "person" }, who(other, about), el("div", { class: "buttons" }, button("Accept", `accept-${id}`, about, true, accept), button("No thanks", `decline-${id}`, about, false, () => session.drop(other))));
  }

  function askedRow(other: Known): HTMLElement {
    const about = `asked-${other.id}`;
    return el("li", { class: "person" }, who(other, about), button("Take back", `back-${other.id}`, about, false, () => session.drop(other)));
  }

  const people = (name: string, rows: HTMLElement[]) => el("ul", { class: "people", "aria-label": name }, ...rows);
  const section = (name: string, ...content: Child[]) => el("section", { "aria-label": name }, el("h2", {}, name), ...content);

  function show(): void {
    box.update();
    const { me } = session;
    const [asking, waiting] = [me.requests ?? [], me.asked ?? []];
    redraw(requests, asking.length > 0 && section("Friend requests", el("p", { class: "small" }, "Friends see each other's Want and Seen lists."), people("Friend requests", asking.map(requestRow))));
    redraw(
      list,
      asking.length > 0 && el("h2", {}, "Your friends"),
      stale,
      me.friends.length
        ? people("Your friends", me.friends.map(({ id, name }) => el("li", {}, el("a", { href: friendAddress(id), id: `friend-${id}` }, name))))
        : el("p", { class: "empty-list" }, "No friends yet. CineVenn works without any, and is more fun with some."),
    );
    redraw(asked, waiting.length > 0 && el("div", { class: "stack" }, el("h3", {}, "Waiting for an answer"), people("Waiting for an answer", waiting.map(askedRow))));
    showMine();
  }

  // --- Adding one ---

  const wanted = usernameField();
  const send = el("button", { type: "submit", class: "button button-main" }, "Send request");
  const errors = el("div");
  async function ask(): Promise<void> {
    const username = asUsername(wanted.value);
    say("");
    put(errors);
    const refuse = (words: string) => {
      put(errors, problem(words));
      wanted.focus();
    };
    if (!username) return refuse("Type the username of a friend.");
    try {
      const known = session.me.friends.map(({ id }) => id);
      const { id, name, relation } = await session.ask({ username });
      wanted.value = "";
      if (known.includes(id)) say(`${name} is your friend already.`);
      else say(relation === "friend" ? `${name} had asked you too, so you are friends now.` : `${name} has your request. You are friends once they accept it.`);
    } catch (error) {
      refuse(codeOf(error) === "not-found" ? `Nobody on CineVenn is called @${username}. Check how it is spelled.` : wordsFor(error));
    }
  }
  const form = el(
    "form",
    {
      class: "join",
      onsubmit: (event) => {
        event.preventDefault();
        void busy(send, ask);
      },
    },
    el("label", { for: wanted.id }, "Your friend's username"),
    el("div", { class: "field-row" }, wanted, send),
    errors,
    says,
  );

  // --- The person's own username ---

  const mine = el("div", { class: "stack" });
  /** Where they type one, while that shows. */
  let typing: HTMLInputElement | null = null;
  function showMine(): void {
    const { username } = session.me;
    // It stays while the rest of the page is drawn again, unless they chose their first one somewhere else meanwhile.
    if (typing && (username === undefined || typing.defaultValue || typing.value)) return;
    if (username === undefined) return edit("");
    typing = null;
    const change = el("button", { type: "button", class: "button", id: "change-username", onclick: () => edit(username) }, "Change");
    redraw(mine, el("div", { class: "person" }, el("p", {}, "Friends can add you as ", el("strong", {}, `@${username}`), "."), change));
  }
  function edit(now: string): void {
    const field = usernameField(now);
    typing = field;
    const wrong = el("div");
    const save = el("button", { type: "submit", class: "button button-main" }, "Save");
    async function keep(): Promise<void> {
      put(wrong);
      const refuse = (words: string) => {
        put(wrong, problem(words));
        field.focus();
      };
      try {
        await session.chooseUsername(asUsername(field.value));
      } catch (error) {
        return refuse(wordsFor(error));
      }
      done();
    }
    function done(): void {
      typing = null;
      showMine();
      document.getElementById("change-username")?.focus({ preventScroll: true });
    }
    put(
      mine,
      el(
        "form",
        {
          class: "join",
          onsubmit: (event) => {
            event.preventDefault();
            void busy(save, keep);
          },
        },
        el("label", { for: field.id }, "Your username"),
        el("div", { class: "field-row" }, field, save, now !== "" && el("button", { type: "button", class: "button", onclick: done }, "Cancel")),
        wrong,
        el("p", { class: "small" }, now ? "Friends can no longer add you with the old one. You keep the friends you have." : "Choose one, so that friends can add you with it."),
      ),
    );
    if (now) {
      field.focus();
      field.select();
    }
  }

  // --- The invite link ---

  const box = inviteBox(session);
  const replace = el("button", { type: "button", class: "button", onclick: () => void newLink() }, "Replace link");
  box.buttons.append(replace);

  async function newLink(): Promise<void> {
    const sure = await confirmed(page, {
      title: "Replace your invite link?",
      words: "The old link stops working, also for friends who haven't opened it yet. You keep the friends you have.",
      action: "Replace link",
    });
    if (!sure) return;
    box.hush();
    await busy(replace, () => session.replaceLink());
  }

  // --- The account ---

  const signOut = el("button", { type: "button", class: "button", onclick: () => void busy(signOut, leave) }, "Sign out");
  const stays = el("div");
  async function leave(): Promise<void> {
    put(stays);
    if (await session.signOut()) return;
    put(stays, el("p", { class: "notice notice-warning", role: "status" }, "You are still signed in, because a change could not be saved. Sign out again to go without it."));
  }

  put(
    page,
    title,
    requests,
    list,
    section("Add a friend", form, asked),
    section("Your username", mine),
    section("Invite a friend", el("p", {}, "For somebody who isn't on CineVenn yet: whoever opens your link and signs in is your friend from then on."), box.element),
    section("Your account", el("p", {}, `Your friends see you as ${session.me.name}.`), el("p", { class: "small" }, `Signed in as ${session.email}`), el("div", { class: "buttons" }, signOut), stays),
  );

  /** Somebody may have asked, answered or opened the link since the page knew. */
  async function refresh(): Promise<void> {
    stale = null;
    show();
    try {
      await session.refresh();
    } catch (error) {
      stale = outOfDate(error, () => void refresh());
      show();
    }
  }
  void refresh();
  return { title: "Friends", content: [page], update: () => put(stays), news: show };
}
