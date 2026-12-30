import categoriesData from "./categories-data.json";

export const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://capecoralreviewed.com";

// Dynamically generate directory types from navigation data
export const DIRECTORY_TYPES = categoriesData.map((cat) => ({
  name: cat.title,
  slug: cat.slug,
}));

// Dynamically flatten the navigation data into the ALL_CATEGORIES array shape
export const ALL_CATEGORIES = categoriesData.flatMap((cat) => {
  const parent = {
    name: cat.title,
    slug: cat.slug,
    directoryType: cat.slug,
    isParent: true,
  };
  
  const children = cat.subs.map((sub) => ({
    name: sub.name,
    slug: sub.slug,
    parentSlug: cat.slug,
  }));
  
  return [parent, ...children];
});

export function getLocalizedUrl(path, locale) {
  if (locale === 'es') {
    if (path.startsWith('/es/') || path === '/es') return path;
    return `/es${path.startsWith('/') ? '' : '/'}${path}`;
  }
  return path;
}

export function getCategoryRoute(categoryOrSlug, explicitParentSlug = null) {
  if (!categoryOrSlug) return "/directory";

  const rawSlug =
    typeof categoryOrSlug === "string" ? categoryOrSlug : categoryOrSlug?.slug;
  if (!rawSlug || rawSlug === "all") return "/directory";

  const cleanSlug = rawSlug.replace(/-(en|es)$/, "");

  const rawParentSlug =
    explicitParentSlug ||
    (typeof categoryOrSlug === "object"
      ? categoryOrSlug?.parent?.node?.slug || categoryOrSlug?.parentSlug
      : null);
  const cleanParentSlug = rawParentSlug
    ? rawParentSlug.replace(/-(en|es)$/, "")
    : null;

  // 1. Check local ALL_CATEGORIES match
  const matched = ALL_CATEGORIES.find(
    (c) => c.slug === cleanSlug || c.slug === rawSlug,
  );

  if (matched) {
    if (matched.isParent || matched.directoryType === matched.slug) {
      return `/directory/${matched.slug}`;
    }
    if (matched.parentSlug) {
      return `/directory/${matched.parentSlug}/${matched.slug}`;
    }
  }

  // 2. If parent was provided (e.g. from GraphQL parent node or argument)
  if (cleanParentSlug) {
    return `/directory/${cleanParentSlug}/${cleanSlug}`;
  }

  // 3. Check if cleanSlug is a parent directory type
  const isParentType = DIRECTORY_TYPES.some(
    (dt) => dt.slug === cleanSlug || dt.slug === rawSlug,
  );
  if (isParentType) {
    return `/directory/${cleanSlug}`;
  }

  return "/directory";
}

export function resolveDirectoryTypeSlug(rawDirectoryType, categorySlugs = []) {
  const validSlugs = new Set(DIRECTORY_TYPES.map((dt) => dt.slug));

  if (typeof rawDirectoryType === "string" && rawDirectoryType.trim()) {
    const normalized = rawDirectoryType.trim().toLowerCase();
    if (validSlugs.has(normalized)) {
      return normalized;
    }

    const stripped = normalized
      .replace(/-(en|es)$/, "")
      .replace(/-\d+$/, "");
    if (validSlugs.has(stripped)) {
      return stripped;
    }

    const byName = DIRECTORY_TYPES.find(
      (dt) => dt.name.toLowerCase() === normalized,
    );
    if (byName) {
      return byName.slug;
    }
  }

  if (Array.isArray(categorySlugs) && categorySlugs.length > 0) {
    for (const slug of categorySlugs) {
      const cleanSlug =
        typeof slug === "string" ? slug.trim().toLowerCase() : "";
      if (!cleanSlug) continue;
      const matched = ALL_CATEGORIES.find(
        (cat) => !cat.isParent && cat.slug === cleanSlug,
      );
      if (matched?.parentSlug && validSlugs.has(matched.parentSlug)) {
        return matched.parentSlug;
      }
    }
  }

  return "";
}

export function getCategoriesForDirectoryType(
  directoryTypeSlug,
  categorySlugs = [],
) {
  if (!directoryTypeSlug || !Array.isArray(categorySlugs)) {
    return [];
  }

  const allowed = new Set(
    ALL_CATEGORIES.filter(
      (cat) => !cat.isParent && cat.parentSlug === directoryTypeSlug,
    ).map((cat) => cat.slug),
  );

  const seen = new Set();
  const result = [];
  for (const raw of categorySlugs) {
    const slug = typeof raw === "string" ? raw.trim() : "";
    if (!slug || seen.has(slug) || !allowed.has(slug)) continue;
    seen.add(slug);
    result.push(slug);
  }
  return result;
}

export function getDirectoryTypeName(slug) {
  if (!slug) return "";
  const match = DIRECTORY_TYPES.find((dt) => dt.slug === slug);
  return match?.name || slug;
}

export function getCategoryName(slug) {
  if (!slug) return "";
  const match = ALL_CATEGORIES.find((cat) => cat.slug === slug);
  return match?.name || slug;
}
