import styles from "./page.module.css";
import PropTypes from 'prop-types';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import MyListingsClient from '@/components/dashboard/MyListingsClient';
import { getMyListingsWithPublicStatus } from '@/lib/actions';
import { getLocalizedUrl } from '@/lib/constants';

export default async function MyListingsPage({
  params,
  searchParams
}) {
  const {
    locale
  } = await params;
  const resolvedSearchParams = await searchParams;
  const page = Number.parseInt(resolvedSearchParams?.page || '1', 10);
  const sort = resolvedSearchParams?.sort || 'newest';
  const ITEMS_PER_PAGE = 10;
  const cookieStore = await cookies();
  const authToken = cookieStore.get('authToken')?.value;
  if (!authToken) {
    redirect(getLocalizedUrl('/login', locale));
  }

  const initialFetchedAt = Date.now();
  const result = await getMyListingsWithPublicStatus();
  if (!result?.hasViewer) {
    redirect(getLocalizedUrl('/dashboard', locale));
  }

  const roles = new Set((result.viewerRoles || []).map(r => r.name.toLowerCase()));
  if (!roles.has('business') && !roles.has('administrator')) {
    redirect(getLocalizedUrl('/dashboard', locale));
  }

  const listings = result.listings || [];
  return <div className="my-listings-page">
      <Link href={getLocalizedUrl('/dashboard', locale)} className="dashboard-back-btn">
        <span className="material-symbols-outlined">arrow_back</span>{" "}Back to Dashboard
      </Link>
      <header className={styles["dashboard-listings__header"]}>
        <div>
          <h1 className={styles["dashboard-listings__title"]}>My Listings</h1>
          <p className={styles["dashboard-listings__subtitle"]}>Manage your business listings and update their details.</p>
        </div>
        <Link href={getLocalizedUrl('/submit-listing', locale)} className={`listing-primary-btn ${styles["dashboard-listings__add-btn"]}`}>
          <span className="material-symbols-outlined">add_business</span>{" "}
          Add New Listing
        </Link>
      </header>

      <MyListingsClient
        initialListings={listings}
        initialFetchedAt={initialFetchedAt}
        locale={locale}
        page={page}
        sort={sort}
        itemsPerPage={ITEMS_PER_PAGE}
      />
    </div>;
}
MyListingsPage.propTypes = {
  params: PropTypes.object.isRequired,
  searchParams: PropTypes.object.isRequired
};