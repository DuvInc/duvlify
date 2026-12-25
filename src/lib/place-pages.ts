/** The part of a navigation tab this file needs. */
interface Tab {
  label: string;
  groups: { label: string; pages: string[] }[];
}

/**
 * The menu of docs.config.ts, brought in line with the files that exist.
 *
 * Adding or deleting a page is one change, the file. A page the config does not
 * list joins the last group that holds pages of its folder, or of the nearest
 * folder above it. A page whose file is gone leaves the menu, with the tab it
 * empties. Both come back in `notes`, so the build can say what it did: a typo
 * in the config shows as one page gone and one page added, and no page is lost.
 */
export function placePages<T extends Tab>(
  tabs: readonly T[],
  pages: Iterable<string>,
  exists: (id: string) => boolean,
): { menu: T[]; notes: string[] } {
  const notes: string[] = [];
  const menu = tabs.map(tab => ({
    ...tab,
    groups: tab.groups.map(group => ({
      ...group,
      pages: group.pages.filter(id => {
        if (exists(id)) return true;
        notes.push(`"${id}" (${tab.label} › ${group.label}) has no file: left out of the menu.`);
        return false;
      }),
    })),
  }));

  const groups = menu.flatMap(tab => tab.groups);
  const listed = new Set(groups.flatMap(group => group.pages));
  const folderOf = (id: string) => id.split('/').slice(0, -1).join('/');
  const groupFor = (id: string) => {
    for (let folder = folderOf(id); ; folder = folderOf(folder)) {
      const group = groups.findLast(({ pages }) => pages.some(page => folderOf(page) === folder));
      if (group) return group;
      if (!folder) return groups.findLast(({ pages }) => pages.length) ?? groups.at(-1);
    }
  };
  for (const id of pages) {
    if (listed.has(id)) continue;
    const group = groupFor(id);
    if (!group) continue;
    group.pages.push(id);
    notes.push(`"${id}" is not in the menu: added at the end of "${group.label}". List it in docs.config.ts to choose its place.`);
  }

  /* A tab the config declares empty is kept: that is a mistake, reported later. */
  const emptied = (tab: T, index: number) =>
    tabs[index].groups.some(group => group.pages.length) && !tab.groups.some(group => group.pages.length);
  return { menu: menu.filter((tab, index) => !emptied(tab, index)), notes };
}
