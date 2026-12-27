import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, act, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "@testing-library/jest-dom";
import "../navigation/SpatialProvider";
import { Navbar } from "../components/Navbar";
import { HomeView } from "../views/HomeView";
import { DetailsView } from "../views/DetailsView";
import { preferencesService } from "../services/preferencesService";
import { tmdb, type CatalogData } from "../api/tmdb";

const mockCatalog: CatalogData = {
  heroMovie: {
    id: 999,
    title: "Hero Title",
    overview: "Hero Overview",
    vote_average: 8.5,
    backdrop_path: "/hero.jpg",
    poster_path: "/hero.jpg",
    media_type: "movie",
    release_date: "2024-01-01",
  },
  trending: [
    {
      id: 101,
      title: "Trending Title 1",
      overview: "Overview 1",
      vote_average: 7.8,
      poster_path: "/t1.jpg",
      backdrop_path: "/t1-bg.jpg",
      media_type: "movie",
      release_date: "2023-01-01",
    },
  ],
  trendingTitle: "Trending",
  upcoming: [
    {
      id: 201,
      title: "Upcoming Title 1",
      overview: "Overview Up 1",
      vote_average: 0,
      poster_path: "/up1.jpg",
      backdrop_path: "/up1-bg.jpg",
      media_type: "movie",
      release_date: "2029-01-01",
    },
  ],
  upcomingTitle: "Upcoming",
};

describe("Global Country Filter Feature", () => {
  beforeEach(() => {
    localStorage.clear();
    preferencesService.resetPreferences();
    vi.clearAllMocks();
  });

  it("Navbar does not render the country selector button (NAV_COUNTRY)", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Navbar />
      </MemoryRouter>
    );

    const countryBtn = document.querySelector('[data-focus-key="NAV_COUNTRY"]');
    expect(countryBtn).toBeNull();
  });

  it("country preferences are managed via preferencesService and dispatch civettv:countryChanged", async () => {
    const countryListener = vi.fn();
    window.addEventListener("civettv:countryChanged", countryListener);

    expect(preferencesService.getSelectedCountry()).toBe("ALL");

    act(() => {
      preferencesService.setSelectedCountry("KR");
    });

    // Preferences should be updated
    expect(preferencesService.getSelectedCountry()).toBe("KR");

    // Event should be dispatched
    expect(countryListener).toHaveBeenCalled();
    expect(countryListener.mock.calls[0][0].detail).toEqual({ country: "KR" });

    window.removeEventListener("civettv:countryChanged", countryListener);
  });

  it("HomeView requests catalog with the selected country when country changes", async () => {
    const getCatalogSpy = vi.spyOn(tmdb, "getCatalog").mockResolvedValue(mockCatalog);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeView category="all" />
      </MemoryRouter>
    );

    // Initial load with default "ALL"
    await waitFor(() => {
      expect(getCatalogSpy).toHaveBeenCalledWith("all", "ALL", expect.anything());
    });

    // Change country to India (IN)
    act(() => {
      preferencesService.setSelectedCountry("IN");
    });

    // HomeView should reload catalog with "IN"
    await waitFor(() => {
      expect(getCatalogSpy).toHaveBeenCalledWith("all", "IN", expect.anything());
    });
  });

  it("tmdb.getSimilarMovies requests country-filtered discovery when country is specified", async () => {
    const discoverMoviesSpy = vi.spyOn(tmdb, "discoverMovies").mockResolvedValue({
      results: [
        {
          id: 501,
          title: "Indian Hit 1",
          overview: "Great film",
          vote_average: 8.2,
          poster_path: "/in1.jpg",
          backdrop_path: "/in1-bg.jpg",
          release_date: "2023-01-01",
        },
      ],
    });

    const res = await tmdb.getSimilarMovies(101, "movie", "IN", [28, 12]);
    expect(discoverMoviesSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        with_origin_country: "IN",
        with_genres: "28|12",
        sort_by: "popularity.desc",
      }),
    );
    expect(res.results).toHaveLength(1);
    expect(res.results[0].title).toBe("Indian Hit 1");
    expect(res.results[0].media_type).toBe("movie");
  });

  it("DetailsView requests similar movies with selectedCountry and re-fetches when country changes", async () => {
    const mockDetail = {
      id: 101,
      title: "Sample Movie",
      overview: "Movie overview",
      vote_average: 7.5,
      poster_path: "/sample.jpg",
      backdrop_path: "/sample-bg.jpg",
      media_type: "movie",
      release_date: "2023-01-01",
      genres: [
        { id: 28, name: "Action" },
        { id: 12, name: "Adventure" },
      ],
    } as any;

    vi.spyOn(tmdb, "movieDetails").mockResolvedValue(mockDetail);
    const getSimilarSpy = vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValue({
      results: [
        {
          id: 202,
          title: "Similar Movie 1",
          overview: "Overview",
          vote_average: 7.0,
          poster_path: "/sim1.jpg",
          backdrop_path: "/sim1-bg.jpg",
          media_type: "movie",
          release_date: "2023-01-01",
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/movie/101"]}>
        <Routes>
          <Route path="/movie/:id" element={<DetailsView type="movie" />} />
        </Routes>
      </MemoryRouter>,
    );

    // Initial load: country is "ALL"
    await waitFor(() => {
      expect(getSimilarSpy).toHaveBeenCalledWith(101, "movie", "ALL", [28, 12]);
    });

    // Update country preference to India
    act(() => {
      preferencesService.setSelectedCountry("IN");
    });

    // DetailsView should re-fetch similar titles with "IN"
    await waitFor(() => {
      expect(getSimilarSpy).toHaveBeenCalledWith(101, "movie", "IN", [28, 12]);
    });
  });
});
