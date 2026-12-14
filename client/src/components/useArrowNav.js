import { useEffect, useRef } from 'react';

const fieldSelector = 'input:not(:disabled):not([readonly]):not([type="hidden"]):not([data-nav-skip]), select:not(:disabled):not([data-nav-skip]), textarea:not(:disabled):not([data-nav-skip]), [data-nav-field]:not(:disabled):not([data-nav-skip])';
const focusableSelector = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]';
const buttonGroups = '.phase5-modal-actions, .popup-actions, .formula-entry-actions, .print-toolbar > div';
const rowSelector = 'tr[tabindex="0"], [role="option"][tabindex="0"], [role="menuitem"][tabindex="0"]';

function selectText(element) {
  if (element instanceof HTMLInputElement &&
      ['text', 'password', 'search', 'tel', 'url'].includes(element.type)) {
    element.select();
  }
}

function focusElement(element) {
  if (!element) return;
  element.focus();
  element.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  selectText(element);
}

function nearestInDirection(root, current, key) {
  const origin = current.getBoundingClientRect();
  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
  const sign = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
  const originPrimary = horizontal ? origin.left + origin.width / 2 : origin.top + origin.height / 2;
  const originPerpendicularStart = horizontal ? origin.top : origin.left;
  const originPerpendicularEnd = horizontal ? origin.bottom : origin.right;
  const candidates = [...root.querySelectorAll(focusableSelector)]
    .filter(element => element !== current && element.getClientRects().length &&
      !(current.matches(rowSelector) && element.closest(rowSelector) === current));
  const scored = candidates.map(element => {
    const rect = element.getBoundingClientRect();
    const primary = horizontal ? rect.left + rect.width / 2 : rect.top + rect.height / 2;
    const distance = (primary - originPrimary) * sign;
    if (distance <= 0) return null;
    const perpendicularStart = horizontal ? rect.top : rect.left;
    const perpendicularEnd = horizontal ? rect.bottom : rect.right;
    const overlaps = perpendicularStart <= originPerpendicularEnd &&
      perpendicularEnd >= originPerpendicularStart;
    const perpendicularCenter = horizontal ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
    const originPerpendicularCenter = horizontal
      ? origin.top + origin.height / 2 : origin.left + origin.width / 2;
    return { element, overlaps, distance, offset: Math.abs(perpendicularCenter - originPerpendicularCenter) };
  }).filter(Boolean);
  scored.sort((a, b) => Number(b.overlaps) - Number(a.overlaps) ||
    a.distance - b.distance || a.offset - b.offset);
  return scored[0]?.element || null;
}

export default function useArrowNav(rootRef, {
  onEscape, trapTab = true, autoFocus = false, active = true
} = {}) {
  const callbacks = useRef({ onEscape });
  callbacks.current = { onEscape };

  useEffect(() => {
    if (!active) return undefined;
    const root = rootRef.current;
    if (!root) return undefined;
    if (autoFocus) {
      const preferred = root.querySelector('[data-autofocus]');
      focusElement(preferred || root.querySelector(fieldSelector) ||
        root.querySelector('.primary') || root.querySelector(focusableSelector));
    }

    const handleKeyDown = event => {
      if (event.defaultPrevented) return;
      const activeDialog = event.target.closest?.('[role="dialog"]');
      if (activeDialog && activeDialog !== root) return;
      const target = event.target;
      const keyboardManaged = target instanceof HTMLElement &&
        target.hasAttribute('data-keyboard-managed');
      if (keyboardManaged &&
          ['Escape', 'Enter', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'F4'].includes(event.key)) return;

      if (event.key === 'Escape') {
        if (callbacks.current.onEscape) {
          event.preventDefault();
          event.stopPropagation();
          callbacks.current.onEscape();
        }
        return;
      }

      if (event.key === 'Tab' && trapTab) {
        const nodes = [...root.querySelectorAll(focusableSelector)];
        const current = nodes.indexOf(document.activeElement);
        const next = event.shiftKey
          ? (current <= 0 ? nodes.length - 1 : current - 1)
          : (current === nodes.length - 1 ? 0 : current + 1);
        if (nodes.length) {
          event.preventDefault();
          focusElement(nodes[next]);
        }
        return;
      }

      if (!(target instanceof HTMLElement) ||
          target.closest('[role="listbox"], .phase5-picker-options, .phase5-copy-list')) {
        return;
      }
      if (keyboardManaged) return;
      if (event.key === 'Enter' && target.hasAttribute('data-enter-managed')) return;
      if (event.shiftKey &&
          (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
          ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      if (target.tagName === 'SELECT') {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          const next = nearestInDirection(root, target, event.key);
          if (next) {
            event.preventDefault();
            focusElement(next);
          }
        }
        return;
      }

      const group = target.closest(buttonGroups);
      if (group && target.tagName === 'BUTTON' && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
        const buttons = [...group.querySelectorAll('button:not(:disabled)')];
        const index = buttons.indexOf(target);
        const nextIndex = index + (event.key === 'ArrowRight' ? 1 : -1);
        if (nextIndex >= 0 && nextIndex < buttons.length) {
          event.preventDefault();
          focusElement(buttons[nextIndex]);
          return;
        }
      }

      const isField = target.matches(fieldSelector);
      if (isField && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        const fieldRoot = target.closest('form') || root;
        const fields = [...fieldRoot.querySelectorAll(fieldSelector)].filter(element =>
          !element.closest('[aria-hidden="true"]'));
        const index = fields.indexOf(target);
        const next = fields[index + (event.key === 'ArrowDown' ? 1 : -1)];
        if (next) {
          event.preventDefault();
          focusElement(next);
          return;
        }
      }

      if (isField && ['ArrowRight', 'ArrowLeft'].includes(event.key)) {
        if (target instanceof HTMLInputElement && ['text', 'password', 'search', 'tel', 'url', 'email'].includes(target.type) ||
            target instanceof HTMLTextAreaElement) {
          const atBoundary = event.key === 'ArrowRight'
            ? target.selectionEnd === target.value.length
            : target.selectionStart === 0;
          if (!atBoundary) return;
        }
      }

      if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
        const currentRow = target.matches(rowSelector) ? target : target.closest(rowSelector);
        const navigationRoot = target.closest('[role="dialog"]') || root;
        const next = nearestInDirection(navigationRoot, currentRow || target, event.key);
        if (next) {
          event.preventDefault();
          focusElement(next);
        }
        return;
      }

      if (event.key === 'Enter' && isField && (target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement || target.hasAttribute('data-nav-field'))) {
        event.preventDefault();
        const fieldRoot = target.closest('form') || root;
        const fields = [...fieldRoot.querySelectorAll(fieldSelector)].filter(element =>
          !element.closest('[aria-hidden="true"]'));
        const index = fields.indexOf(target);
        const next = fields[index + 1];
        if (next) {
          focusElement(next);
        } else {
          const form = target.closest('form');
          if (form) form.requestSubmit();
          else root.querySelector('.primary')?.click();
        }
      }
    };

    root.addEventListener('keydown', handleKeyDown);
    return () => root.removeEventListener('keydown', handleKeyDown);
  }, [rootRef, trapTab, autoFocus, active]);
}
