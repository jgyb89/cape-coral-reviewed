const PENDING_SUBMISSIONS_KEY = "ccr_pending_listing_submissions";
const PENDING_SUBMISSION_TTL_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Normalizes a listing title for resilient matching between local pending entries and WP posts.
 */
export function normalizeListingTitle(title) {
  return (title || "").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Generates an expected WordPress slug from a listing title.
 */
export function slugifyListingTitle(title) {
  return (title || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Reads active (non-expired) pending listing submissions from localStorage.
 */
export function getPendingListingSubmissions() {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(PENDING_SUBMISSIONS_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const now = Date.now();
    const valid = parsed.filter((entry) => {
      if (!entry || !entry.submittedAt) return false;
      const submittedMs = new Date(entry.submittedAt).getTime();
      return Number.isFinite(submittedMs) && now - submittedMs <= PENDING_SUBMISSION_TTL_MS;
    });

    if (valid.length !== parsed.length) {
      if (valid.length === 0) {
        window.localStorage.removeItem(PENDING_SUBMISSIONS_KEY);
      } else {
        window.localStorage.setItem(PENDING_SUBMISSIONS_KEY, JSON.stringify(valid));
      }
    }

    return valid;
  } catch (error) {
    console.error("Failed to read pending listing submissions:", error);
    return [];
  }
}

/**
 * Records a newly submitted listing title in localStorage so /dashboard/listings
 * shows it immediately as Pending before Gravity Forms finishes creating the WP post.
 */
export function recordPendingListingSubmission(title) {
  if (typeof window === "undefined" || !title?.trim()) {
    return;
  }

  try {
    const trimmedTitle = title.trim();
    const normalizedTitle = normalizeListingTitle(trimmedTitle);
    const existing = getPendingListingSubmissions().filter(
      (entry) => entry.normalizedTitle !== normalizedTitle
    );

    const nextEntry = {
      id: `pending-${Date.now()}`,
      title: trimmedTitle,
      normalizedTitle,
      expectedSlug: slugifyListingTitle(trimmedTitle),
      submittedAt: new Date().toISOString(),
    };

    window.localStorage.setItem(
      PENDING_SUBMISSIONS_KEY,
      JSON.stringify([nextEntry, ...existing])
    );
  } catch (error) {
    console.error("Failed to record pending listing submission:", error);
  }
}

/**
 * Removes matching pending submissions from localStorage and returns remaining entries.
 */
export function removePendingListingSubmission(predicate) {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const current = getPendingListingSubmissions();
    const remaining = current.filter((entry) => !predicate(entry));

    if (remaining.length === 0) {
      window.localStorage.removeItem(PENDING_SUBMISSIONS_KEY);
    } else {
      window.localStorage.setItem(PENDING_SUBMISSIONS_KEY, JSON.stringify(remaining));
    }

    return remaining;
  } catch (error) {
    console.error("Failed to remove pending listing submission:", error);
    return [];
  }
}

/**
 * Checks whether a WordPress listing node corresponds to a locally tracked pending submission.
 */
export function doesWpListingMatchPending(wpListing, pendingEntry) {
  if (!wpListing || !pendingEntry) return false;

  if (normalizeListingTitle(wpListing.title) === pendingEntry.normalizedTitle) {
    return true;
  }

  const wpSlug = wpListing.slug || "";
  const expectedSlug = pendingEntry.expectedSlug || "";
  if (
    wpSlug &&
    expectedSlug &&
    (wpSlug === expectedSlug || wpSlug.startsWith(`${expectedSlug}-`))
  ) {
    return true;
  }

  return false;
}
