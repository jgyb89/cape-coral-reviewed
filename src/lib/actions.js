// src/lib/actions.js
"use server";

import { isRedirectError } from "next/dist/client/components/redirect-error";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { loginUser, getViewer } from "./auth";
import {
  resolveDirectoryTypeSlug,
  getCategoriesForDirectoryType,
} from "./constants";

const GRAPHQL_URL = process.env.NEXT_PUBLIC_WORDPRESS_API_URL;

/**
 * Global helper to cleanly execute authenticated GraphQL mutations.
 */
export async function fetchGraphQL(query, variables = {}, requireAuth = true) {
  const headers = {
    "Content-Type": "application/json",
    "User-Agent": "CCR-NextJS-Frontend/1.0",
  };

  if (requireAuth) {
    const token = (await cookies()).get("authToken")?.value;
    if (!token) throw new Error("Not authenticated");
    headers["Authorization"] = `Bearer ${token}`;
  }

  let json;
  let shouldRedirect = false;
  
  try {
    const res = await fetch(GRAPHQL_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ query, variables }),
    });

    if (!res.ok) {
      console.error(`HTTP Error inside fetchGraphQL: status ${res.status}`);
      return { errors: [{ message: `HTTP Error: ${res.status}` }] };
    }
    const contentType = res.headers.get("content-type");
    if (!contentType?.includes("application/json")) {
      console.error("Unexpected content-type inside fetchGraphQL");
      return { errors: [{ message: "Invalid JSON response" }] };
    }
    json = await res.json();
    shouldRedirect = await handleGraphQLError(json);
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("GraphQL fetch failed inside fetchGraphQL");
    return { errors: [{ message: error.message }] };
  }

  if (shouldRedirect) {
    redirect("/login");
  }

  return json;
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
export async function isLikelyBotSubmission(payload = {}) {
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

/**
 * Global helper to handle Gravity Forms submissions.
 */
async function submitGravityForm(formId, fieldValues, requireAuth = false) {
  if (typeof formId === "object" && formId !== null && (await isLikelyBotSubmission(formId))) {
    return { success: true, message: "Thanks for contacting us." };
  }
  if (typeof fieldValues === "object" && fieldValues !== null && !Array.isArray(fieldValues) && (await isLikelyBotSubmission(fieldValues))) {
    return { success: true, message: "Thanks for contacting us." };
  }

  const mutation = `
    mutation SubmitGfForm($input: SubmitGfFormInput!) {
      submitGfForm(input: $input) {
        confirmation { message }
        errors { id message }
      }
    }
  `;

  const json = await fetchGraphQL(
    mutation,
    { input: { id: formId, fieldValues } },
    requireAuth,
  );

  if (json?.errors?.length > 0) {
    throw new Error(json.errors[0].message);
  }
  if (!json?.data?.submitGfForm) {
    throw new Error("Form submission failed. Please try again.");
  }
  if (json.data.submitGfForm.errors?.length > 0) {
    throw new Error(json.data.submitGfForm.errors[0].message);
  }
  return { success: true };
}

/**
 * Generic helper / action to handle Gravity Forms submissions with bot protection.
 */
export async function submitGfForm(formId, fieldValues, requireAuth = false) {
  if (typeof formId === "object" && formId !== null) {
    if (await isLikelyBotSubmission(formId)) {
      return { success: true, message: "Thanks for contacting us." };
    }
    const { id, fieldValues: fv, requireAuth: ra } = formId;
    return submitGravityForm(id, fv, ra);
  }

  if (fieldValues && typeof fieldValues === "object" && !Array.isArray(fieldValues)) {
    if (await isLikelyBotSubmission(fieldValues)) {
      return { success: true, message: "Thanks for contacting us." };
    }
  }

  return submitGravityForm(formId, fieldValues, requireAuth);
}

/**
 * Server Action to handle user login.
 */
export async function handleLogin(username, password) {
  try {
    const user = await loginUser(username, password);
    return { success: true, user };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { success: false, error: error.message };
  }
}

/**
 * Helper to handle GraphQL errors and detect token expiration.
 */
async function handleGraphQLError(json) {
  if (json.errors) {
    const isTokenError = json.errors.some(
      (e) =>
        e.extensions?.debugMessage === "Expired token" ||
        e.message?.includes("Expired token") ||
        e.message?.includes("jwt_auth_invalid_token") ||
        e.message?.includes("invalid_token"),
    );

    if (isTokenError) {
      const cookieStore = await cookies();
      cookieStore.set("authToken", "", { maxAge: 0, path: "/" });
      cookieStore.set("hasSession", "", { maxAge: 0, path: "/" });
      return true;
    }

    throw new Error(json.errors[0].message);
  }
  return false;
}

/**
 * Server Action to update the user's profile.
 */
export async function updateUserProfile(formData) {
  const viewer = await getViewer();
  if (!viewer?.id) redirect("/login");

  try {
    const mutation = `
      mutation UpdateUserProfile($input: UpdateUserInput!) {
        updateUser(input: $input) {
          user {
            id firstName lastName
            customAvatar { customAvatar { node { sourceUrl } } }
            userData { phoneNumber websiteUrl emailVisibility }
          }
        }
      }
    `;

    const json = await fetchGraphQL(
      mutation,
      {
        input: {
          id: viewer.id,
          firstName: formData.firstName,
          lastName: formData.lastName,
          phoneNumber: formData.phoneNumber,
          websiteUrl: formData.websiteUrl,
          emailVisibility: formData.emailVisibility,
          ...(formData.avatarId && {
            customAvatar: Number.parseInt(formData.avatarId),
          }),
        },
      },
      true,
    );

    revalidatePath("/dashboard", "layout");
    return { success: true, user: json.data.updateUser.user };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Update Profile Error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Server Action to delete a user's review.
 */
export async function deleteUserReview(reviewId) {
  const mutation = `
    mutation DeleteReview($id: ID!) {
      deleteCcrreview(input: { id: $id }) { deletedId }
    }
  `;
  try {
    await fetchGraphQL(mutation, { id: reviewId }, true);
    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Delete Review Error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Server Action to remove a listing from user's favorites.
 */
export async function removeFavoriteListing(listingId) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  try {
    const currentFavorites =
      viewer.userData?.favoriteListings?.nodes.map((n) => n.databaseId) || [];
    const updatedFavorites = currentFavorites.filter(
      (id) => id.toString() !== listingId.toString(),
    );

    const mutation = `
      mutation UpdateUserFavorites($userId: ID!, $favorites: [Int]) {
        updateUser(input: { id: $userId, favoriteListings: $favorites }) {
          user { databaseId }
        }
      }
    `;

    await fetchGraphQL(
      mutation,
      { userId: viewer.id, favorites: updatedFavorites },
      true,
    );
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Remove Favorite Error:", error);
    return { success: false, error: error.message };
  }
}

export async function toggleFavoriteListing(listingId) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  try {
    const currentFavorites =
      viewer.userData?.favoriteListings?.nodes?.map((n) => n.databaseId) || [];
    const listingDbId = Number.parseInt(listingId, 10);

    let updatedFavorites;
    if (currentFavorites.includes(listingDbId)) {
      updatedFavorites = currentFavorites.filter((id) => id !== listingDbId);
    } else {
      updatedFavorites = [...currentFavorites, listingDbId];
    }

    const mutation = `
      mutation UpdateUserFavorites($userId: ID!, $favorites: [Int]) {
        updateUser(input: { id: $userId, favoriteListings: $favorites }) {
          user { databaseId }
        }
      }
    `;

    await fetchGraphQL(
      mutation,
      { userId: viewer.id, favorites: updatedFavorites },
      true,
    );
    revalidatePath("/directory");
    revalidatePath("/dashboard/favorites");
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Toggle Favorite Error:", error);
    return {
      success: false,
      error: error.message || "Network error occurred.",
    };
  }
}

/**
 * Server Action to submit a user review.
 */
export async function submitUserReview(formData) {
  const mutation = `
    mutation CreateReview($input: CreateCcrreviewInput!) {
      createCcrreview(input: $input) {
        ccrreview {
          databaseId title content
          reviewFields { starRating }
        }
      }
    }
  `;

  try {
    await fetchGraphQL(
      mutation,
      {
        input: {
          title: formData.title || `Review for Listing #${formData.listingId}`,
          content: formData.content,
          starRating: String(formData.rating),
          relatedListing: [Number.parseInt(formData.listingId, 10)],
          status: "PUBLISH",
        },
      },
      true,
    );

    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Submit Review Action Error:", error);
    return {
      success: false,
      message:
        error.message || "Network error occurred while submitting review.",
    };
  }
}

/**
 * Server Action to fetch a listing for editing.
 */
export async function getListingForEdit(databaseId) {
  const query = `
    query GetListingForEdit($id: ID!) {
      ccrlisting(id: $id, idType: DATABASE_ID) {
        databaseId title content
        featuredImage { node { databaseId sourceUrl } }
        attachedMedia { nodes { databaseId sourceUrl } }
        author { node { databaseId } }
        listingdata {
          addressStreet addressCity addressState addressZipCode
          phoneNumber businessEmail websiteUrl videoUrl socialUrl
          hoursMonday hoursTuesday hoursWednesday hoursThursday
          hoursFriday hoursSaturday hoursSunday
        }
        directoryTypes { nodes { slug } }
        ccrlistingcategories { nodes { slug } }
      }
    }
  `;

  try {
    const json = await fetchGraphQL(query, { id: databaseId }, true);
    return json.data?.ccrlisting || null;
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Get Listing For Edit Error:", error);
    return null;
  }
}

/**
 * Helper to map payload to ACF format.
 */
function mapPayloadToAcf(payload) {
  const ld = payload.listingdata || {};
  return {
    address_street: payload.addressStreet || ld.addressStreet || "",
    address_city: payload.addressCity || ld.addressCity || "",
    address_state: payload.addressState || ld.addressState || "",
    address_zip_code: payload.addressZipCode || ld.addressZipCode || "",
    phone_number: payload.phoneNumber || ld.phoneNumber || "",
    business_email: payload.businessEmail || ld.businessEmail || "",
    website_url: payload.websiteUrl || ld.websiteUrl || "",
    video_url: payload.videoUrl || ld.videoUrl || "",
    social_url: ld.socialUrl || payload.socialUrl || "",
    hours_monday: ld.hoursMonday || payload.hoursMonday || "",
    hours_tuesday: ld.hoursTuesday || payload.hoursTuesday || "",
    hours_wednesday: ld.hoursWednesday || payload.hoursWednesday || "",
    hours_thursday: ld.hoursThursday || payload.hoursThursday || "",
    hours_friday: ld.hoursFriday || payload.hoursFriday || "",
    hours_saturday: ld.hoursSaturday || payload.hoursSaturday || "",
    hours_sunday: ld.hoursSunday || payload.hoursSunday || "",
    directoryTypes: payload.selectedDirectoryType ? [payload.selectedDirectoryType] : [],
    ccrlistingcategories: payload.selectedCategories || payload.categories || [],
  };
}

/**
 * Server Action to update an existing user listing.
 */
export async function updateUserListing(databaseId, payload) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  try {
    const listing = await getListingForEdit(databaseId);
    if (!listing || listing.author?.node?.databaseId !== viewer.databaseId) {
      throw new Error("You do not have permission to edit this listing.");
    }

    const mutation = `
      mutation UpdateUserListing($input: UpdateCcrlistingInput!) {
        updateCcrlisting(input: $input) {
          ccrlisting {
            databaseId
            directoryTypes { nodes { slug } }
            ccrlistingcategories { nodes { slug } }
          }
        }
      }
    `;

    const normalizedDirectoryType = resolveDirectoryTypeSlug(
      payload.selectedDirectoryType,
      payload.selectedCategories,
    );
    const acfData = mapPayloadToAcf({
      ...payload,
      selectedDirectoryType: normalizedDirectoryType,
    });

    const updateJson = await fetchGraphQL(
      mutation,
      {
        input: {
          id: databaseId,
          title: payload.title,
          content: payload.content,
          featuredImageId: payload.featuredImageId,
          listingDataJson: JSON.stringify(acfData),
          directoryTypes: normalizedDirectoryType
            ? {
                append: false,
                nodes: [{ slug: normalizedDirectoryType }],
              }
            : { append: false, nodes: [] },
          ccrlistingcategories:
            payload.selectedCategories?.length > 0
              ? {
                  append: false,
                  nodes: payload.selectedCategories.map((slug) => ({ slug })),
                }
              : { append: false, nodes: [] },
        },
      },
      true,
    );

    if (updateJson?.errors?.length > 0) {
      throw new Error(updateJson.errors[0].message);
    }

    revalidatePath("/dashboard/listings");
    revalidatePath("/directory", "layout");
    revalidatePath("/dashboard/listings");
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { success: false, error: error.message };
  }
}

/**
 * Server Action to delete a user's listing.
 */
export async function deleteUserListing(listingId) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  try {
    const listing = await getListingForEdit(listingId);
    if (!listing || listing.author?.node?.databaseId !== viewer.databaseId) {
      throw new Error("You do not have permission to delete this listing.");
    }

    const mutation = `
      mutation DeleteUserListing($id: ID!) {
        deleteCcrlisting(input: { id: $id }) { deletedId }
      }
    `;

    await fetchGraphQL(mutation, { id: listingId }, true);

    revalidatePath("/dashboard/listings");
    revalidatePath("/directory", "layout");
    revalidatePath("/dashboard/listings");
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Delete Listing Error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Server Action to update an existing user review.
 */
export async function updateUserReview(reviewId, formData) {
  const mutation = `
    mutation UpdateReview($input: UpdateCcrreviewInput!) {
      updateCcrreview(input: $input) {
        ccrreview { id content reviewFields { starRating } }
      }
    }
  `;

  try {
    await fetchGraphQL(
      mutation,
      {
        input: {
          id: reviewId,
          starRating: String(formData.rating),
          content: formData.content,
        },
      },
      true,
    );

    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Update Review Error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Server Action to submit a bug report to Gravity Forms.
 */
export async function submitBugReport(formData) {
  try {
    await submitGravityForm(10, [
      { id: 1, value: formData.name },
      { id: 4, value: formData.pageUrl },
      { id: 3, value: formData.description },
    ]);
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Bug Report Submission Error:", error);
    return { success: false, message: error.message };
  }
}

/**
 * Best-effort post-submission taxonomy sync to correct Gravity Forms APC
 * mapping duplicate directoryTypes slugs (e.g. home-local-services-2 / food-drink-2)
 * or missing categories on newly created listings.
 */
async function syncSubmittedListingTaxonomies(
  businessName,
  canonicalDirectoryType,
  canonicalCategories,
) {
  const normalizeTitle = (value) =>
    (value || "").trim().toLowerCase().replace(/\s+/g, " ");

  const targetTitle = normalizeTitle(businessName);
  if (!targetTitle || !canonicalDirectoryType) return;

  const recentQuery = `
    query GetRecentSubmittedListing {
      viewer {
        ccrlistings(first: 5, where: { stati: [PUBLISH, PENDING, DRAFT], orderby: { field: DATE, order: DESC } }) {
          nodes {
            databaseId
            title
            directoryTypes { nodes { slug } }
            ccrlistingcategories { nodes { slug } }
          }
        }
      }
    }
  `;

  const recentJson = await fetchGraphQL(recentQuery, {}, true);
  const nodes = recentJson?.data?.viewer?.ccrlistings?.nodes || [];
  const matched = nodes.find((node) => normalizeTitle(node.title) === targetTitle);
  if (!matched?.databaseId) return;

  const existingDirSlugs = (matched.directoryTypes?.nodes || []).map((n) => n.slug);
  const existingCatSlugs = (matched.ccrlistingcategories?.nodes || []).map((n) => n.slug);

  const dirNeedsSync =
    existingDirSlugs.length !== 1 || existingDirSlugs[0] !== canonicalDirectoryType;
  const catsNeedSync =
    canonicalCategories.length > 0 &&
    canonicalCategories.some((slug) => !existingCatSlugs.includes(slug));

  if (!dirNeedsSync && !catsNeedSync) return;

  const updateMutation = `
    mutation SyncSubmittedListingTaxonomies($input: UpdateCcrlistingInput!) {
      updateCcrlisting(input: $input) {
        ccrlisting {
          databaseId
          directoryTypes { nodes { slug } }
          ccrlistingcategories { nodes { slug } }
        }
      }
    }
  `;

  const input = {
    id: matched.databaseId,
    directoryTypes: {
      append: false,
      nodes: [{ slug: canonicalDirectoryType }],
    },
    ...(canonicalCategories.length > 0
      ? {
          ccrlistingcategories: {
            append: false,
            nodes: canonicalCategories.map((slug) => ({ slug })),
          },
        }
      : {}),
  };

  const syncJson = await fetchGraphQL(updateMutation, { input }, true);
  if (syncJson?.errors?.length > 0) {
    console.error("Post-submit taxonomy sync error:", syncJson.errors[0].message);
  }
}

/**
 * Server Action to submit a new business listing to Gravity Forms (Form ID: 11).
 */
export async function submitListing(formData) {
  try {
    let rawCategories = [];
    if (Array.isArray(formData.categories)) {
      rawCategories = formData.categories;
    } else if (typeof formData.categories === "string") {
      rawCategories = formData.categories
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }

    const canonicalDirectoryType = resolveDirectoryTypeSlug(
      formData.directoryType,
      rawCategories,
    );
    const canonicalCategories = canonicalDirectoryType
      ? getCategoriesForDirectoryType(canonicalDirectoryType, rawCategories)
      : rawCategories;

    if (!canonicalDirectoryType) {
      return {
        success: false,
        message: "Please select a valid Directory Type.",
      };
    }

    await submitGravityForm(
      11,
      [
        { id: 1, value: formData.businessName },
        { id: 3, value: formData.city },
        { id: 4, value: formData.state },
        { id: 5, value: formData.zipCode },
        { id: 7, value: formData.priceRange || "" },
        { id: 8, value: formData.phoneNumber },
        { id: 9, value: formData.businessEmail },
        { id: 10, value: formData.websiteUrl },
        { id: 11, value: formData.videoUrl },
        { id: 12, value: formData.socialUrl },
        { id: 13, value: formData.hoursMonday },
        { id: 14, value: formData.hoursWednesday },
        { id: 15, value: formData.hoursTuesday },
        { id: 16, value: formData.hoursThursday },
        { id: 17, value: formData.hoursSaturday },
        { id: 18, value: formData.hoursFriday },
        { id: 19, value: formData.hoursSunday },
        { id: 20, value: formData.businessDescription },
        { id: 21, value: formData.streetAddress },
        { id: 22, value: canonicalDirectoryType },
        {
          id: 29,
          value: canonicalCategories.join(", "),
        },
        ...(formData.featuredImage
          ? [{ id: 27, value: formData.featuredImage }]
          : []),
        ...(formData.galleryImages
          ? [{ id: 28, value: formData.galleryImages }]
          : []),
      ],
      true,
    );

    try {
      await syncSubmittedListingTaxonomies(
        formData.businessName,
        canonicalDirectoryType,
        canonicalCategories,
      );
    } catch (syncError) {
      console.error("Post-submit taxonomy sync skipped:", syncError);
    }

    revalidatePath("/directory", "layout");
    revalidatePath("/dashboard/listings");
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Submit Listing Error:", error);
    return { success: false, message: error.message };
  }
}

/**
 * Server Action to handle business registration via Gravity Form ID: 7.
 */
export async function registerBusiness(fieldValues) {
  try {
    await submitGravityForm(7, fieldValues);
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Register Business Error:", error);
    return { success: false, message: error.message };
  }
}

/**
 * Helper: AI-Powered Image Moderation (Sightengine)
 */
async function moderateImage(file) {
  const sightengineUser = process.env.SIGHTENGINE_API_USER;
  const sightengineSecret = process.env.SIGHTENGINE_API_SECRET;

  if (!sightengineUser || !sightengineSecret) return;

  const moderationFormData = new FormData();
  moderationFormData.append("media", file);
  moderationFormData.append("models", "nudity-2.0,gore");
  moderationFormData.append("api_user", sightengineUser);
  moderationFormData.append("api_secret", sightengineSecret);

  try {
    const modRes = await fetch("https://api.sightengine.com/1.0/check.json", {
      method: "POST",
      headers: {
        "User-Agent": "CCR-NextJS-Frontend/1.0",
      },
      body: moderationFormData,
    });

    const modJson = await modRes.json();
    if (modJson.status === "success") {
      const nudity = modJson.nudity?.explicit ?? 0;
      const gore = modJson.gore?.prob ?? 0;
      if (nudity > 0.5 || gore > 0.5) {
        throw new Error(
          "Upload rejected: Image violates our safety guidelines.",
        );
      }
    }
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error.message.includes("safety guidelines")) throw error;
    console.error("Moderation API error:", error);
  }
}

/**
 * Helper: Server-Side Image Validation
 */
function validateImage(file) {
  const maxSize = 2 * 1024 * 1024; // 2MB
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

  if (file.size > maxSize) {
    throw new Error("File too large. Maximum size is 2MB.");
  }
  if (!allowedTypes.includes(file.type)) {
    throw new Error("Invalid file type. Only JPG, PNG, and WEBP are allowed.");
  }
}

/**
 * Server Action to upload raw image files directly to the WordPress REST API.
 */
export async function uploadWPImage(formData, postId = null) {
  const authToken = (await cookies()).get("authToken")?.value;
  if (!authToken)
    throw new Error("Unauthorized: Must be logged in to upload files.");

  const file = formData.get("file");
  if (!file) throw new Error("No file provided");

  await moderateImage(file);
  validateImage(file);

  const wpFormData = new FormData();
  wpFormData.append("file", file, file.name);
  if (postId) wpFormData.append("post", postId);

  const baseUrl = GRAPHQL_URL.replace("/graphql", "");
  const res = await fetch(`${baseUrl}/wp-json/wp/v2/media`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${authToken}`,
      "User-Agent": "CCR-NextJS-Frontend/1.0",
    },
    body: wpFormData,
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.message || "Image upload failed");
  return data.id;
}

/**
 * Server Action to delete an attachment from WordPress REST API.
 */
export async function deleteWPMedia(attachmentId) {
  const authToken = (await cookies()).get("authToken")?.value;
  if (!authToken)
    throw new Error("Unauthorized: Must be logged in to delete files.");

  const baseUrl = GRAPHQL_URL.replace("/graphql", "");
  const res = await fetch(
    `${baseUrl}/wp-json/wp/v2/media/${attachmentId}?force=true`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${authToken}`,
        "User-Agent": "CCR-NextJS-Frontend/1.0",
      },
    },
  );

  const data = await res.json();
  if (!res.ok) throw new Error(data.message || "Image deletion failed");
  return { success: true };
}

/**
 * Server Action to fetch blog posts from WordPress.
 */
export async function getBlogPosts() {
  const query = `
    query GetBlogPosts {
      posts(first: 100, where: { status: PUBLISH }) {
        nodes {
          databaseId title slug excerpt
          featuredImage { node { sourceUrl } }
          categories { nodes { name slug } }
        }
      }
    }
  `;

  try {
    const json = await fetchGraphQL(query, {}, false);
    return json.data?.posts?.nodes || [];
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Error fetching blog posts:", error);
    return [];
  }
}

/**
 * Server Action to fetch a single blog post by its slug from WordPress.
 */
export async function getBlogPostBySlug(slug) {
  const query = `
    query GetPostBySlug($id: ID!) {
      post(id: $id, idType: SLUG) {
        databaseId
        title content date
        featuredImage { node { sourceUrl altText } }
        categories { nodes { name } }
        seo { title metaDesc }
        comments(first: 100, where: { order: ASC }) {
          nodes {
            id
            content
            date
            author {
              node {
                name
                avatar { url }
              }
            }
          }
        }
      }
    }
  `;

  try {
    const json = await fetchGraphQL(query, { id: slug }, false);
    return json.data?.post || null;
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Error fetching blog post by slug:", error);
    return null;
  }
}

/**
 * Server Action to fetch recent listings for the blog sidebar.
 */
export async function getSidebarListings() {
  const query = `
    query GetSidebarListings {
      ccrlistings(first: 4, where: { orderby: { field: DATE, order: DESC } }) {
        nodes {
          databaseId title slug
          featuredImage { node { sourceUrl } }
          directoryTypes { nodes { name } }
          reviews { nodes { reviewFields { starRating } } }
        }
      }
    }
  `;

  try {
    const json = await fetchGraphQL(query, {}, false);
    return json.data?.ccrlistings?.nodes || [];
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Error fetching sidebar listings:", error);
    return [];
  }
}

/**
 * Submits the "Claim Listing" form to Gravity Forms via GraphQL.
 */
export async function submitClaimForm(formData) {
  const honeypot = formData?.honeypot !== undefined ? formData.honeypot : formData?.companyFax;
  const botPayload = {
    firstName: formData?.fullName || formData?.firstName,
    lastName: formData?.lastName,
    email: formData?.email,
    phone: formData?.phone,
    message: formData?.details || formData?.message,
    honeypot,
  };

  if (await isLikelyBotSubmission(botPayload)) {
    return { success: true, message: "Thanks for contacting us." };
  }

  try {
    await submitGravityForm(12, [
      { id: 1, value: formData?.fullName || "" },
      { id: 6, value: formData?.phone || "" },
      { id: 7, emailValues: { value: formData?.email || "" } },
      { id: 3, value: formData?.details || "" },
      { id: 8, value: formData?.listingTitle || "Unknown Title" },
      { id: 9, value: formData?.listingSlug || "unknown-slug" },
    ]);
    return { success: true, message: "Thanks for contacting us." };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Claim Form Error:", error);
    return { success: false, message: error.message };
  }
}

export const submitClaimListingForm = submitClaimForm;

/**
 * Submits the Contact form to Gravity Forms via GraphQL.
 */
export async function submitContactForm(formData) {
  const honeypot = formData?.honeypot !== undefined ? formData.honeypot : formData?.companyFax;
  if (await isLikelyBotSubmission({ ...formData, honeypot })) {
    return { success: true, message: "Thanks for contacting us." };
  }

  try {
    await submitGravityForm(14, [
      { id: 1, value: formData?.firstName || "" },
      { id: 3, value: formData?.lastName || "" },
      { id: 4, value: formData?.email || "" },
      { id: 5, value: formData?.phone || "" },
      { id: 6, value: formData?.message || "" },
    ]);
    return { success: true, message: "Thanks for contacting us." };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Contact Form Error:", error);
    return { success: false, message: error.message };
  }
}

/**
 * Server Action to handle Mobile Opt-In submission to Gravity Forms (Form ID: 16).
 */
export async function submitMobileOptInForm(formData) {
  try {
    await submitGravityForm(16, [
      { id: 1, value: formData.get("firstName") || "" },
      { id: 3, value: formData.get("lastName") || "" },
      { id: 4, emailValues: { value: formData.get("email") || "" } },
      { id: 5, value: formData.get("phone") || "" },
      { id: 6, value: formData.get("consent1") ? "1" : "" },
      { id: 7, value: formData.get("consent2") ? "1" : "" },
    ], false);
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Mobile Opt-In Form Error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Server Action to handle the Newsletter subscription via Gravity Form ID: 15.
 */
export async function submitNewsletterForm(formData) {
  const email = formData.get("email");

  if (!email) {
    return { success: false, error: "Email is required." };
  }

  const formId = 15;
  
  // CRITICAL: GraphQL Gravity Forms requires 'emailValues' for email fields, not just 'value'
  const fieldValues = [
    { 
      id: 1, 
      emailValues: { value: email } 
    }
  ];

  try {
    await submitGravityForm(formId, fieldValues);
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Newsletter submission error:", error);
    return { success: false, error: error.message || "Failed to join the newsletter. Please try again." };
  }
}

/**
 * Submit a comment to a Blog Post
 */
export async function submitBlogComment(postId, content) {
  const mutation = `
    mutation CreateComment($postId: Int!, $content: String!) {
      createComment(input: { commentOn: $postId, content: $content }) {
        comment {
          id
          content
          date
          author {
            node {
              name
              avatar { url }
            }
          }
        }
      }
    }
  `;

  try {
    // requireAuth = true enforces the JWT token is sent
    const json = await fetchGraphQL(mutation, { postId: Number.parseInt(postId, 10), content }, true);
    if (json.errors) return { success: false, error: json.errors[0].message };
    return { success: true, comment: json.data.createComment.comment };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Comment submission error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Server Action to request a password reset email from WordPress.
 */
export async function requestPasswordReset(usernameOrEmail) {
  const query = `
    mutation SendPasswordReset($username: String!) {
      sendPasswordResetEmail(input: {username: $username}) {
        user {
          databaseId
          email
        }
      }
    }
  `;

  try {
    await fetchGraphQL(query, { username: usernameOrEmail }, false);
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Password reset request error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Server Action to handle Google Login via the custom WordPress REST endpoint.
 */
export async function handleGoogleLogin(credential) {
  try {
    // Convert your GraphQL URL to the new custom REST route
    const backendUrl = process.env.NEXT_PUBLIC_WORDPRESS_API_URL.replace(
      "/graphql",
      "/wp-json/ccr/v1/google-login",
    );

    const res = await fetch(backendUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "CCR-NextJS-Frontend/1.0",
      },
      body: JSON.stringify({ token: credential }),
    });

    const data = await res.json();

    if (data.success && data.authToken) {
      const cookieStore = await cookies();
      cookieStore.set("authToken", data.authToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60, // 7 days
        path: "/",
      });
      cookieStore.set("hasSession", "true", {
        httpOnly: false,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60, // 7 days
        path: "/",
      });
      return { success: true };
    } else {
      return {
        success: false,
        error: data.message || "Google login failed on the server.",
      };
    }
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Google Auth Error:", error);
    return { success: false, error: "Network error during Google login." };
  }
}

/**
 * Server Action to fetch the current logged-in user's data.
 * This is safe to run client-side as it is a POST Server Action.
 */
export async function getCurrentViewer() {
  return await getViewer();
}

/**
 * Submit the Recommend a Business Form (Gravity Form ID 8)
 */
export async function submitRecommendationForm(formData) {
  const honeypot = formData.get("companyFax") || formData.get("honeypot");
  if (await isLikelyBotSubmission({
    firstName: formData.get("submitterName"),
    email: formData.get("businessEmail"),
    phone: formData.get("businessPhone"),
    message: formData.get("additionalInfo"),
    honeypot,
  })) {
    return { success: true, message: "Thanks for contacting us." };
  }

  const fieldValues = [
    { id: 8, value: formData.get("submitterName") || "" },
    { id: 1, value: formData.get("businessName") || "" },
    { id: 5, value: formData.get("businessAddress") || "" },
    { id: 4, emailValues: { value: formData.get("businessEmail") || "" } },
    { id: 6, value: formData.get("businessPhone") || "" },
    { id: 7, value: formData.get("additionalInfo") || "" },
  ];

  // Use the centralized Gravity Forms helper
  return submitGravityForm(8, fieldValues, false);
}

/**
 * Submit the User to Business Upgrade Form (Gravity Form ID 5)
 */
export async function submitUserToBusinessForm(formData) {
  const honeypot = formData.get("companyFax") || formData.get("honeypot");
  if (await isLikelyBotSubmission({
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
    email: formData.get("businessEmail"),
    phone: formData.get("phone"),
    message: formData.get("typeOfBusiness"),
    honeypot,
  })) {
    return { success: true, message: "Thanks for contacting us." };
  }

  const fieldValues = [
    { id: 6, value: formData.get("firstName") || "" },
    { id: 7, value: formData.get("lastName") || "" },
    { id: 1, value: formData.get("businessName") || "" },
    { id: 3, emailValues: { value: formData.get("businessEmail") || "" } },
    { id: 8, value: formData.get("phone") || "" },
    { id: 5, value: formData.get("typeOfBusiness") || "" },
  ];

  return submitGravityForm(5, fieldValues, false);
}

/**
 * Server Action to submit an Event comment using native WP comments.
 */
export async function submitEventComment(formData) {
  const mutation = `
    mutation CreateEventComment($input: CreateCommentInput!) {
      createComment(input: $input) {
        comment {
          id
          databaseId
        }
      }
    }
  `;

  try {
    await fetchGraphQL(
      mutation,
      {
        input: {
          commentOn: Number.parseInt(formData.eventId, 10),
          content: formData.content,
        },
      },
      true,
    );

    revalidatePath("/events", "layout");
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    console.error("Submit Event Comment Error:", error);
    return {
      success: false,
      message: error.message || "Network error occurred while submitting comment.",
    };
  }
}

/**
 * Server Action to submit an Event Form via Gravity Form ID: 17.
 */
export async function submitEventForm(eventData) {
  const fieldValues = [
    { id: 1, value: eventData.title },
    { id: 3, value: eventData.description },
    { id: 4, value: eventData.author },
  ];

  return await submitGravityForm(17, fieldValues, true);
}

/**
 * Checks unauthenticated public WPGraphQL visibility for a list of listing slugs.
 * Uses uncached POST requests so newly published listings are detected immediately.
 */
async function checkPublicSlugsBatch(slugs = []) {
  const uniqueSlugs = Array.from(
    new Set(
      (slugs || [])
        .map((s) => (typeof s === "string" ? s.trim() : ""))
        .filter(Boolean)
    )
  );
  const readySlugs = new Set();
  if (uniqueSlugs.length === 0) return readySlugs;

  const CHUNK_SIZE = 40;
  for (let offset = 0; offset < uniqueSlugs.length; offset += CHUNK_SIZE) {
    const chunk = uniqueSlugs.slice(offset, offset + CHUNK_SIZE);
    const varDefs = chunk.map((_, idx) => `$s${idx}: ID!`).join(", ");
    const fields = chunk
      .map((_, idx) => `item${idx}: ccrlisting(id: $s${idx}, idType: SLUG) { databaseId slug }`)
      .join("\n      ");
    const variables = {};
    chunk.forEach((slug, idx) => {
      variables[`s${idx}`] = slug;
    });

    const query = `
      query CheckPublicListings(${varDefs}) {
        ${fields}
      }
    `;

    try {
      const res = await fetch(GRAPHQL_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "CCR-NextJS-Frontend/1.0",
        },
        body: JSON.stringify({ query, variables }),
        cache: "no-store",
      });

      if (!res.ok) continue;
      const contentType = res.headers.get("content-type");
      if (!contentType?.includes("application/json")) continue;

      const json = await res.json();
      const data = json?.data || {};
      chunk.forEach((slug, idx) => {
        const node = data[`item${idx}`];
        if (node?.databaseId) {
          readySlugs.add(node.slug || slug);
        }
      });
    } catch (error) {
      console.error("Error checking public listing slugs:", error);
    }
  }

  return readySlugs;
}

/**
 * Fetches the authenticated user's listings (including PENDING and DRAFT),
 * plus whether each published slug is publicly visible via unauthenticated WPGraphQL.
 */
export async function getMyListingsWithPublicStatus() {
  const cookieStore = await cookies();
  const authToken = cookieStore.get("authToken")?.value;
  if (!authToken) {
    return { success: false, hasViewer: false, viewerRoles: [], listings: [] };
  }

  const query = `
    query GetMyListingsWithStatus {
      viewer {
        databaseId
        roles { nodes { name } }
        ccrlistings(first: 1000, where: { stati: [PUBLISH, PENDING, DRAFT] }) {
          nodes {
            databaseId
            title
            slug
            date
            status
          }
        }
      }
    }
  `;

  try {
    const res = await fetch(GRAPHQL_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
        "User-Agent": "CCR-NextJS-Frontend/1.0",
      },
      body: JSON.stringify({ query }),
      cache: "no-store",
    });

    if (!res.ok) {
      console.error(`HTTP Error in getMyListingsWithPublicStatus: status ${res.status}`);
      return { success: false, hasViewer: false, viewerRoles: [], listings: [] };
    }

    const contentType = res.headers.get("content-type");
    if (!contentType?.includes("application/json")) {
      console.error(`Unexpected content-type in getMyListingsWithPublicStatus: ${contentType}`);
      return { success: false, hasViewer: false, viewerRoles: [], listings: [] };
    }

    const json = await res.json();
    const viewer = json?.data?.viewer;
    if (!viewer) {
      return { success: false, hasViewer: false, viewerRoles: [], listings: [] };
    }

    const nodes = viewer.ccrlistings?.nodes || [];
    const publishedSlugs = nodes
      .filter((n) => n.status?.toLowerCase() === "publish" && n.slug)
      .map((n) => n.slug);

    const publicReadySet = await checkPublicSlugsBatch(publishedSlugs);
    const nowMs = Date.now();
    const RECENT_WINDOW_MS = 30 * 60 * 1000;

    for (const node of nodes) {
      if (node.slug && publicReadySet.has(node.slug)) {
        const createdMs = new Date(node.date).getTime();
        if (Number.isFinite(createdMs) && nowMs - createdMs < RECENT_WINDOW_MS) {
          revalidatePath(`/listing/${node.slug}`);
          revalidatePath(`/en/listing/${node.slug}`);
          revalidatePath(`/es/listing/${node.slug}`);
        }
      }
    }

    return {
      success: true,
      hasViewer: true,
      viewerRoles: viewer.roles?.nodes || [],
      listings: nodes.map((n) => ({
        ...n,
        publicGraphqlReady: Boolean(n.slug && publicReadySet.has(n.slug)),
      })),
    };
  } catch (error) {
    console.error("Failed to fetch listings with status:", error);
    return { success: false, hasViewer: false, viewerRoles: [], listings: [] };
  }
}

/**
 * Checks if a slug is publicly available in WPGraphQL and revalidates its Next.js listing routes.
 */
export async function revalidateListingIfPublic(slug) {
  const cleanSlug = typeof slug === "string" ? slug.trim() : "";
  if (!cleanSlug) return { publicReady: false };

  const publicReadySet = await checkPublicSlugsBatch([cleanSlug]);
  if (publicReadySet.has(cleanSlug)) {
    revalidatePath(`/listing/${cleanSlug}`);
    revalidatePath(`/en/listing/${cleanSlug}`);
    revalidatePath(`/es/listing/${cleanSlug}`);
    revalidatePath("/directory", "layout");
    return { publicReady: true };
  }

  return { publicReady: false };
}
