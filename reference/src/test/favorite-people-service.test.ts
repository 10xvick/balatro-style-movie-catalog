import { describe, it, expect, beforeEach } from "vitest";
import { favoritePeopleService, type FavoritePersonInput } from "../services/favoritePeopleService";
import { profileService } from "../services/profileService";

describe("favoritePeopleService", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const dummyDirector: FavoritePersonInput = {
    id: 525,
    name: "Christopher Nolan",
    profile_path: "/nolan.jpg",
    role: "Director",
    isDirector: true,
    known_for_department: "Directing",
  };

  const dummyActor: FavoritePersonInput = {
    id: 287,
    name: "Brad Pitt",
    profile_path: "/pitt.jpg",
    role: "Tyler Durden",
    isDirector: false,
    known_for_department: "Acting",
  };

  it("initializes with default favorite list", () => {
    const lists = favoritePeopleService.getLists();
    expect(lists.length).toBe(1);
    expect(lists[0].name).toBe("My Favorites");
    expect(lists[0].items).toEqual([]);
  });

  it("creates, renames, and deletes favorite lists", () => {
    const list1 = favoritePeopleService.createList("Legendary Directors");
    expect(list1.name).toBe("Legendary Directors");
    expect(favoritePeopleService.getLists().length).toBe(2);

    const renamed = favoritePeopleService.renameList(list1.id, "Top Directors");
    expect(renamed).toBe(true);
    expect(favoritePeopleService.getList(list1.id)?.name).toBe("Top Directors");

    const deleted = favoritePeopleService.deleteList(list1.id);
    expect(deleted).toBe(true);
    expect(favoritePeopleService.getList(list1.id)).toBeUndefined();
  });

  it("adds and removes favorite people without duplicates", () => {
    const lists = favoritePeopleService.getLists();
    const defaultId = lists[0].id;

    // Add director
    const added1 = favoritePeopleService.addPersonToList(defaultId, dummyDirector);
    expect(added1).toBe(true);
    expect(favoritePeopleService.isPersonInList(defaultId, 525)).toBe(true);
    expect(favoritePeopleService.isPersonInAnyList(525)).toBe(true);

    // Duplicate add should be rejected
    const addedDup = favoritePeopleService.addPersonToList(defaultId, dummyDirector);
    expect(addedDup).toBe(false);

    // Add actor
    favoritePeopleService.addPersonToList(defaultId, dummyActor);
    expect(favoritePeopleService.getList(defaultId)?.items.length).toBe(2);

    // Remove director
    const removed = favoritePeopleService.removePersonFromList(defaultId, 525);
    expect(removed).toBe(true);
    expect(favoritePeopleService.isPersonInList(defaultId, 525)).toBe(false);
    expect(favoritePeopleService.isPersonInAnyList(525)).toBe(false);
    expect(favoritePeopleService.getList(defaultId)?.items.length).toBe(1);
  });

  it("toggles favorite status properly", () => {
    const lists = favoritePeopleService.getLists();
    const defaultId = lists[0].id;

    // First toggle adds
    const state1 = favoritePeopleService.togglePerson(dummyDirector, defaultId);
    expect(state1).toBe(true);
    expect(favoritePeopleService.isPersonInList(defaultId, 525)).toBe(true);

    // Second toggle removes
    const state2 = favoritePeopleService.togglePerson(dummyDirector, defaultId);
    expect(state2).toBe(false);
    expect(favoritePeopleService.isPersonInList(defaultId, 525)).toBe(false);
  });

  it("retrieves all unique favorite people across lists", () => {
    const listA = favoritePeopleService.createList("List A");
    const listB = favoritePeopleService.createList("List B");

    favoritePeopleService.addPersonToList(listA.id, dummyDirector);
    favoritePeopleService.addPersonToList(listB.id, dummyDirector);
    favoritePeopleService.addPersonToList(listB.id, dummyActor);

    const all = favoritePeopleService.getAllFavoritePeople();
    expect(all.length).toBe(2);
    expect(all.map((p) => p.id)).toContain(525);
    expect(all.map((p) => p.id)).toContain(287);
  });

  it("correctly identifies the most recent list with items", () => {
    expect(favoritePeopleService.getMostRecentList()).toBeNull();

    const listA = favoritePeopleService.createList("List A");
    const listB = favoritePeopleService.createList("List B");

    favoritePeopleService.addPersonToList(listA.id, dummyDirector);
    expect(favoritePeopleService.getMostRecentList()?.id).toBe(listA.id);

    favoritePeopleService.addPersonToList(listB.id, dummyActor);
    expect(favoritePeopleService.getMostRecentList()?.id).toBe(listB.id);

    favoritePeopleService.removePersonFromList(listB.id, dummyActor.id);
    expect(favoritePeopleService.getMostRecentList()?.id).toBe(listA.id);
  });

  it("isolates favorite people across user profiles", () => {
    const p1 = profileService.createProfile("User1");
    const p2 = profileService.createProfile("User2");

    profileService.setActiveProfile(p1.id);
    const listP1 = favoritePeopleService.getLists()[0];
    favoritePeopleService.addPersonToList(listP1.id, dummyDirector);
    expect(favoritePeopleService.isPersonInAnyList(dummyDirector.id)).toBe(true);

    // Switch to User 2
    profileService.setActiveProfile(p2.id);
    expect(favoritePeopleService.isPersonInAnyList(dummyDirector.id)).toBe(false);

    // Switch back to User 1
    profileService.setActiveProfile(p1.id);
    expect(favoritePeopleService.isPersonInAnyList(dummyDirector.id)).toBe(true);
  });
});
