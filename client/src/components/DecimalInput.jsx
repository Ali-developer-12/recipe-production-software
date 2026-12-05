import React from 'react';

function cleanDecimalInput(value, maxDecimals) {
  const normalized = String(value).replace(/,/g, '.');
  let result = '';
  let hasSeparator = false;
  let decimals = 0;
  for (const character of normalized) {
    if (character >= '0' && character <= '9') {
      if (hasSeparator) {
        if (decimals >= maxDecimals) continue;
        decimals += 1;
      }
      result += character;
    } else if (character === '.' && !hasSeparator) {
      hasSeparator = true;
      result += character;
    }
  }
  return result;
}

export function normalizeDecimalInput(value) {
  const text = String(value);
  if (!text || text === '.') return '';
  const normalized = text.startsWith('.') ? `0${text}` : text;
  return normalized.endsWith('.') ? normalized.slice(0, -1) : normalized;
}

const DecimalInput = React.forwardRef(function DecimalInput({
  value, onChange, onBlur, onKeyDown, maxDecimals = 3, ...props
}, ref) {
  return <input
    {...props}
    ref={ref}
    type="text"
    inputMode="decimal"
    value={value}
    onChange={event => {
      const clean = cleanDecimalInput(event.target.value, maxDecimals);
      onChange?.({ ...event, target: { ...event.target, value: clean } });
    }}
    onBlur={event => {
      const normalized = normalizeDecimalInput(event.target.value);
      if (normalized !== event.target.value) {
        onChange?.({ ...event, target: { ...event.target, value: normalized } });
      }
      onBlur?.(event);
    }}
    onKeyDown={event => {
      if (event.key === 'Enter') {
        const normalized = normalizeDecimalInput(event.currentTarget.value);
        if (normalized !== event.currentTarget.value) {
          onChange?.({ ...event, target: { ...event.target, value: normalized } });
        }
      }
      onKeyDown?.(event);
    }}
  />;
});

export default DecimalInput;
