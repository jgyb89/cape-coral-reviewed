"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Script from "next/script";
import styles from "./page.module.css";

const CALENDLY_URL = "https://calendly.com/capecoralreviewed";
const CALENDLY_SCRIPT_SRC =
  "https://assets.calendly.com/assets/external/widget.js";

export default function CalendlyWidget() {
  const widgetRef = useRef(null);
  const [hasError, setHasError] = useState(false);

  const initializeWidget = useCallback(() => {
    const container = widgetRef.current;
    if (!container || typeof window === "undefined" || !window.Calendly) {
      return;
    }

    if (
      container.getAttribute("data-processed") === "true" ||
      container.querySelector("iframe")
    ) {
      return;
    }

    container.setAttribute("data-processed", "true");
    container.replaceChildren();
    window.Calendly.initInlineWidget({
      url: CALENDLY_URL,
      parentElement: container,
    });
  }, []);

  useEffect(() => {
    const container = widgetRef.current;

    if (typeof window !== "undefined" && window.Calendly) {
      initializeWidget();
    }

    return () => {
      if (container) {
        container.replaceChildren();
        container.removeAttribute("data-processed");
      }
    };
  }, [initializeWidget]);

  return (
    <>
      <Script
        id="calendly-inline-widget-script"
        src={CALENDLY_SCRIPT_SRC}
        strategy="afterInteractive"
        async
        fetchPriority="high"
        referrerPolicy="no-referrer"
        onReady={initializeWidget}
        onError={() => setHasError(true)}
      />

      <div className={styles.widgetCard}>
        {hasError ? (
          <div className={styles.errorState} role="alert">
            <h2 className={styles.errorTitle}>Unable to load the scheduler</h2>
            <p className={styles.errorDescription}>
              Our inline booking calendar couldn&apos;t load here. You can open
              Calendly directly to pick a time that works for you.
            </p>
            <a
              href={CALENDLY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="listing-primary-btn"
            >
              Open Calendly Scheduler
            </a>
          </div>
        ) : (
          <div
            ref={widgetRef}
            className={`calendly-inline-widget ${styles.widgetContainer}`}
            data-url={CALENDLY_URL}
            data-auto-load="false"
            style={{ minWidth: "320px", height: "700px" }}
          />
        )}

        <noscript>
          <div className={styles.errorState}>
            <h2 className={styles.errorTitle}>JavaScript Required</h2>
            <p className={styles.errorDescription}>
              Please enable JavaScript to view the inline scheduler, or open
              Calendly directly in a new tab.
            </p>
            <a
              href={CALENDLY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="listing-primary-btn"
            >
              Open Calendly Scheduler
            </a>
          </div>
        </noscript>
      </div>
    </>
  );
}
