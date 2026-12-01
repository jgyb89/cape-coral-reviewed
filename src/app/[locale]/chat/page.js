import { preconnect } from "react-dom";
import CalendlyWidget from "./CalendlyWidget";
import styles from "./page.module.css";

const CALENDLY_DIRECT_URL =
  "https://calendly.com/capecoralreviewed?hide_landing_page_details=1&hide_gdpr_banner=1";

export const metadata = {
  title: "Schedule a Chat",
  description:
    "Book a time to chat with the Cape Coral Reviewed team about business spotlights, partnerships, or local directory questions.",
};

export async function generateStaticParams() {
  return [{ locale: "en" }, { locale: "es" }];
}

export default function ChatPage() {
  preconnect("https://assets.calendly.com");
  preconnect("https://calendly.com");

  return (
    <div className={styles.page}>
      <section className={styles.section}>
        <header className={styles.header}>
          <h1 className={styles.title}>
            Let&apos;s Schedule a <span className={styles.highlight}>Chat</span>
          </h1>
          <p className={styles.subtitle}>
            Pick a convenient time below to connect with the Cape Coral Reviewed
            team about business spotlights, partnerships, or local directory
            questions.
          </p>
        </header>

        <div className={styles.widgetFrame}>
          <div className={styles.decorativeBg} aria-hidden="true" />
          <CalendlyWidget />
        </div>

        <p className={styles.fallbackNote}>
          Having trouble viewing the calendar?{" "}
          <a
            href={CALENDLY_DIRECT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.fallbackLink}
          >
            Open the booking page directly on Calendly
          </a>
          .
        </p>
      </section>
    </div>
  );
}
