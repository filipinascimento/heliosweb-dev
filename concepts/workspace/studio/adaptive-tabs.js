// The label decision uses the rendered buttons, including glyphs, gaps, font and touch padding.
export function mountAdaptiveTabs(list) {
  if (list.hidden) return;
  const tabs = [...list.children];
  const events = new AbortController();
  const options = { signal: events.signal };
  let tip, anchor, hovered, focused;

  function dismiss() {
    tip?.remove();
    tip = anchor = null;
  }
  function showCaption() {
    const tab = hovered || focused;
    if (!list.hasAttribute('data-icons-only') || !tab?.classList.contains('illustrated-tab')) {
      dismiss();
      return;
    }
    if (anchor === tab) return;
    dismiss();
    anchor = tab;
    tip = document.createElement('div');
    tip.className = 'tab-caption';
    tip.setAttribute('role', 'tooltip');
    tip.textContent = tab.getAttribute('aria-label');
    document.body.append(tip);
    const rect = tab.getBoundingClientRect();
    const label = tip.getBoundingClientRect();
    const x = rect.left + (rect.width - label.width) / 2;
    tip.style.left = Math.max(4, Math.min(x, innerWidth - label.width - 4)) + 'px';
    tip.style.top = (rect.bottom + label.height + 6 <= innerHeight
      ? rect.bottom + 4 : Math.max(4, rect.top - label.height - 4)) + 'px';
  }
  function fit() {
    if (!list.clientWidth) { dismiss(); return; }
    list.removeAttribute('data-icons-only');
    const style = getComputedStyle(list);
    const room = list.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const buttons = tabs.reduce((width, tab) => width + tab.getBoundingClientRect().width, 0);
    const gaps = (tabs.length - 1) * (parseFloat(style.columnGap) || 0);
    list.toggleAttribute('data-icons-only', buttons + gaps > room);
    dismiss();
    showCaption();
  }
  const observer = new ResizeObserver(fit);
  observer.observe(list);
  document.fonts.addEventListener('loadingdone', fit, options);
  list.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return;
    hovered = event.target.closest('[role=tab]');
    showCaption();
  }, options);
  list.addEventListener('pointerleave', () => { hovered = null; showCaption(); }, options);
  list.addEventListener('focusin', event => {
    focused = event.target.matches(':focus-visible') ? event.target : null;
    showCaption();
  }, options);
  list.addEventListener('focusout', () => { focused = null; showCaption(); }, options);
  list.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const current = tabs.indexOf(event.target);
    if (current < 0) return;
    const index = { ArrowLeft: current-1, ArrowRight: current+1, Home: 0, End: tabs.length-1 }[event.key];
    if (index == null) return;
    event.preventDefault();
    const next = tabs[(index + tabs.length) % tabs.length];
    next.focus();
    next.click();
    focused = next;
    hovered = null;
    showCaption();
  }, options);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') dismiss(); }, options);
  // The caption sits outside the scroll container to stay visible on docked and floating panels.
  document.addEventListener('scroll', dismiss, { capture: true, signal: events.signal });
  fit();
  return () => {
    observer.disconnect();
    events.abort();
    dismiss();
  };
}
