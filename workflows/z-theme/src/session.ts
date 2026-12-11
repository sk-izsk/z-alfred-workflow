import { randomUUID } from "node:crypto";
import type { Theme } from "./catalog.ts";

export type Current = { id: string; mode: string; fingerprint?: string };
export type Session = {
  id: string;
  original: Current;
  expected: Current;
  pending?: Theme;
  selected?: Theme;
  closed: boolean;
  committed: boolean;
  requestedAt: number;
};
export type Dependencies = {
  read: () => Session | null;
  save: (session: Session) => void;
  current: () => Promise<Current>;
  validate: (theme: Theme) => void;
  apply: (theme: Theme) => Promise<Current>;
  restore: (original: Current) => Promise<void>;
};
const same = (a: Current, b: Current): boolean =>
  a.id === b.id && a.mode === b.mode && a.fingerprint === b.fingerprint;

/** All calls run under the CLI's cross-process lock. Tests replace every system operation. */
export const sessions = (d: Dependencies) => {
  const owns = async (s: Session): Promise<boolean> => {
    const current = await d.current();
    // A journal written before an interrupted apply can still identify its pending target.
    return (
      same(current, s.expected) ||
      (current.mode === s.expected.mode &&
        current.id === s.pending?.id &&
        (!current.fingerprint || current.fingerprint === s.pending.fingerprint))
    );
  };
  const cancel = async (id: string): Promise<boolean> => {
    const s = d.read();
    if (!s || s.id !== id || s.closed) return true;
    if ((await owns(s)) && (s.pending || !same(s.expected, s.original))) await d.restore(s.original);
    // An external theme or appearance-mode change belongs to the user. Preserve it.
    s.closed = true;
    s.pending = undefined;
    d.save(s);
    return true;
  };
  const begin = async (): Promise<Session> => {
    const old = d.read();
    if (old && !old.closed) await cancel(old.id);
    const current = await d.current();
    if (!current.id)
      throw new Error("Cannot identify the current Alfred theme. Open this workflow from Alfred.");
    const s: Session = {
      id: randomUUID(),
      original: current,
      expected: current,
      closed: false,
      committed: false,
      requestedAt: 0,
    };
    d.save(s);
    return s;
  };
  const select = async (id: string, theme: Theme, requestedAt: number): Promise<Session | null> => {
    const s = d.read();
    if (!s || s.id !== id || s.closed || requestedAt < s.requestedAt) return null;
    d.validate(theme);
    if (!(await owns(s)))
      throw new Error("Alfred's theme changed outside this preview. Reopen Theme Browser.");
    s.requestedAt = requestedAt;
    s.pending = theme;
    d.save(s);
    s.expected = await d.apply(theme);
    s.selected = theme;
    s.pending = undefined;
    d.save(s);
    return s;
  };
  const commit = async (id: string, theme: Theme, requestedAt: number): Promise<boolean> => {
    const s = await select(id, theme, requestedAt);
    if (!s) return false;
    s.committed = true;
    s.closed = true;
    d.save(s);
    return true;
  };
  return { begin, select, commit, cancel };
};
