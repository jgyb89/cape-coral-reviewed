"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import PropTypes from "prop-types";
import Link from "next/link";
import styles from "@/app/[locale]/dashboard/listings/page.module.css";
import DeleteListingButton from "@/components/dashboard/DeleteListingButton";
import Pagination from "@/components/common/Pagination";
import DashboardSortDropdown from "@/components/dashboard/DashboardSortDropdown";
import { getLocalizedUrl } from "@/lib/constants";
import {
  getMyListingsWithPublicStatus,
  revalidateListingIfPublic,
} from "@/lib/actions";
import {
  getPendingListingSubmissions,
  removePendingListingSubmission,
  doesWpListingMatchPending,
} from "@/lib/pendingSubmissions";

const RECENT_LISTING_WINDOW_MS = 15 * 60 * 1000;
const POLL_INTERVAL_MS = 10_000;

function sortListings(listings, sort) {
  const sorted = [...listings];
  switch (sort) {
    case "az":
      return sorted.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    case "za":
      return sorted.sort((a, b) => (b.title || "").localeCompare(a.title || ""));
    case "oldest":
      return sorted.sort((a, b) => new Date(a.date) - new Date(b.date));
    default:
      return sorted.sort((a, b) => new Date(b.date) - new Date(a.date));
  }
}

/**
 * Fetches the public listing route and confirms it renders a real listing page
 * rather than the "404: Listing Not Found" fallback HTML.
 */
async function verifyListingUrlRenders(slug, locale) {
  if (!slug) return false;
  const url = getLocalizedUrl(`/listing/${slug}`, locale);
  try {
    const res = await fetch(url, {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
      headers: { Accept: "text/html" },
    });
    if (!res.ok) return false;
    const html = await res.text();
    if (
      html.includes("listing__not-found") ||
      html.includes("404: Listing Not Found")
    ) {
      return false;
    }
    return true;
  } catch (error) {
    console.error(`Failed to verify listing URL (${url}):`, error);
    return false;
  }
}

export default function MyListingsClient({
  initialListings,
  initialFetchedAt,
  locale = "en",
  page = 1,
  sort = "newest",
  itemsPerPage = 10,
}) {
  const [wpListings, setWpListings] = useState(initialListings || []);
  const [localSubmissions, setLocalSubmissions] = useState([]);
  const [urlStatusMap, setUrlStatusMap] = useState({});
  const urlStatusMapRef = useRef({});
  const checkingSlugsRef = useRef(new Set());

  useEffect(() => {
    urlStatusMapRef.current = urlStatusMap;
  }, [urlStatusMap]);

  useEffect(() => {
    setWpListings(initialListings || []);
  }, [initialListings]);

  useEffect(() => {
    setLocalSubmissions(getPendingListingSubmissions());
  }, []);

  const unmatchedLocalItems = useMemo(() => {
    return localSubmissions
      .filter(
        (pending) => !wpListings.some((wp) => doesWpListingMatchPending(wp, pending))
      )
      .map((pending) => ({
        id: pending.id,
        databaseId: null,
        title: pending.title,
        slug: "",
        date: pending.submittedAt,
        status: "pending",
        publicGraphqlReady: false,
        isLocalPending: true,
      }));
  }, [localSubmissions, wpListings]);

  const mergedListings = useMemo(
    () => [...unmatchedLocalItems, ...wpListings],
    [unmatchedLocalItems, wpListings]
  );

  const sortedListings = useMemo(
    () => sortListings(mergedListings, sort),
    [mergedListings, sort]
  );

  const paginatedListings = useMemo(
    () => sortedListings.slice((page - 1) * itemsPerPage, page * itemsPerPage),
    [sortedListings, page, itemsPerPage]
  );

  const isListingLive = useCallback(
    (listing) => {
      if (!listing || listing.isLocalPending) return false;
      if ((listing.status || "").toLowerCase() !== "publish" || !listing.slug) {
        return false;
      }
      if (!listing.publicGraphqlReady) return false;

      const urlState = urlStatusMap[listing.slug];
      if (urlState === "unrendered") return false;
      if (urlState === "verified") return true;

      const matchesLocal = localSubmissions.some((entry) =>
        doesWpListingMatchPending(listing, entry)
      );
      if (matchesLocal) return false;

      const createdMs = new Date(listing.date).getTime();
      if (
        Number.isFinite(createdMs) &&
        initialFetchedAt - createdMs < RECENT_LISTING_WINDOW_MS
      ) {
        return false;
      }

      return true;
    },
    [urlStatusMap, localSubmissions, initialFetchedAt]
  );

  const verifySingleListing = useCallback(
    async (listing, forceRevalidate = false) => {
      const slug = listing?.slug;
      if (!slug || checkingSlugsRef.current.has(slug)) return;
      checkingSlugsRef.current.add(slug);

      try {
        if (forceRevalidate) {
          await revalidateListingIfPublic(slug);
        }

        let isRendered = await verifyListingUrlRenders(slug, locale);
        if (!isRendered && !forceRevalidate) {
          const reval = await revalidateListingIfPublic(slug);
          if (reval?.publicReady) {
            isRendered = await verifyListingUrlRenders(slug, locale);
          }
        }

        setUrlStatusMap((prev) => ({
          ...prev,
          [slug]: isRendered ? "verified" : "unrendered",
        }));

        if (isRendered) {
          const remaining = removePendingListingSubmission((entry) =>
            doesWpListingMatchPending(listing, entry)
          );
          setLocalSubmissions(remaining);
        }
      } finally {
        checkingSlugsRef.current.delete(slug);
      }
    },
    [locale]
  );

  // Verify visible published listings on mount / page change
  useEffect(() => {
    paginatedListings.forEach((listing) => {
      if (
        (listing.status || "").toLowerCase() === "publish" &&
        listing.slug &&
        listing.publicGraphqlReady &&
        urlStatusMapRef.current[listing.slug] !== "verified"
      ) {
        verifySingleListing(listing, false);
      }
    });
  }, [paginatedListings, verifySingleListing]);

  const hasAnyPending = useMemo(() => {
    if (unmatchedLocalItems.length > 0) return true;
    return wpListings.some((item) => !isListingLive(item));
  }, [unmatchedLocalItems.length, wpListings, isListingLive]);

  const pollPendingListings = useCallback(async () => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }

    const snap = await getMyListingsWithPublicStatus();
    if (!snap?.success) return;

    setWpListings(snap.listings);

    for (const listing of snap.listings) {
      if (
        (listing.status || "").toLowerCase() === "publish" &&
        listing.slug &&
        listing.publicGraphqlReady &&
        urlStatusMapRef.current[listing.slug] !== "verified"
      ) {
        const shouldRevalidate =
          urlStatusMapRef.current[listing.slug] === "unrendered";
        await verifySingleListing(listing, shouldRevalidate);
      }
    }
  }, [verifySingleListing]);

  useEffect(() => {
    if (!hasAnyPending) return undefined;

    const intervalId = setInterval(() => {
      pollPendingListings();
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        pollPendingListings();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [hasAnyPending, pollPendingListings]);

  if (mergedListings.length === 0) {
    return (
      <div className={`blank-state ${styles["dashboard-listings__empty-state"]}`}>
        <p className={styles["dashboard-listings__empty-text"]}>
          You haven&apos;t posted any listings yet.
        </p>
        <Link
          href={getLocalizedUrl("/submit-listing", locale)}
          className={styles["dashboard-listings__empty-link"]}
        >
          Create your first listing now
        </Link>
      </div>
    );
  }

  return (
    <>
      <DashboardSortDropdown />
      <div className={`listings-grid ${styles["dashboard-listings__grid"]}`}>
        {paginatedListings.map((listing) => {
          const isLive = isListingLive(listing);
          const itemKey = listing.databaseId ?? listing.id;

          return (
            <div
              key={itemKey}
              className={`listing-item ${styles["dashboard-listings__card"]}`}
            >
              <div>
                <h3 className={styles["dashboard-listings__card-title"]}>
                  {listing.title}
                </h3>
                {isLive ? (
                  <p className={styles["dashboard-listings__card-date"]}>
                    <span
                      className={`${styles["dashboard-listings__status-dot"]} ${styles["dashboard-listings__status-dot--published"]}`}
                      aria-hidden="true"
                    />
                    <span suppressHydrationWarning>
                      Published on {new Date(listing.date).toLocaleDateString()}
                    </span>
                  </p>
                ) : (
                  <p
                    className={styles["dashboard-listings__card-date"]}
                    role="status"
                  >
                    <span
                      className={`${styles["dashboard-listings__status-dot"]} ${styles["dashboard-listings__status-dot--pending"]}`}
                      aria-hidden="true"
                    />
                    <span>Pending</span>
                  </p>
                )}
              </div>

              <div className={styles["dashboard-listings__card-actions"]}>
                {isLive ? (
                  <Link
                    href={getLocalizedUrl(`/listing/${listing.slug}`, locale)}
                    className={styles["dashboard-listings__action-view"]}
                  >
                    View
                  </Link>
                ) : (
                  <span
                    className={styles["dashboard-listings__action-view--disabled"]}
                    aria-disabled="true"
                    title="Listing link will activate once published"
                  >
                    View
                  </span>
                )}

                {Boolean(listing.databaseId) && (
                  <>
                    <span className={styles["dashboard-listings__action-divider1"]}>
                      |
                    </span>
                    <Link
                      href={getLocalizedUrl(
                        `/dashboard/listings/edit/${listing.databaseId}`,
                        locale
                      )}
                      className={styles["dashboard-listings__action-edit"]}
                    >
                      Edit
                    </Link>
                    <span className={styles["dashboard-listings__action-divider2"]}>
                      |
                    </span>
                    <DeleteListingButton
                      listingId={listing.databaseId}
                      className="btn-delete"
                    />
                  </>
                )}
              </div>
            </div>
          );
        })}
        <Pagination
          totalItems={mergedListings.length}
          itemsPerPage={itemsPerPage}
        />
      </div>
    </>
  );
}

MyListingsClient.propTypes = {
  initialListings: PropTypes.arrayOf(
    PropTypes.shape({
      databaseId: PropTypes.number,
      id: PropTypes.string,
      title: PropTypes.string,
      slug: PropTypes.string,
      date: PropTypes.string,
      status: PropTypes.string,
      publicGraphqlReady: PropTypes.bool,
    })
  ).isRequired,
  initialFetchedAt: PropTypes.number.isRequired,
  locale: PropTypes.string,
  page: PropTypes.number,
  sort: PropTypes.string,
  itemsPerPage: PropTypes.number,
};
