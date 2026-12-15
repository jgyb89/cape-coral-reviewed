"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import PropTypes from "prop-types";
import Image from "next/image";
import styles from "./ListingGallery.module.css";

export default function ListingGallery({ featuredImage, galleryImages = [] }) {
  const displayImages = useMemo(() => {
    const images = [featuredImage, ...galleryImages].filter(Boolean);
    return images.length > 0 ? images : ["/placeholder-image.jpg"];
  }, [featuredImage, galleryImages]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const safeIndex = activeIndex < displayImages.length ? activeIndex : 0;
  const activeImage = displayImages[safeIndex];

  // Navigation functions (wrapped in useCallback so they don't trigger unnecessary re-renders)
  const goToNext = useCallback((e) => {
    if (e) e.stopPropagation(); // Prevents the click from bubbling up and closing the modal
    setActiveIndex((prev) => {
      const current = prev < displayImages.length ? prev : 0;
      return (current + 1) % displayImages.length;
    });
  }, [displayImages.length]);

  const goToPrev = useCallback((e) => {
    if (e) e.stopPropagation();
    setActiveIndex((prev) => {
      const current = prev < displayImages.length ? prev : 0;
      return (current - 1 + displayImages.length) % displayImages.length;
    });
  }, [displayImages.length]);

  // Handle Escape, Left, Right keys, and body scrolling
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setIsLightboxOpen(false);
      } else if (e.key === "ArrowRight") {
        goToNext();
      } else if (e.key === "ArrowLeft") {
        goToPrev();
      }
    };

    if (isLightboxOpen) {
      document.addEventListener("keydown", handleKeyDown);
      // Prevent background scrolling while modal is open
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }

    // Cleanup event listener and overflow on unmount or state change
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "unset";
    };
  }, [isLightboxOpen, goToNext, goToPrev]);

  const closeLightbox = () => setIsLightboxOpen(false);

  return (
    <div className={styles['listing-gallery']}>
      {/* Main Image */}
      <button
        type="button"
        className={`${styles['listing-gallery__main']} ${styles['listing-gallery__main--clickable']}`}
        onClick={() => setIsLightboxOpen(true)}
        aria-label="View full size image in lightbox"
      >
        <Image
          src={activeImage}
          alt=""
          aria-hidden="true"
          fill
          sizes="(max-width: 992px) 100vw, 780px"
          className={styles['listing-gallery__main-backdrop']}
        />
        <Image
          src={activeImage}
          alt="Listing gallery image"
          fill
          sizes="(max-width: 992px) 100vw, 780px"
          className={styles['listing-gallery__main-image']}
          priority
        />
        <span className={styles['listing-gallery__zoom-badge']} aria-hidden="true">
          <span className="material-symbols-outlined" style={{ fontSize: '1rem' }}>
            open_in_full
          </span>
          <span>Expand</span>
        </span>
      </button>

      {/* Thumbnails */}
      {displayImages.length > 1 && (
        <div className={styles['listing-gallery__thumbnails']}>
          {displayImages.map((img, index) => (
            <button
              key={`${img}-${index}`}
              className={`${styles['listing-gallery__thumbnail']} ${
                safeIndex === index ? styles['listing-gallery__thumbnail--active'] : ""
              }`}
              onClick={() => setActiveIndex(index)}
              type="button"
              aria-label={`View image ${index + 1}`}
              aria-current={safeIndex === index ? "true" : undefined}
            >
              <Image
                src={img}
                alt={`Gallery thumbnail ${index + 1}`}
                fill
                sizes="80px"
                style={{ objectFit: "cover" }}
              />
            </button>
          ))}
        </div>
      )}

      {/* Lightbox Modal */}
      {isLightboxOpen && (
        <div 
          className={styles['lightbox-overlay']} 
          onClick={(e) => {
            if (e.target === e.currentTarget) closeLightbox();
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Image lightbox"
          onKeyDown={(e) => {
            if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
              closeLightbox();
            }
          }}
          tabIndex={-1}
        >
          <button 
            type="button"
            className={styles['lightbox-close']} 
            onClick={closeLightbox}
            aria-label="Close image"
          >
            &times;
          </button>
          
          {/* Conditional Navigation Arrows (only show if there is more than 1 image) */}
          {displayImages.length > 1 && (
            <>
              <button
                type="button"
                className={`${styles['lightbox-arrow']} ${styles['lightbox-arrow--left']}`}
                onClick={goToPrev}
                aria-label="Previous image"
              >
                &#10094;
              </button>
              
              <button
                type="button"
                className={`${styles['lightbox-arrow']} ${styles['lightbox-arrow--right']}`}
                onClick={goToNext}
                aria-label="Next image"
              >
                &#10095;
              </button>
            </>
          )}

          <div className={styles['lightbox-content']}>
            <Image
              src={activeImage}
              alt="Full screen listing image"
              fill
              sizes="90vw"
              style={{ objectFit: "contain" }} 
              priority
            />
          </div>
        </div>
      )}
    </div>
  );
}

ListingGallery.propTypes = {
  featuredImage: PropTypes.string,
  galleryImages: PropTypes.arrayOf(PropTypes.string),
};
