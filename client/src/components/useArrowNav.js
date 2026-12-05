import { useEffect, useRef } from 'react';

const fieldSelector = 'input:not(:disabled):not([readonly]):not([type="hidden"]):not([data-nav-skip]), select:not(:disabled):not([data-nav-skip]), textarea:not(:disabled):not([data-nav-skip]), [data-nav-field]:not(:disabled):not([data-nav-skip])';
const focusableSelector = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]';
const buttonGroups = '.phase5-modal-actions, .popup-actions, .formula-entry-actions, .print-toolbar > div';

function selectText(element) {
  if (element instanceof HTMLInputElement &&
      ['text', 'password', 'search', 'tel', 'url'].includes(element.type)) {
    element.select();
  }
}

function focusElement(element) {
  if (!element) return;
  element.focus();
  selectText(element);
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

      const target = event.target;
      if (!(target instanceof HTMLElement) || target.tagName === 'SELECT' ||
          target.closest('[role="listbox"], [role="option"], .phase5-picker-options, .phase5-copy-list, tr[tabindex]')) {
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
        }
        return;
      }

      const isField = target.matches(fieldSelector);
      if (!isField) return;
      const fieldRoot = target.closest('form') || root;
      const fields = [...fieldRoot.querySelectorAll(fieldSelector)].filter(element =>
        !element.closest('[aria-hidden="true"]'));
      const index = fields.indexOf(target);
      if (index < 0) return;

      let direction = 0;
      if (event.key === 'ArrowDown') direction = 1;
      if (event.key === 'ArrowUp') direction = -1;
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
          const atBoundary = event.key === 'ArrowRight'
            ? target.selectionStart === target.value.length && target.selectionEnd === target.value.length
            : target.selectionStart === 0 && target.selectionEnd === 0;
          if (atBoundary) direction = event.key === 'ArrowRight' ? 1 : -1;
        } else {
          direction = event.key === 'ArrowRight' ? 1 : -1;
        }
      }

      if (direction) {
        const next = fields[index + direction];
        if (next) {
          event.preventDefault();
          focusElement(next);
        }
        return;
      }

      if (event.key === 'Enter' && (target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement || target.hasAttribute('data-nav-field'))) {
        event.preventDefault();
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
