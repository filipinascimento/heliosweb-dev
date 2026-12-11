import { desktopLayout } from './workspace-layout.js';

// The label decision uses the rendered buttons, including glyphs, gaps, font and touch padding.
export function mountAdaptiveTabs(list) {
  if (list.hidden) return;
  const tabs = [...list.children];
  const head = list.parentElement;
  const panel = head.closest('.module');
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
    if (!head.clientWidth || (document.body.dataset.sheet === 'peek' && !list.offsetWidth)) {
      dismiss();
      return;
    }
    // Try real header contents at their intrinsic size. Host tabs may use custom
    // labels, optional icons, localized names or a different number of actions.
    const horizontal = desktopLayout.matches && panel.matches('[data-dock=top],[data-dock=bottom]')
      && head.clientWidth >= 580;
    head.dataset.tabLayout = horizontal ? 'inline' : 'stacked';
    list.removeAttribute('data-icons-only');
    if (horizontal && head.scrollWidth > head.clientWidth) {
      list.setAttribute('data-icons-only', '');
      if (head.scrollWidth > head.clientWidth) head.dataset.tabLayout = 'stacked';
    }
    if (head.dataset.tabLayout === 'stacked') {
      list.removeAttribute('data-icons-only');
      list.toggleAttribute('data-icons-only', list.scrollWidth > list.clientWidth);
    }
    dismiss();
    showCaption();
  }
  // The available width belongs to the whole panel. The list itself shrinks
  // when condensed, so observing its width would feed its own layout back in.
  let measured;
  let frame;
  function requestFit() {
    if (frame != null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      fit();
    });
  }
  const observer = new ResizeObserver(([entry]) => {
    if (measured !== entry.contentRect.width) {
      measured = entry.contentRect.width;
      requestFit();
    }
  });
  observer.observe(panel);
  const placement = new MutationObserver(requestFit);
  placement.observe(panel, {attributes:true, attributeFilter:['data-dock']});
  desktopLayout.addEventListener('change', requestFit, options);
  const touchLayout = matchMedia('(pointer:coarse), (max-width:800px), (max-width:1000px) and (max-height:500px)');
  touchLayout.addEventListener('change', requestFit, options);
  document.fonts.addEventListener('loadingdone', requestFit, options);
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
    placement.disconnect();
    cancelAnimationFrame(frame);
    events.abort();
    dismiss();
  };
}
