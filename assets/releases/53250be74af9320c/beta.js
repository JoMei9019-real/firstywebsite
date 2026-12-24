import { github, compareReleaseVersions, repoURL, betaBuilds, betaSeries, isExpired, isReleasedBeta, artifactURL, formatBytes } from './github.js';
import { escapeHTML as e, safeURL, date, download, arrow, initTheme } from './shared.js';
import { t, time, errorMessage, initLanguage } from './i18n.js';
initLanguage();
initTheme();
const list = document.querySelector('#build-list');
const status = document.querySelector('#beta-status');
const filters = document.querySelector('#version-filters');
const heading = document.querySelector('#series-heading');
const releaseLink = document.querySelector('#series-release');
const search = document.querySelector('#build-search');
const older = document.querySelector('#load-older');
const refresh = document.querySelector('#refresh-builds');
const range = document.querySelector('#build-range');
let runs = [], artifacts = [], series = [], version = null, busy = false, page = 1, moreRuns = false, moreArtifacts = false;
let lastSync = null, lastError = null, stableTag = filters.dataset.stable;
const pageSize = 100;
const root = repoURL('AirPort-RTW');
const versionLabel = value => value === 'other' ? t('Other builds') : value;
const buildCount = count => t(count === 1 ? '{count} build' : '{count} builds', { count });

function renderStatus() {
  status.classList.toggle('warning', Boolean(lastError || lastSync?.stale));
  status.textContent = lastError ? errorMessage(lastError) : lastSync?.stale ? t('Cached data. Live updates from GitHub are currently unavailable.') : lastSync ? t('Checked GitHub · {time}', { time: time(lastSync.time) }) : t('Checking test builds on GitHub …');
}
function renderFilters() {
  filters.setAttribute('aria-busy', 'false');
  filters.hidden = series.length < 2;
  filters.innerHTML = series.map(group => {
    const label = versionLabel(group.version);
    const active = version === group.version;
    return `<button class="version-card ${active ? 'active' : ''}" data-version="${e(group.version)}" aria-pressed="${active}" aria-controls="build-list">
      <span class="guide-sr-only">${t(group.version === 'other' ? 'UNVERSIONED' : 'BETA SERIES')}</span>
      <strong>${e(label)}</strong> <span>${buildCount(group.builds.length)}</span>
    </button>`;
  }).join('');
}
function renderBuild({ run, artifact: a }, index, expanded) {
  const expired = isExpired(a);
  const title = run.display_title || run.head_commit?.message?.split('\n')[0] || t('Build without a description');
  const label = index ? `<span class="outdated-label">${t('Outdated')}</span>` : `<span class="latest-build-label">${t('Latest in series')}</span>`;
  const action = expired ? `<span class="expired-label">${t('Artifact expired')}</span>`
    : `<a class="button ${index ? 'secondary' : 'primary'}" href="${artifactURL(run.id, a.id)}" target="_blank" rel="noopener noreferrer">${download} ${t('Download artifact')}</a>`;
  return `<article class="build-card">
    <div class="build-header"><div>
      <div class="build-badges"><h3>${e(a.name)}</h3>${label}</div>
      <p class="build-meta">${e(date(a.created_at))} · ${formatBytes(a.size_in_bytes)}</p>
    </div>${action}</div>
    <details data-build="${e(a.id)}"${expanded ? ' open' : ''}>
      <summary>${t('Build details')}<span class="guide-sr-only">${e(a.name)}</span></summary>
      <p>${e(title)}</p>
      <div class="build-meta">${t('Branch:')} ${e(run.head_branch)} · <a href="${root}/commit/${e(run.head_sha)}" target="_blank" rel="noopener noreferrer">${e(run.head_sha?.slice(0, 7))} ${arrow}</a></div>
      <div class="build-footer"><span>${t(expired ? 'Expired on' : 'Available until')} ${e(date(a.expires_at))} · ${t('GitHub sign-in required')}</span>
      <a class="text-link" href="${e(safeURL(run.html_url))}" target="_blank" rel="noopener noreferrer">${t('View build & changes')} ${arrow}</a></div>
    </details>
  </article>`;
}
function render() {
  const query = search.value.toLowerCase().trim();
  const selected = series.find(group => group.version === version);
  const entries = selected?.builds || [];
  const visible = entries.filter(({ run, artifact }) => `${run.display_title} ${run.head_sha} ${run.head_branch} ${artifact.name}`.toLowerCase().includes(query));
  heading.textContent = selected ? t('{version} beta builds', { version: versionLabel(version) }) : t('Beta builds');
  releaseLink.hidden = Boolean(selected) || !stableTag;
  search.disabled = !selected;
  heading.hidden = !selected;
  list.setAttribute('aria-busy', 'false');
  if (lastError && !series.length) {
    list.innerHTML = `<div class="release-placeholder"><span class="empty-symbol" aria-hidden="true">${arrow}</span><h3>${t('Could not load the builds.')}</h3><p>${e(errorMessage(lastError))}</p><a class="button secondary" href="${root}/actions/workflows/native-build.yml" target="_blank" rel="noopener noreferrer">${t('Open GitHub Actions')} ${arrow}</a></div>`;
  } else if (!visible.length) {
    list.innerHTML = `<div class="release-placeholder"><span class="empty-symbol wifi-symbol" aria-hidden="true"></span><h3>${t(selected ? 'No matching builds.' : 'No current beta builds available.')}</h3><p>${t(selected ? 'Try a different search or version series.' : 'New beta series will appear here after a successful build.')}</p><a class="button secondary" href="${root}/actions/workflows/native-build.yml" target="_blank" rel="noopener noreferrer">${t('View workflow on GitHub')} ${arrow}</a></div>`;
  } else {
    const expanded = new Set([...document.querySelectorAll('[data-build][open]')].map(el => el.dataset.build));
    list.innerHTML = visible.map(entry => renderBuild(entry, entries.indexOf(entry), expanded.has(String(entry.artifact.id)))).join('');
  }
  range.hidden = !selected;
  older.hidden = !(moreRuns || moreArtifacts);
  range.textContent = t('{visible} of {total} builds · Newest first', { visible: visible.length, total: entries.length });
}
function mergeById(previous, next) {
  return [...new Map([...previous, ...next].map(item => [item.id, item])).values()];
}
async function load({ force = false, append = false, background = false } = {}) {
  if (busy) return;
  busy = true; refresh.disabled = true; older.disabled = true;
  const nextPage = append ? page + 1 : 1;
  const queries = [
    append && !moreRuns ? Promise.resolve(null) : github(`/AirPort-RTW/actions/workflows/native-build.yml/runs?per_page=${pageSize}&page=${nextPage}`, { force }),
    append && !moreArtifacts ? Promise.resolve(null) : github(`/AirPort-RTW/actions/artifacts?per_page=${pageSize}&page=${nextPage}`, { force }),
  ];
  try {
    const [runResult, artifactResult, releaseResult] = await Promise.all([...queries, github('/AirPort-RTW/releases/latest', { force }).catch(() => null)]);
    const release = releaseResult?.data;
    if (release?.tag_name && !release.draft && !release.prerelease &&
        (!stableTag || compareReleaseVersions(release.tag_name, stableTag) > 0)) {
      stableTag = release.tag_name;
    }
    const keepOlder = background && page > 1;
    runs = append || keepOlder ? mergeById(runs, runResult?.data.workflow_runs || []) : runResult.data.workflow_runs;
    artifacts = append || keepOlder ? mergeById(artifacts, artifactResult?.data.artifacts || []) : artifactResult.data.artifacts;
    if (!keepOlder) {
      if (runResult) moreRuns = runResult.data.workflow_runs.length === pageSize;
      if (artifactResult) moreArtifacts = artifactResult.data.artifacts.length === pageSize;
      page = nextPage;
    }
    series = betaSeries(betaBuilds(runs, artifacts))
      .filter(group => !isReleasedBeta(group.version, stableTag));
    // Preserve the selection while its series is still visible.
    if (!series.some(group => group.version === version)) {
      const byDate = [...series].sort((a, b) => Date.parse(b.builds[0].run.created_at) - Date.parse(a.builds[0].run.created_at));
      const current = byDate.find(group => group.version !== 'other');
      version = (current || byDate[0])?.version || null;
      search.value = '';
    }
    lastSync = { stale: runResult?.stale || artifactResult?.stale, time: runResult?.time || artifactResult?.time };
    lastError = null;
    renderStatus(); renderFilters(); render();
  } catch (error) {
    lastError = error;
    renderStatus(); renderFilters(); render();
  } finally { busy = false; refresh.disabled = false; older.disabled = false; }
}
filters.addEventListener('click', event => {
  const button = event.target.closest('[data-version]');
  if (!button || button.dataset.version === version || !series.some(group => group.version === button.dataset.version)) return;
  version = button.dataset.version;
  search.value = '';
  renderFilters(); render();
  filters.querySelector(`[data-version="${version}"]`)?.focus();
});
search.addEventListener('input', render);
refresh.addEventListener('click', () => load({ force: true }));
older.addEventListener('click', () => load({ append: true }));
document.addEventListener('languagechange', () => {
  renderStatus(); renderFilters();
  if (lastSync || lastError) render();
});
load();
setInterval(() => { if (!document.hidden) load({ background: true }); }, 10 * 60 * 1000);
// Avoid replacing the focused row every minute when nothing has expired.
setInterval(() => {
  if (!document.hidden && artifacts.some(a => !a.expired && isExpired(a))) {
    for (const artifact of artifacts) if (isExpired(artifact)) artifact.expired = true;
    render();
  }
}, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load({ background: true }); });
