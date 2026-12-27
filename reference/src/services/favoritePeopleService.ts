import { storageService } from "./storage";
import { profileService } from "./profileService";

export interface FavoritePersonItem {
  id: number;
  name: string;
  profile_path: string | null;
  role?: string;
  isDirector?: boolean;
  known_for_department?: string;
  addedAt: number;
}

export interface FavoritePeopleList {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  items: FavoritePersonItem[];
}

export interface FavoritePersonInput {
  id: number;
  name: string;
  profile_path?: string | null;
  role?: string;
  isDirector?: boolean;
  known_for_department?: string;
}

const STORAGE_KEY = "civettv_favorite_people";
const DEFAULT_LIST_NAME = "My Favorites";

function getScopedKey(baseKey: string): string {
  const profileId = profileService.getActiveProfileId();
  return profileId === "default" ? baseKey : `${baseKey}_${profileId}`;
}

let lastTimestamp = 0;
function uniqueTimestamp(): number {
  const now = Date.now();
  lastTimestamp = now > lastTimestamp ? now : lastTimestamp + 1;
  return lastTimestamp;
}

function notifyFavoritePeopleUpdate() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("civettv:favoritePeopleUpdated"));
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("civettv:profileChanged", () => {
    notifyFavoritePeopleUpdate();
  });
}

export const favoritePeopleService = {
  getLists(): FavoritePeopleList[] {
    const key = getScopedKey(STORAGE_KEY);
    const raw = storageService.get<FavoritePeopleList[] | null>(key, null);
    if (!raw) {
      const defaultList: FavoritePeopleList = {
        id: "default",
        name: DEFAULT_LIST_NAME,
        createdAt: uniqueTimestamp(),
        updatedAt: uniqueTimestamp(),
        items: [],
      };
      storageService.set(key, [defaultList]);
      return [{ ...defaultList, items: [] }];
    }
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((l) => ({ ...l, items: [...l.items] }));
    }
    return [];
  },

  saveLists(lists: FavoritePeopleList[]): void {
    const cloned = lists.map((l) => ({ ...l, items: [...l.items] }));
    storageService.set(getScopedKey(STORAGE_KEY), cloned);
    notifyFavoritePeopleUpdate();
  },

  getList(id: string): FavoritePeopleList | undefined {
    return this.getLists().find((l) => l.id === id);
  },

  createList(name: string): FavoritePeopleList {
    const trimmed = name.trim();
    const finalName = trimmed.length > 0 ? trimmed : "New Favorite List";
    const lists = this.getLists();
    const id = "fav_" + uniqueTimestamp() + "_" + Math.random().toString(36).substring(2, 7);
    const newList: FavoritePeopleList = {
      id,
      name: finalName,
      createdAt: uniqueTimestamp(),
      updatedAt: uniqueTimestamp(),
      items: [],
    };
    lists.push(newList);
    this.saveLists(lists);
    return newList;
  },

  deleteList(id: string): boolean {
    const lists = this.getLists();
    const filtered = lists.filter((l) => l.id !== id);
    if (filtered.length !== lists.length) {
      if (filtered.length === 0) {
        filtered.push({
          id: "default",
          name: DEFAULT_LIST_NAME,
          createdAt: uniqueTimestamp(),
          updatedAt: uniqueTimestamp(),
          items: [],
        });
      }
      this.saveLists(filtered);
      return true;
    }
    return false;
  },

  renameList(id: string, newName: string): boolean {
    const trimmed = newName.trim();
    if (!trimmed) return false;
    const lists = this.getLists();
    const target = lists.find((l) => l.id === id);
    if (target) {
      target.name = trimmed;
      target.updatedAt = uniqueTimestamp();
      this.saveLists(lists);
      return true;
    }
    return false;
  },

  addPersonToList(listId: string, person: FavoritePersonInput): boolean {
    const lists = this.getLists();
    let target = lists.find((l) => l.id === listId);
    if (!target && lists.length > 0) {
      target = lists[0];
    } else if (!target) {
      target = this.createList(DEFAULT_LIST_NAME);
      lists.push(target);
    }

    if (target.items.some((i) => i.id === person.id)) {
      return false; // Already in list
    }

    const item: FavoritePersonItem = {
      id: person.id,
      name: person.name,
      profile_path: person.profile_path || null,
      role: person.role || (person.isDirector ? "Director" : undefined),
      isDirector: Boolean(person.isDirector),
      known_for_department: person.known_for_department,
      addedAt: uniqueTimestamp(),
    };

    target.items.unshift(item);
    target.updatedAt = uniqueTimestamp();
    this.saveLists(lists);
    return true;
  },

  removePersonFromList(listId: string, personId: number): boolean {
    const lists = this.getLists();
    const target = lists.find((l) => l.id === listId);
    if (target) {
      const originalLength = target.items.length;
      target.items = target.items.filter((i) => i.id !== personId);
      if (target.items.length !== originalLength) {
        target.updatedAt = uniqueTimestamp();
        this.saveLists(lists);
        return true;
      }
    }
    return false;
  },

  isPersonInList(listId: string, personId: number): boolean {
    const target = this.getList(listId);
    return !!target?.items.some((i) => i.id === personId);
  },

  isPersonInAnyList(personId: number): boolean {
    const lists = this.getLists();
    return lists.some((l) => l.items.some((i) => i.id === personId));
  },

  getListsContainingPerson(personId: number): string[] {
    const lists = this.getLists();
    return lists.filter((l) => l.items.some((i) => i.id === personId)).map((l) => l.id);
  },

  getMostRecentList(): FavoritePeopleList | null {
    const lists = this.getLists();
    const withItems = lists.filter((l) => l.items.length > 0);
    if (withItems.length === 0) return null;
    return withItems.slice().sort((a, b) => b.updatedAt - a.updatedAt)[0] || null;
  },

  getAllFavoritePeople(): FavoritePersonItem[] {
    const lists = this.getLists();
    const map = new Map<number, FavoritePersonItem>();
    for (const list of lists) {
      for (const item of list.items) {
        if (!map.has(item.id)) {
          map.set(item.id, item);
        }
      }
    }
    return Array.from(map.values());
  },

  togglePerson(person: FavoritePersonInput, listId?: string): boolean {
    const targetId = listId || this.getLists()[0]?.id || "default";
    if (this.isPersonInList(targetId, person.id)) {
      this.removePersonFromList(targetId, person.id);
      return false; // Removed
    } else {
      this.addPersonToList(targetId, person);
      return true; // Added
    }
  },
};
