/**
 * What is remembered of the notes the user renames, and the order in which a
 * group of notes can take their new names. Pure: `main.ts` listens to Obsidian
 * and does the renaming.
 */
import type { NameChange } from './names.ts';
import { splitPath } from '../rename.ts';

/** How many renames are remembered in each folder. */
const REMEMBERED = 3;

/** How many times a folder is offered the rest unasked: a second time, because two examples say more than one. */
const OFFERS = 2;

interface FolderMemory {
  renamed: NameChange[];
  offers: number;
}

/** The notes renamed by hand since Obsidian started, by folder. */
export class RenameMemory {
  private folders = new Map<string, FolderMemory>();
  private latest: string | null = null;

  /** Notes a rename. Gives its folder when it was one: a note that kept its place and changed its name. */
  add(oldPath: string, newPath: string): string | null {
    const was = splitPath(oldPath);
    const is = splitPath(newPath);
    if (was.folder !== is.folder || was.extension !== is.extension || is.extension.toLowerCase() !== '.md') return null;
    if (was.basename === is.basename) return null;
    const memory = this.folders.get(is.folder) ?? { renamed: [], offers: 0 };
    // The same note again: a correction of the correction.
    const again = memory.renamed.find((c) => c.to === was.basename);
    const from = again ? again.from : was.basename;
    memory.renamed = memory.renamed.filter((c) => c !== again);
    if (from !== is.basename) memory.renamed.push({ from, to: is.basename });
    memory.renamed = memory.renamed.slice(-REMEMBERED);
    this.folders.set(is.folder, memory);
    this.latest = is.folder;
    return is.folder;
  }

  /** The folder of the last rename and what was renamed there, oldest first; null when there is nothing. */
  last(): { folder: string; renamed: readonly NameChange[] } | null {
    if (this.latest === null) return null;
    const renamed = this.folders.get(this.latest)?.renamed ?? [];
    return renamed.length === 0 ? null : { folder: this.latest, renamed };
  }

  /** Whether the rest may be offered in this folder unasked. An offer that was not wanted is not repeated for ever. */
  mayOffer(folder: string): boolean {
    return (this.folders.get(folder)?.offers ?? 0) < OFFERS;
  }

  offered(folder: string): void {
    const memory = this.folders.get(folder);
    if (memory) memory.offers++;
  }

  /** The rest was renamed: the next rename there starts afresh. */
  forget(folder: string): void {
    this.folders.delete(folder);
    if (this.latest === folder) this.latest = null;
  }
}

export interface PathChange {
  from: string;
  to: string;
}

/**
 * The renames in an order in which every name is free when its turn comes
 * (`1` to `2` waits for `2` to `3`), and those that cannot be done because
 * something else has the name. `existing` is every path in the vault.
 */
export function orderRenames(changes: readonly PathChange[], existing: Iterable<string>): { ready: PathChange[]; blocked: PathChange[] } {
  const taken = new Map<string, number>();
  const key = (path: string): string => path.normalize('NFC').toLowerCase();
  for (const path of existing) taken.set(key(path), (taken.get(key(path)) ?? 0) + 1);
  const ready: PathChange[] = [];
  let waiting = [...changes];
  for (;;) {
    const later: PathChange[] = [];
    for (const change of waiting) {
      const free = (taken.get(key(change.to)) ?? 0) - (key(change.from) === key(change.to) ? 1 : 0) <= 0;
      if (!free) {
        later.push(change);
        continue;
      }
      ready.push(change);
      taken.set(key(change.from), (taken.get(key(change.from)) ?? 1) - 1);
      taken.set(key(change.to), (taken.get(key(change.to)) ?? 0) + 1);
    }
    if (later.length === waiting.length || later.length === 0) return { ready, blocked: later };
    waiting = later;
  }
}
