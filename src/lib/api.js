// lib/api.js

const CORE_LISTING_FIELDS = `
  id
  databaseId
  title
  date
  slug
  content
  featuredImage { node { sourceUrl altText } }
  listingdata {
    addressStreet addressCity phoneNumber priceRange
    hoursMonday hoursTuesday hoursWednesday hoursThursday hoursFriday hoursSaturday hoursSunday
  }
  directoryTypes { nodes { name slug description } }
  ccrlistingcategories { nodes { name slug description } }
  reviews { nodes { reviewFields { starRating } } }
  author { 
    node { 
      name 
      userData { isFeaturedUser } 
      customAvatar { customAvatar { node { sourceUrl } } } 
      avatar { url } 
    } 
  }
`;

async function safeJsonParse(res) {
  if (!res.ok) {
    console.error(`HTTP Error: status ${res.status}`);
    return null;
  }
  const contentType = res.headers.get("content-type");
  if (!contentType?.includes("application/json")) {
    console.error(`Unexpected content-type: ${contentType}`);
    return null;
  }
  try {
    return await res.json();
  } catch (error) { console.error("API Error:", error);
    console.error("JSON parsing failed:", error);
    return null;
  }
}

export async function getListingBySlug(slug) {
  const query = `
    query GetListingBySlug($id: ID!) {
      ccrlisting(id: $id, idType: SLUG) {
        id
        databaseId
        title
        content
        
        featuredImage {
          node {
            sourceUrl
            altText
            mediaDetails {
              width
              height
            }
          }
        }

        attachedMedia(first: 10) {
          nodes {
            sourceUrl
          }
        }

        seo {
          title
          metaDesc
          opengraphImage {
            sourceUrl
          }
        }
        
        directoryTypes {
          nodes {
            name
            slug
          }
        }
        ccrlistingcategories {
          nodes {
            name
            slug
          }
        }
        
        listingdata {
          addressStreet
          addressCity
          addressState
          addressZipCode
          phoneNumber
          businessEmail
          websiteUrl
          socialUrl
          priceRange
          
          hoursMonday
          hoursTuesday
          hoursWednesday
          hoursThursday
          hoursFriday
          hoursSaturday
          hoursSunday
          
          videoUrl
        }

        author {
          node {
            databaseId
            userData {
              isTeamMember
            }
          }
        }

        reviews(first: 100) {
          nodes {
            databaseId
            date
            title
            content
            reviewFields {
              starRating
            }
            author {
              node {
                name
                avatar {
                  url
                }
              }
            }
          }
        }
      }
    }
  `;

  try {
    const res = await fetch(process.env.NEXT_PUBLIC_WORDPRESS_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "CCR-NextJS-Frontend/1.0",
      },
      body: JSON.stringify({
        query,
        variables: { id: slug },
      }),
      next: { revalidate: 60 },
    });

    const json = await safeJsonParse(res);
    if (!json) return null;

    if (json.errors) {
      console.error("GraphQL API Errors (getListingBySlug):", json.errors);
      throw new Error("Failed to fetch listing data from GraphQL");
    }

    return json.data?.ccrlisting;
  } catch (error) { console.error("API Error:", error);
    console.error("Network or Fetch Error:", error);
    return null;
  }
}

export async function getListings(categorySlug = null) {
  const query = categorySlug
    ? `query GetListingsWithCategory($categorySlug: [String]) {
        ccrlistings(first: 1000, where: { 
          taxQuery: {
            taxArray: [
              { taxonomy: CCRLISTINGCATEGORY, field: SLUG, terms: $categorySlug }
            ]
          }
        }) {
          nodes {
            ${CORE_LISTING_FIELDS}
          }
        }
      }`
    : `query GetListingsAll {
        ccrlistings(first: 1000) {
          nodes {
            ${CORE_LISTING_FIELDS}
          }
        }
      }`;

  try {
    const res = await fetch(process.env.NEXT_PUBLIC_WORDPRESS_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "CCR-NextJS-Frontend/1.0",
      },
      body: JSON.stringify({
        query,
        variables: categorySlug ? { categorySlug: [categorySlug] } : {},
      }),
      next: { revalidate: 60 },
    });

    const json = await safeJsonParse(res);
    if (!json) return [];

    if (json.errors) {
      console.error("GraphQL API Errors (getListings):", json.errors);
      return [];
    }

    return json.data?.ccrlistings?.nodes || [];
  } catch (error) { console.error("API Error:", error);
    console.error("Fetch Error:", error);
    return [];
  }
}

export async function getListingsByCategory(categorySlug, directoryType = null) {
  const query = `
    query GetListingsByCategory($categorySlug: [String], $directoryType: [String]) {
      ccrlistings(first: 1000, where: { 
        taxQuery: {
          relation: AND,
          taxArray: [
            { taxonomy: DIRECTORYTYPE, field: SLUG, terms: $directoryType },
            { taxonomy: CCRLISTINGCATEGORY, field: SLUG, terms: $categorySlug }
          ]
        }
      }) {
        nodes {
          ${CORE_LISTING_FIELDS}
        }
      }
    }
  `;
  const variables = { categorySlug: [categorySlug], directoryType: directoryType ? [directoryType] : null };
  try {
    const res = await fetch(process.env.NEXT_PUBLIC_WORDPRESS_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json", "User-Agent": "CCR-NextJS-Frontend/1.0" },
      body: JSON.stringify({ query, variables }),
      next: { revalidate: 60 },
    });
    const json = await safeJsonParse(res);
    return json?.data?.ccrlistings?.nodes || [];
  } catch (error) { console.error("API Error:", error);
    return [];
  }
}

export async function getListingsByDirectoryType(directoryTypeSlug) {
  const query = `
    query GetListingsByDirectoryType($directoryType: [String]) {
      ccrlistings(first: 1000, where: { 
        taxQuery: {
          taxArray: [{ taxonomy: DIRECTORYTYPE, field: SLUG, terms: $directoryType }]
        }
      }) {
        nodes {
          ${CORE_LISTING_FIELDS}
        }
      }
    }
  `;
  try {
    const res = await fetch(process.env.NEXT_PUBLIC_WORDPRESS_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json", "User-Agent": "CCR-NextJS-Frontend/1.0" },
      body: JSON.stringify({ query, variables: { directoryType: [directoryTypeSlug] } }),
      next: { revalidate: 60 },
    });
    const json = await safeJsonParse(res);
    return json?.data?.ccrlistings?.nodes || [];
  } catch (error) { console.error("API Error:", error);
    return [];
  }
}

export async function updateUserFavorites(userId, favoriteIdsArray, authToken) {
  const mutation = `
    mutation UpdateUserFavorites($id: ID!, $favorites: [Int]) {
      updateUser(input: {
        id: $id, 
        favorite_listing: $favorites
      }) {
        user {
          id
          databaseId
          favorite_listing {
            nodes {
              databaseId
            }
          }
        }
      }
    }
  `;

  const variables = {
    id: userId,
    favorites: favoriteIdsArray,
  };

  try {
    const res = await fetch(process.env.NEXT_PUBLIC_WORDPRESS_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        Authorization: `Bearer ${authToken}`,
        "User-Agent": "CCR-NextJS-Frontend/1.0",
      },
      body: JSON.stringify({ query: mutation, variables }),
    });

    const json = await safeJsonParse(res);
    if (!json) return null;

    if (json.errors) {
      console.error("GraphQL Errors:", json.errors);
      throw new Error("Failed to update favorites");
    }
    return json.data?.updateUser?.user;
  } catch (error) { console.error("API Error:", error);
    console.error("Error updating favorites:", error);
    return null;
  }
}

/**
 * Server-Side Heuristic Spam Filter
 * Validates incoming form submissions against known automated bot patterns.
 * SonarQube-safe: no nested regex quantifiers.
 *
 * @param {Object} payload
 * @param {string} [payload.firstName]
 * @param {string} [payload.lastName]
 * @param {string} [payload.email]
 * @param {string} [payload.phone]
 * @param {string} [payload.message]
 * @param {string|any} [payload.honeypot]
 * @returns {boolean} True if the submission matches bot heuristics, false otherwise.
 */
export function isLikelyBotSubmission(payload = {}) {
  if (!payload || typeof payload !== "object") {
    return false;
  }

  const { firstName, lastName, email, phone, message } = payload;
  const honeypot = payload.honeypot !== undefined ? payload.honeypot : payload.companyFax;

  // 1. Return true if honeypot has any value.
  if (honeypot !== undefined && honeypot !== null && String(honeypot).trim() !== "") {
    return true;
  }

  // 2. Return true if the message string length is > 0, length is < 5, or if it does not contain a space " " (single-token gibberish).
  if (message !== undefined && message !== null) {
    const msg = typeof message === "string" ? message.trim() : String(message).trim();
    if (msg.length > 0 && (msg.length < 5 || !msg.includes(" "))) {
      return true;
    }
  }

  // 3. Return true if firstName, lastName, or message matches /[bcdfghjklmnpqrstvwxz]{5}/i (5+ consecutive consonants).
  const CONSONANT_5_REGEX = /[bcdfghjklmnpqrstvwxz]{5}/i;
  if (
    (firstName && CONSONANT_5_REGEX.test(String(firstName))) ||
    (lastName && CONSONANT_5_REGEX.test(String(lastName))) ||
    (message && CONSONANT_5_REGEX.test(String(message)))
  ) {
    return true;
  }

  // 4. Return true if the email string contains exactly @gmail.com and the local part (before the @) contains 4 or more periods (.).
  if (email !== undefined && email !== null) {
    const emailStr = String(email).trim().toLowerCase();
    const atIndex = emailStr.lastIndexOf("@");
    if (atIndex !== -1) {
      const localPart = emailStr.slice(0, atIndex);
      const domain = emailStr.slice(atIndex + 1);
      if (domain === "gmail.com") {
        const periodCount = localPart.split(".").length - 1;
        if (periodCount >= 4) {
          return true;
        }
      }
    }
  }

  // 5. Return true if phone strips down to exactly 10 digits and the first digit is 0 or 1, or if the second digit is 9 (e.g., area codes 997, 292).
  if (phone !== undefined && phone !== null) {
    const digits = String(phone).replace(/\D/g, "");
    if (digits.length === 10) {
      const firstDigit = digits[0];
      const secondDigit = digits[1];
      if (firstDigit === "0" || firstDigit === "1" || secondDigit === "9") {
        return true;
      }
    }
  }

  // 6. Return false if none of these conditions are met.
  return false;
}
