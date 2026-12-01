'use client';

import { useState } from 'react';
import { submitContactForm } from '@/lib/actions';
import { formatPhoneNumber, EMAIL_REGEX } from '@/lib/formatUtils';
import styles from './ContactForm.module.css';

export default function ContactForm() {
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    message: '',
    companyFax: ''
  });

  const [fieldErrors, setFieldErrors] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    message: ''
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState(null);

  const validateField = (name, value) => {
    let val = "";
    if (value) {
      val = typeof value === 'string' ? value.trim() : value;
    }
    
    const rules = {
      firstName: () => { if (!val ) return "First name is required"; if (val.length < 2 ) return "First name must be at least 2 characters"; return ""; },
      lastName: () => { if (!val ) return "Last name is required"; if (val.length < 2 ) return "Last name must be at least 2 characters"; return ""; },
      email: () => { if (!value ) return "Email is required"; if (!EMAIL_REGEX.test(value) ) return "Please enter a valid email address"; return ""; },
      phone: () => { if (!value ) return ""; if (value.replace(/\D/g, "").length !== 10 ) return "Phone number must be exactly 10 digits"; return ""; },
      message: () => { if (!val ) return "Message is required"; if (val.length < 5 ) return "Message must be at least 5 characters"; return ""; }
    };

    return rules[name] ? rules[name]() : "";
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    let finalValue = value;

    if (name === 'phone') {
      finalValue = formatPhoneNumber(value);
    }

    setFormData(prev => ({ ...prev, [name]: finalValue }));

    // Real-time validation
    const error = validateField(name, finalValue);
    setFieldErrors(prev => ({ ...prev, [name]: error }));
  };

  const isFormValid = () => {
    const requiredFields = ['firstName', 'lastName', 'email', 'message'];
    const hasRequired = requiredFields.every(field => formData[field].trim());
    const hasNoErrors = Object.values(fieldErrors).every(err => !err);
    return hasRequired && hasNoErrors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Final validation check
    const errors = {};
    Object.keys(formData).forEach(key => {
      const error = validateField(key, formData[key]);
      if (error) {
        errors[key] = error;
      }
    });

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError("Please fix the validation errors before submitting.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const result = await submitContactForm({
        ...formData,
        honeypot: formData.companyFax,
      });

      if (result.success) {
        setSuccess(true);
      } else {
        setError(result.message || "An error occurred while sending your message. Please try again.");
        setIsSubmitting(false);
      }
    } catch (err) {
      setError(err.message || "An error occurred while sending your message. Please try again.");
      setIsSubmitting(false);
    }
  };

  if (success) {
    return (
      <div className={styles.formWrapper}>
        <div className={styles.successMessage}>
          <span className="material-symbols-outlined" style={{ fontSize: '3rem', marginBottom: '1rem', color: '#10b981' }}>check_circle</span>
          <h3>Message Sent!</h3>
          <p>Thank you for reaching out to Cape Coral Reviewed. Our team will get back to you shortly.</p>
          <button onClick={() => {
            setFormData({
              firstName: '',
              lastName: '',
              email: '',
              phone: '',
              message: '',
              companyFax: ''
            });
            setFieldErrors({
              firstName: '',
              lastName: '',
              email: '',
              phone: '',
              message: ''
            });
            setSuccess(false);
          }} className={styles.submitBtn} style={{ marginTop: '1.5rem' }}>Send Another Message</button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.formWrapper}>
      {error && <div className={styles.errorMessage}>{error}</div>}

      <form onSubmit={handleSubmit}>
        <input
          type="text"
          name="companyFax"
          id="companyFax"
          value={formData.companyFax}
          onChange={handleChange}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            opacity: 0,
            height: 0,
            width: 0,
            zIndex: -1,
            overflow: 'hidden',
            pointerEvents: 'none',
          }}
        />
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <div className={styles.formGroup} style={{ flex: '1 1 calc(50% - 0.5rem)', minWidth: '200px' }}>
            <label className={styles.label} htmlFor="firstName">First Name *</label>
            <input 
              type="text" 
              id="firstName" 
              name="firstName" 
              required 
              className={`${styles.input} ${fieldErrors.firstName ? styles.inputInvalid : ''}`} 
              value={formData.firstName} 
              onChange={handleChange} 
              placeholder="John" 
            />
            {fieldErrors.firstName && <span className={styles.errorText}>{fieldErrors.firstName}</span>}
          </div>
          <div className={styles.formGroup} style={{ flex: '1 1 calc(50% - 0.5rem)', minWidth: '200px' }}>
            <label className={styles.label} htmlFor="lastName">Last Name *</label>
            <input 
              type="text" 
              id="lastName" 
              name="lastName" 
              required 
              className={`${styles.input} ${fieldErrors.lastName ? styles.inputInvalid : ''}`} 
              value={formData.lastName} 
              onChange={handleChange} 
              placeholder="Doe" 
            />
            {fieldErrors.lastName && <span className={styles.errorText}>{fieldErrors.lastName}</span>}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <div className={styles.formGroup} style={{ flex: '1 1 calc(50% - 0.5rem)', minWidth: '200px' }}>
            <label className={styles.label} htmlFor="email">Email *</label>
            <input 
              type="email" 
              id="email" 
              name="email" 
              required 
              className={`${styles.input} ${fieldErrors.email ? styles.inputInvalid : ''}`} 
              value={formData.email} 
              onChange={handleChange} 
              placeholder="john@example.com" 
            />
            {fieldErrors.email && <span className={styles.errorText}>{fieldErrors.email}</span>}
          </div>
          <div className={styles.formGroup} style={{ flex: '1 1 calc(50% - 0.5rem)', minWidth: '200px' }}>
            <label className={styles.label} htmlFor="phone">Phone Number</label>
            <input 
              type="tel" 
              id="phone" 
              name="phone" 
              className={`${styles.input} ${fieldErrors.phone ? styles.inputInvalid : ''}`} 
              value={formData.phone} 
              onChange={handleChange} 
              placeholder="(239) 555-0123" 
            />
            {fieldErrors.phone && <span className={styles.errorText}>{fieldErrors.phone}</span>}
          </div>
        </div>

        <div className={styles.formGroup}>
          <label className={styles.label} htmlFor="message">Your Message *</label>
          <textarea 
            id="message" 
            name="message" 
            required 
            className={`${styles.textarea} ${fieldErrors.message ? styles.inputInvalid : ''}`} 
            value={formData.message} 
            onChange={handleChange} 
            placeholder="How can we help you?" 
          />
          {fieldErrors.message && <span className={styles.errorText}>{fieldErrors.message}</span>}
        </div>

        <button type="submit" disabled={isSubmitting || !isFormValid()} className={styles.submitBtn}>
          {isSubmitting ? 'Sending...' : 'Send Message'}
        </button>
      </form>
    </div>
  );
}
