"use client";

import React, { useCallback, useState, useRef, useEffect } from "react";
import useEmblaCarousel from "embla-carousel-react";
import Autoplay from "embla-carousel-autoplay";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Play, Pause } from "lucide-react";
import { formatImageUrl } from "@/lib/formatImageUrl";
import { getCategoryRoute, getLocalizedUrl } from "@/lib/constants";
import styles from "./HeroSlideshow.module.css";

const PILLS = [
  { label: 'All', slug: 'all' },
  { label: 'Restaurants', slug: 'restaurants' },
  { label: 'Bars & Nightlife', slug: 'bars-nightlife' },
  { label: 'Cafes & Bakeries', slug: 'cafes-bakeries' },
  { label: 'Medical & Dental', slug: 'medical-dental' },
  { label: 'Contractors & Repair', slug: 'contractors-repair' },
  { label: 'Beauty & Spas', slug: 'beauty-spas' },
  { label: 'Real Estate', slug: 'real-estate' }
];

export default function HeroSlideshow({ featuredListings = [], locale = "en" }) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [searchResults, setSearchResults] = useState({
    listings: [],
    categories: [],
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);

  const searchFormRef = useRef(null);
  const pillsContainerRef = useRef(null);
  const [showLeftScroll, setShowLeftScroll] = useState(false);
  const [showRightScroll, setShowRightScroll] = useState(true);

  const handlePillsScroll = () => {
    if (pillsContainerRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = pillsContainerRef.current;
      setShowLeftScroll(scrollLeft > 2);
      setShowRightScroll(scrollLeft < scrollWidth - clientWidth - 2);
    }
  };

  const scrollPillsLeft = () => {
    if (pillsContainerRef.current) {
      pillsContainerRef.current.scrollBy({ left: -200, behavior: 'smooth' });
    }
  };

  const scrollPillsRight = () => {
    if (pillsContainerRef.current) {
      pillsContainerRef.current.scrollBy({ left: 200, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    handlePillsScroll();
    window.addEventListener('resize', handlePillsScroll);
    return () => window.removeEventListener('resize', handlePillsScroll);
  }, []);

  const handlePillClick = useCallback((slug) => {
    const route = getCategoryRoute(slug);
    router.push(getLocalizedUrl(route, locale));
  }, [locale, router]);

  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: true }, [
    Autoplay({ delay: 5000, stopOnInteraction: false }),
  ]);

  const toggleAutoplay = useCallback(() => {
    const autoplay = emblaApi?.plugins()?.autoplay;
    if (!autoplay) return;

    if (autoplay.isPlaying()) {
      autoplay.stop();
      setIsPlaying(false);
    } else {
      autoplay.play();
      setIsPlaying(true);
    }
  }, [emblaApi]);

  const scrollPrev = useCallback(() => {
    if (emblaApi) {
      emblaApi.scrollPrev();
      const autoplay = emblaApi?.plugins()?.autoplay;
      if (autoplay) {
        autoplay.reset();
      }
    }
  }, [emblaApi]);

  const scrollNext = useCallback(() => {
    if (emblaApi) {
      emblaApi.scrollNext();
      const autoplay = emblaApi?.plugins()?.autoplay;
      if (autoplay) {
        autoplay.reset();
      }
    }
  }, [emblaApi]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    const queryTerm = debouncedSearch.trim();
    if (queryTerm.length < 2) {
      setSearchResults({ listings: [], categories: [] });
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();

    const fetchResults = async () => {
      setIsLoading(true);
      const query = `
        query SearchQuery($searchTerm: String!) {
          ccrlistings(first: 20, where: { search: $searchTerm }) {
            nodes {
              title
              slug
            }
          }
          ccrlistingcategories(first: 20, where: { search: $searchTerm }) {
            nodes {
              name
              slug
              parent {
                node {
                  slug
                }
              }
            }
          }
        }
      `;

      try {
        const response = await fetch(process.env.NEXT_PUBLIC_WORDPRESS_API_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "User-Agent": "CCR-NextJS-Frontend/1.0",
          },
          body: JSON.stringify({
            query,
            variables: { searchTerm: queryTerm },
          }),
          signal: controller.signal,
        });

        const json = await response.json();
        if (json?.data) {
          setSearchResults({
            listings: json.data.ccrlistings?.nodes || [],
            categories: json.data.ccrlistingcategories?.nodes || [],
          });
        }
      } catch (error) {
        if (error?.name !== "AbortError") {
          console.error("Hero predictive search error:", error);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    fetchResults();
    return () => controller.abort();
  }, [debouncedSearch]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchFormRef.current && !searchFormRef.current.contains(event.target)) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSearch = useCallback((e) => {
    e.preventDefault();
    setIsSearchFocused(false);
    const trimmed = searchTerm.trim();
    if (trimmed) {
      router.push(getLocalizedUrl(`/directory?search=${encodeURIComponent(trimmed)}`, locale));
    } else {
      router.push(getLocalizedUrl("/directory", locale));
    }
  }, [searchTerm, locale, router]);

  const renderPredictiveDropdown = () => {
    if (!isSearchFocused || debouncedSearch.trim().length < 2) return null;

    const hasCategories = searchResults.categories.length > 0;
    const hasListings = searchResults.listings.length > 0;
    const hasResults = hasCategories || hasListings;

    let content = null;
    if (isLoading) {
      content = <div className={styles.predictiveMessage}>Searching...</div>;
    } else if (hasResults) {
      content = (
        <ul className={styles.predictiveList}>
          {hasCategories &&
            searchResults.categories.map((cat) => (
              <li key={`cat-${cat.slug}`} className={styles.predictiveItem}>
                <Link
                  href={getLocalizedUrl(getCategoryRoute(cat), locale)}
                  className={styles.predictiveLink}
                  onClick={() => setIsSearchFocused(false)}
                >
                  <span className={styles.predictiveTitle}>{cat.name}</span>
                  <span className={styles.predictiveType}>Category</span>
                </Link>
              </li>
            ))}
          {hasListings &&
            searchResults.listings.map((listing) => (
              <li key={`list-${listing.slug}`} className={styles.predictiveItem}>
                <Link
                  href={getLocalizedUrl(`/listing/${listing.slug}`, locale)}
                  className={styles.predictiveLink}
                  onClick={() => setIsSearchFocused(false)}
                >
                  <span className={styles.predictiveTitle}>{listing.title}</span>
                  <span className={styles.predictiveType}>Listing</span>
                </Link>
              </li>
            ))}
        </ul>
      );
    } else {
      content = <div className={styles.predictiveMessage}>No results found</div>;
    }

    return <div className={styles.predictiveDropdown}>{content}</div>;
  };

  if (!featuredListings || featuredListings.length === 0) {
    return (
      <div className={styles.emptyState}>
        <p>No featured listings available</p>
      </div>
    );
  }

  return (
    <section className={styles.heroSection}>
      <div ref={emblaRef} className={styles.carouselViewport}>
        <div className={styles.carouselContainer}>
          {featuredListings.map((listing, index) => {
            const imageUrl = formatImageUrl(listing.featuredImage?.node?.sourceUrl);
            const slug = listing.slug;
            const listingUrl = `/listing/${slug}`;

            return (
              <div key={listing.databaseId || index} className={styles.carouselSlide}>
                <Image
                  src={imageUrl}
                  alt={listing.title}
                  fill
                  priority={index === 0}
                  style={{ objectFit: "cover" }}
                />
                <div className={styles.gradientOverlay} />
                <div className={styles.slideContent}>
                  <Link href={listingUrl} className={styles.slideLink}>
                    <h2 className={styles.slideTitle}>
                      {listing.title}
                    </h2>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <button
        onClick={toggleAutoplay}
        className={`${styles.controlButton} ${styles.playPauseButton}`}
        aria-label={isPlaying ? "Pause slideshow" : "Play slideshow"}
      >
        {isPlaying ? <Pause size={20} /> : <Play size={20} />}
      </button>

      <button
        onClick={scrollPrev}
        className={`${styles.controlButton} ${styles.navButtonLeft}`}
        aria-label="Previous slide"
      >
        <ChevronLeft size={24} />
      </button>
      <button
        onClick={scrollNext}
        className={`${styles.controlButton} ${styles.navButtonRight}`}
        aria-label="Next slide"
      >
        <ChevronRight size={24} />
      </button>

      <div className={styles.searchCard}>
        <h3 className={styles.searchCardTitle}>
          Discover the Best of Cape Coral: Your Ultimate Local Guide
        </h3>

        <form ref={searchFormRef} onSubmit={handleSearch} className={styles.searchForm}>
          <span className={`material-symbols-outlined ${styles.searchIcon}`}>
            search
          </span>
          <input
            type="text"
            placeholder="Search businesses or categories..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onFocus={() => setIsSearchFocused(true)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setIsSearchFocused(false);
              }
            }}
            autoComplete="off"
            className={styles.searchInput}
          />
          {renderPredictiveDropdown()}
        </form>

        <div className={styles.pillsSection}>
          <div ref={pillsContainerRef} onScroll={handlePillsScroll} className={styles.pillsTrack}>
            {PILLS.map((pill) => {
              const isActive = pill.slug === 'all';
              return (
                <button
                  key={pill.slug}
                  onClick={() => handlePillClick(pill.slug)}
                  type="button"
                  className={`${styles.pillButton} ${isActive ? styles.pillButtonActive : styles.pillButtonInactive}`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {showLeftScroll && (
            <button
              onClick={scrollPillsLeft}
              type="button"
              className={`${styles.pillScrollButton} ${styles.pillScrollLeft}`}
              aria-label="Scroll categories left"
            >
              <ChevronLeft size={16} />
            </button>
          )}

          {showRightScroll && (
            <button
              onClick={scrollPillsRight}
              type="button"
              className={`${styles.pillScrollButton} ${styles.pillScrollRight}`}
              aria-label="Scroll categories right"
            >
              <ChevronRight size={16} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
