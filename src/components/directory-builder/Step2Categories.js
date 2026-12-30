'use client';

import React, { useState, useMemo, useId, useRef, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styles from './StepForm.module.css';
import wizardStyles from './ListingWizard.module.css';
import {
  ALL_CATEGORIES,
  DIRECTORY_TYPES,
  resolveDirectoryTypeSlug,
  getCategoriesForDirectoryType,
} from '@/lib/constants';

const Step2Categories = ({ formData, updateFormData, nextStep, prevStep }) => {
  const [errors, setErrors] = useState({});
  const [catInput, setCatInput] = useState('');
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const searchInputId = useId();
  const listScrollRef = useRef(null);

  const handleDirectoryTypeChange = (typeSlug, { keepSearch = false } = {}) => {
    if (formData.category === typeSlug) return;
    if (!keepSearch) setCatInput('');
    setErrors((prev) =>
      prev.directoryType || prev.categories
        ? { ...prev, directoryType: undefined, categories: undefined }
        : prev
    );
    updateFormData({
      category: typeSlug,
      categories: [] // Clear subcategories
    });
  };

  const handleCategoryToggle = (slug) => {
    const matched = ALL_CATEGORIES.find((cat) => !cat.isParent && cat.slug === slug);
    const targetDirType = matched?.parentSlug || formData.category;
    const current = getCategoriesForDirectoryType(targetDirType, formData.categories || []);

    if (current.includes(slug)) {
      updateFormData({
        category: targetDirType,
        categories: current.filter(c => c !== slug),
      });
    } else {
      setErrors((prev) =>
        prev.categories || prev.directoryType
          ? { ...prev, categories: undefined, directoryType: undefined }
          : prev
      );
      updateFormData({
        category: targetDirType,
        categories: [...current, slug],
      });
    }
  };

  const availableChildCategories = useMemo(() => {
    if (!formData.category) return [];
    return ALL_CATEGORIES.filter(cat =>
      cat.parentSlug === formData.category
    );
  }, [formData.category]);

  const filteredChildCategories = useMemo(() => {
    const query = catInput.trim().toLowerCase();
    if (!query) return availableChildCategories;
    return availableChildCategories.filter(
      (cat) =>
        cat.name.toLowerCase().includes(query) ||
        cat.slug.toLowerCase().includes(query)
    );
  }, [availableChildCategories, catInput]);

  const otherDirectoryMatch = useMemo(() => {
    const query = catInput.trim().toLowerCase();
    if (!query || filteredChildCategories.length > 0) return null;
    const match = ALL_CATEGORIES.find(
      (cat) =>
        !cat.isParent &&
        cat.parentSlug !== formData.category &&
        (cat.name.toLowerCase().includes(query) ||
          cat.slug.toLowerCase().includes(query))
    );
    if (!match) return null;
    return DIRECTORY_TYPES.find((dt) => dt.slug === match.parentSlug) || null;
  }, [catInput, filteredChildCategories.length, formData.category]);

  const validate = () => {
    const newErrors = {};
    const validDirectoryType = resolveDirectoryTypeSlug(formData.category, formData.categories);
    const validCategories = getCategoriesForDirectoryType(validDirectoryType, formData.categories);

    if (!validDirectoryType) newErrors.directoryType = 'Directory Type is required';
    if (validCategories.length === 0) newErrors.categories = 'At least one sub-category is required';

    if (validDirectoryType && validCategories.length > 0) {
      const currentCategories = formData.categories || [];
      const categoriesChanged =
        validCategories.length !== currentCategories.length ||
        validCategories.some((slug, idx) => slug !== currentCategories[idx]);
      if (validDirectoryType !== formData.category || categoriesChanged) {
        updateFormData({
          category: validDirectoryType,
          categories: validCategories,
        });
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
    if (validate()) {
      nextStep();
    }
  };

  const updateScrollHint = useCallback(() => {
    const el = listScrollRef.current;
    if (!el) {
      setHasMoreBelow(false);
      return;
    }
    const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
    setHasMoreBelow(remaining > 4);
  }, []);

  useEffect(() => {
    const el = listScrollRef.current;
    if (!el) {
      setHasMoreBelow(false);
      return undefined;
    }
    updateScrollHint();
    window.addEventListener('resize', updateScrollHint);
    return () => window.removeEventListener('resize', updateScrollHint);
  }, [filteredChildCategories.length, formData.category, updateScrollHint]);

  return (
    <div className={`${styles['step-form']} ${styles['step-form--wide']}`}>
      <header className={styles['step-form__header']}>
        <span className="material-symbols-outlined" style={{ color: '#e04c4c' }}>category</span>
        <h2>Select Categories</h2>
      </header>

      {/* Directory Type Selection */}
      <div className={styles['step-form__group']}>
        <div className={styles['step-form__label']}>
          Directory Type <span className={styles['step-form__required']}>*</span>
        </div>
        <div className={styles['pill-container']} style={{ marginTop: '0.5rem' }}>
          {DIRECTORY_TYPES.map(type => {
            const isSelected = formData.category === type.slug;
            return (
              <button
                key={type.slug}
                type="button"
                aria-pressed={isSelected}
                className={`${styles['category-pill']} ${isSelected ? styles['category-pill--active'] : ''}`}
                onClick={() => handleDirectoryTypeChange(type.slug)}
              >
                {type.name}
              </button>
            );
          })}
        </div>
        {errors.directoryType && <span className={styles['step-form__error-message']}>{errors.directoryType}</span>}
      </div>

      {/* Sub Category Selection */}
      {formData.category && (
        <div className={styles['category-section']}>
          <div className={styles['category-section__header']}>
            <div className={styles['section-label']}>Select Category</div>
            <search className={styles['category-search']}>
              <label htmlFor={searchInputId} className={styles['visually-hidden']}>
                Filter categories
              </label>
              <span
                className={`material-symbols-outlined ${styles['category-search__icon']}`}
                aria-hidden="true"
              >
                search
              </span>
              <input
                id={searchInputId}
                type="search"
                name="categoryFilter"
                className={`${styles['step-form__input']} ${styles['category-search__input']}`}
                placeholder="Search categories..."
                value={catInput}
                onChange={(e) => setCatInput(e.target.value)}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="search"
              />
              {catInput && (
                <button
                  type="button"
                  className={styles['category-search__clear']}
                  onClick={() => setCatInput('')}
                  aria-label="Clear category search"
                >
                  <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: '1.1rem' }}>
                    close
                  </span>
                </button>
              )}
            </search>
          </div>

          {filteredChildCategories.length > 0 ? (
            <div
              className={`${styles['category-list-shell']} ${hasMoreBelow ? styles['category-list-shell--more-below'] : ''}`}
            >
              <div
                ref={listScrollRef}
                className={styles['category-list-scroll']}
                onScroll={updateScrollHint}
              >
                <div className={styles['category-grid']}>
                  {filteredChildCategories.map(child => {
                    const isSelected = Boolean(formData.categories?.includes(child.slug));
                    return (
                      <button
                        key={child.slug}
                        type="button"
                        aria-pressed={isSelected}
                        className={`${styles['category-item']} ${isSelected ? styles['category-item--active'] : ''}`}
                        onClick={() => handleCategoryToggle(child.slug)}
                      >
                        <span className={styles['category-item__label']}>{child.name}</span>
                        {isSelected && (
                          <span
                            className={`material-symbols-outlined ${styles['category-item__check']}`}
                            aria-hidden="true"
                          >
                            check
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <p className={styles['category-empty']} role="status">
              No categories found matching &ldquo;{catInput.trim()}&rdquo;.
              {otherDirectoryMatch && (
                <>
                  {' '}
                  <button
                    type="button"
                    className={styles['category-empty__switch']}
                    onClick={() =>
                      handleDirectoryTypeChange(otherDirectoryMatch.slug, {
                        keepSearch: true,
                      })
                    }
                  >
                    Switch to {otherDirectoryMatch.name}
                  </button>
                </>
              )}
            </p>
          )}
          {errors.categories && <span className={styles['step-form__error-message']}>{errors.categories}</span>}
        </div>
      )}

      <div className={wizardStyles['wizard__actions']}>
        <button type="button" className={wizardStyles['wizard__button']} onClick={prevStep}>
          Back
        </button>
        <button type="button" className={`${wizardStyles['wizard__button']} ${wizardStyles['wizard__button--primary']}`} onClick={handleNext}>
          Next
        </button>
      </div>
    </div>
  );
};

Step2Categories.propTypes = {
  formData: PropTypes.shape({
    category: PropTypes.string,
    categories: PropTypes.arrayOf(PropTypes.string),
  }).isRequired,
  updateFormData: PropTypes.func.isRequired,
  nextStep: PropTypes.func.isRequired,
  prevStep: PropTypes.func.isRequired,
};

export default Step2Categories;
