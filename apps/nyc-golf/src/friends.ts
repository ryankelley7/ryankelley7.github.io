// The group's records, with no page or network: reading them safely, the leaderboard, and who has
// played a course. Friends' documents are untrusted, so each record goes through the validator.

import type { Account } from "./backend";
import type { Course } from "./courses";
import { entryOf, progress, recordSummary } from "./list";
import { emptyRecord, parseRecordText, type GolfRecord } from "./record";

export interface Friend {
  uid: string;
  name: string;
  /** Null when the saved record fails the validator, so it cannot be shown. */
  record: GolfRecord | null;
}

export interface Standing extends Friend {
  /** 1 for the top of the leaderboard. People equal on all three numbers share one. Null without a record. */
  position: number | null;
  /** Of the top 50, like `total` and `top25`. Rounds also count on courses that have left it. */
  played: number;
  total: number;
  top25: number;
  rounds: number;
}

const byName = (a: Friend, b: Friend): number => a.name.localeCompare(b.name, "en") || (a.uid < b.uid ? -1 : 1);

export function readGroup(accounts: ReadonlyMap<string, Account>): Friend[] {
  return [...accounts].map(([uid, account]) => {
    const parsed = parseRecordText(account.record);
    return { uid, name: account.name.trim() || "No name", record: parsed.ok ? parsed.value : null };
  });
}

/** Most courses played first, then most of the top 25, then most rounds, then by name. */
export function leaderboard(courses: readonly Course[], friends: readonly Friend[]): Standing[] {
  const standings: Standing[] = friends.map((friend) => {
    const { played, total, top25, rounds } = progress(courses, friend.record ?? emptyRecord());
    return { ...friend, position: null, played, total, top25, rounds };
  });
  const order = (a: Standing, b: Standing) => b.played - a.played || b.top25 - a.top25 || b.rounds - a.rounds;
  const ranked = standings.filter((standing) => standing.record).sort((a, b) => order(a, b) || byName(a, b));
  ranked.forEach((standing, index) => {
    const above = ranked[index - 1];
    standing.position = above && order(above, standing) === 0 ? above.position : index + 1;
  });
  return [...ranked, ...standings.filter((standing) => !standing.record).sort(byName)];
}

/** The friends who have played a course, by name, with the summary the list uses. */
export function friendsWhoPlayed(friends: readonly Friend[], courseId: string): { name: string; summary: string }[] {
  return [...friends].sort(byName).flatMap(({ name, record }) => {
    const entry = record && entryOf(record, courseId);
    return entry?.played ? [{ name, summary: recordSummary(entry) }] : [];
  });
}
