'use client';

import styles from "./page.module.css";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { getLocalizedUrl } from '@/lib/constants';
export default function SubmissionSuccessPage() {
  const params = useParams();
  const locale = params?.locale || 'en';
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => {
      setProgress(old => {
        if (old >= 100) {
          clearInterval(interval);
          return 100;
        }
        return old + 2; // Fills to 100% over ~5 seconds
      });
    }, 100);
    return () => clearInterval(interval);
  }, []);
  return <main className={styles["success-page__main"]}>
      <div className={styles["success-page__container"]}>
        <span className={`material-symbols-outlined ${styles["success-page__icon"]}`}>check_circle</span>
        <h1 className={styles["success-page__title"]}>Submission Successful!</h1>
        <p className={styles["success-page__message"]}>
          Your business listing has been securely transmitted. It typically takes a few moments for our servers to process your media, optimize your images, and publish the listing to the global directory.
        </p>

        <div className={styles["success-page__progress-bar-container"]}>
          <div
            className={styles["success-page__progress-bar-fill"]}
            style={{ width: `${progress}%` }}
          />
        </div>

        {progress === 100 ? <div className={styles["success-page__actions"]}>
            <Link href={getLocalizedUrl("/dashboard/listings", locale)} className={styles["success-page__dashboard-link"]}>
              Go to My Listings
            </Link>
            <Link href={getLocalizedUrl("/", locale)} className={styles["success-page__home-link"]}>
              Back to Home
            </Link>
          </div> : <p className={styles["success-page__loading-text"]}>Processing your listing...</p>}
      </div>
    </main>;
}