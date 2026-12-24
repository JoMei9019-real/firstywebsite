import { compareReleaseVersions, github } from './github.js';
import { t, locale } from './i18n.js';
export const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export function safeURL(value, base = 'https://github.com/') {
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' ? url.href : '#';
  } catch { return '#'; }
}
export function date(value, options = {}) {
  return new Date(value).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric', ...options });
}
export const arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg>';
export const download = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5"/></svg>';

// Render a deliberately small Markdown subset. Raw HTML is always text.
function inline(source, base) {
  const tokens = [];
  const token = html => `\u0000${tokens.push(html) - 1}\u0000`;
  let text = String(source).replace(/\u0000/g, '');
  text = text.replace(/`([^`]+)`/g, (_, code) => token(`<code>${escapeHTML(code)}</code>`));
  text = text.replace(/!?\[([^\]]+)\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g, (_, label, url) => {
    return token(`<a href="${escapeHTML(safeURL(url, base))}" target="_blank" rel="noopener noreferrer">${escapeHTML(label)}</a>`);
  });
  text = escapeHTML(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return text.replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[Number(i)]);
}
export function markdown(source, base) {
  const lines = String(source || t('No release notes were provided for this version.')).replace(/\r/g, '').split('\n');
  let html = '', paragraph = [], list = '', itemLines = [], code = null;
  const flush = () => { if (paragraph.length) { html += `<p>${inline(paragraph.join(' '), base)}</p>`; paragraph = []; } };
  const flushItem = () => { if (itemLines.length) { html += `<li>${inline(itemLines.join(' '), base)}</li>`; itemLines = []; } };
  const closeList = () => { flushItem(); if (list) { html += `</${list}>`; list = ''; } };
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      flush(); closeList();
      if (code !== null) { html += `<pre><code>${escapeHTML(code.join('\n'))}</code></pre>`; code = null; }
      else code = [];
      continue;
    }
    if (code !== null) { code.push(line); continue; }
    const heading = line.match(/^#{1,6}\s+(.+)/);
    const item = line.match(/^\s*(?:([-*+])|\d+\.)\s+(.+)/);
    if (!line.trim()) { flush(); closeList(); }
    else if (heading) { flush(); closeList(); html += `<h4>${inline(heading[1], base)}</h4>`; }
    else if (item) {
      flush(); const next = item[1] ? 'ul' : 'ol';
      if (list !== next) { closeList(); html += `<${next}>`; list = next; }
      else flushItem();
      itemLines = [item[2]];
    } else if (/^>\s?/.test(line)) { flush(); closeList(); html += `<blockquote>${inline(line.replace(/^>\s?/, ''), base)}</blockquote>`; }
    else if (list) itemLines.push(line.trim());
    else paragraph.push(line);
  }
  flush(); closeList();
  if (code !== null) html += `<pre><code>${escapeHTML(code.join('\n'))}</code></pre>`;
  return html;
}

export function initTheme() {
  const select = document.querySelector('[data-theme-select]');
  const root = document.documentElement;
  const update = () => { if (select) select.value = root.dataset.appearance || 'system'; };
  select?.addEventListener('change', () => {
    root.dataset.appearance = select.value;
    document.dispatchEvent(new Event('appearancechange'));
    update();
  });
  document.addEventListener('themechange', update);
  document.addEventListener('languagechange', update);
  update();
  // Navigation can wrap at larger text sizes. Keep fragment targets below it.
  const header = document.querySelector('.header');
  if (header && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      root.style.setProperty('--header-offset', Math.ceil(header.getBoundingClientRect().height) + 20 + 'px');
    }).observe(header);
  }
  const year = document.querySelector('[data-year]');
  if (year) year.textContent = new Date().getFullYear();
}


// Keep the download and instructions pinned to the same release.
export async function checkGuideRelease() {
  const notice = document.querySelector('[data-guide-release]');
  if (!notice) return;
  try {
    const { data } = await github(`/${notice.dataset.guideRelease}/releases/latest`);
    const comparison = compareReleaseVersions(data.tag_name, notice.dataset.guideVersion);
    notice.hidden = data.draft || data.prerelease || comparison === null || comparison <= 0;
  } catch {
    // The versioned guide and its download remain available offline.
  }
}

// Fragment links work as a regular table of contents without JavaScript.
// Keep old step, platform and help URLs addressable inside their new topics.
export function initGuideNavigation() {
  const links = [...document.querySelectorAll('.guide-nav a')];
  const panels = [...document.querySelectorAll('[data-guide-panel]')];
  if (!panels.length) return;
  const nav = document.querySelector('.guide-nav');
  // Let a wrapped topic bar scroll offscreen at very large text sizes.
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => nav.classList.toggle('is-tall', nav.offsetHeight > 80)).observe(nav);
  }
  const layout = nav.closest('.guide-layout');
  const header = document.querySelector('.header');
  function showTopic() {
    const target = document.getElementById(location.hash.slice(1));
    const section = target?.closest('[data-guide-panel]') || panels[0];
    for (const panel of panels) panel.hidden = panel !== section;
    for (const link of links) {
      if (link.hash === '#' + section.id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    const platform = target?.closest('[data-os-panel]');
    if (platform) {
      const select = document.querySelector('#airport-os');
      select.value = platform.dataset.osPanel;
      select.dispatchEvent(new Event('change'));
    }
    if (!target || !section.contains(target)) return;
    const topic = target === section;
    const disclosure = target.closest('details');
    if (disclosure) disclosure.open = true;
    const focus = topic ? section.querySelector('h2') : disclosure?.querySelector('summary') || target;
    focus.focus({ preventScroll: true });
    // On small screens the guide navigation stays within reach above
    // the selected topic, even when arriving via an old fragment URL.
    if (topic && layout.getBoundingClientRect().top >= header.getBoundingClientRect().bottom) return;
    const destination = topic ? layout : target;
    destination.scrollIntoView({ behavior: 'instant', block: 'start' });
  }
  window.addEventListener('hashchange', showTopic);
  nav.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (link && link.hash === location.hash) {
      event.preventDefault();
      showTopic();
    }
  });
  showTopic();
}
