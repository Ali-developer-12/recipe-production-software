import React, { useEffect, useState } from 'react';

function pad(value) { return String(value).padStart(2, '0'); }

function isoToDisplay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return '';
  const [year, month, day] = value.split('-');
  return `${day}-${month}-${year}`;
}

function displayToIso(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(value || ''));
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

function todayIso() {
  const date = new Date();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isValidIsoDate(value) {
  return Boolean(displayToIso(isoToDisplay(value)));
}

export default function DateInput({
  value = '', onChange, min, max, required = false, onBlur, onKeyDown, inputRef, ...props
}) {
  const [display, setDisplay] = useState(isoToDisplay(value));
  const [error, setError] = useState('');

  useEffect(() => setDisplay(isoToDisplay(value)), [value]);

  function formatTyped(raw) {
    const digits = String(raw).replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
  }

  function validate(nextDisplay) {
    if (!nextDisplay) {
      if (required) setError('Date is required');
      else setError('');
      return;
    }
    const iso = displayToIso(nextDisplay);
    if (!iso) {
      setError('Enter a valid date');
      return;
    }
    if (min && iso < min) {
      setError(`Date must be on or after ${isoToDisplay(min)}`);
      return;
    }
    if (max && iso > max) {
      setError(`Date must be on or before ${isoToDisplay(max)}`);
      return;
    }
    setError('');
  }

  return <span className="date-input-wrap">
    <input
      {...props}
      ref={inputRef}
      type="text"
      inputMode="numeric"
      placeholder="dd-mm-yyyy"
      value={display}
      onChange={event => {
        const raw = event.target.value;
        if (/^t$/i.test(raw.trim()) || /^today$/i.test(raw.trim())) {
          const today = todayIso();
          setDisplay(isoToDisplay(today));
          setError('');
          onChange?.(today);
          return;
        }
        const next = formatTyped(raw);
        setDisplay(next);
        const iso = displayToIso(next);
        if (iso) onChange?.(iso);
      }}
      onBlur={event => {
        validate(display);
        onBlur?.(event);
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          return;
        }
        onKeyDown?.(event);
      }}
      aria-invalid={Boolean(error)}
    />
    {error && <small className="date-input-error" role="alert">{error}</small>}
  </span>;
}
