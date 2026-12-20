/**
 * Netlify adds a fixed "Powered by Netlify" badge (iframe#nl-badge-frame) to new Free-plan projects.
 * It floats over the mobile tab bar, so expose its height as --badge-offset and let the layout
 * reserve that much room. If the badge is switched off in Netlify the variable is never set.
 */
export function trackNetlifyBadge(): () => void {
  const root = document.documentElement;
  const apply = () => {
    const badge = document.getElementById('nl-badge-frame');
    if (!badge) {
      root.style.removeProperty('--badge-offset');
      return;
    }
    const height = Math.ceil(badge.getBoundingClientRect().height) || 64;
    root.style.setProperty('--badge-offset', `${height}px`);
  };

  apply();
  const observer = new MutationObserver(apply);
  observer.observe(document.body, { childList: true });
  window.addEventListener('resize', apply);
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', apply);
    root.style.removeProperty('--badge-offset');
  };
}
