import { useEffect, useState } from 'react';
import { Download, Share } from 'lucide-react';
import { Modal } from './ui';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// Not prefixed "ems:" on purpose: sign-out wipes those keys, but installation outlives a session.
const INSTALLED_KEY = 'ledger:pwaInstalled';

const isStandalone = () =>
  ['standalone', 'fullscreen', 'minimal-ui'].some((m) => window.matchMedia(`(display-mode: ${m})`).matches) ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const storage = {
  get: () => {
    try {
      return localStorage.getItem(INSTALLED_KEY) === '1';
    } catch {
      return false;
    }
  },
  set: (installed: boolean) => {
    try {
      if (installed) localStorage.setItem(INSTALLED_KEY, '1');
      else localStorage.removeItem(INSTALLED_KEY);
    } catch {
      // storage unavailable; the state just isn't remembered
    }
  },
};

/**
 * Install entry point, hidden when the app is already installed:
 *  - running as an installed app (standalone display mode / iOS navigator.standalone);
 *  - `appinstalled` fired, or it was installed before (remembered);
 * Otherwise:
 *  - Chrome/Edge/Android: native install prompt via beforeinstallprompt;
 *  - iOS (no prompt API): a button explaining Share → Add to Home Screen.
 * Browsers that cannot install show nothing.
 */
export function InstallButton({ className = '', label = 'Install app' }: { className?: string; label?: string }) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(() => isStandalone() || storage.get());
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isStandalone()) storage.set(true);
    const mode = window.matchMedia('(display-mode: standalone)');
    const onMode = () => {
      if (isStandalone()) {
        storage.set(true);
        setInstalled(true);
      }
    };
    const onPrompt = (e: Event) => {
      e.preventDefault();
      // The browser only offers installation when the app is not installed, so a remembered
      // "installed" flag is stale (e.g. the app was uninstalled).
      storage.set(false);
      setInstalled(false);
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      storage.set(true);
      setInstalled(true);
      setDeferred(null);
    };
    mode.addEventListener('change', onMode);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      mode.removeEventListener('change', onMode);
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isStandalone()) return null;
  const nativePrompt = deferred !== null;
  const showIOSHelp = !nativePrompt && !installed && isIOS();
  if (!nativePrompt && !showIOSHelp) return null;

  const install = async () => {
    if (busy || !deferred) return;
    setBusy(true);
    const event = deferred;
    setDeferred(null); // the event is single-use
    try {
      await event.prompt();
      await event.userChoice;
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={`btn btn-secondary btn-sm ${className}`}
        onClick={nativePrompt ? install : () => setHelp(true)}
        aria-disabled={busy}
      >
        <Download className="h-4 w-4" aria-hidden /> {label}
      </button>
      <Modal open={help} onClose={() => setHelp(false)} title="Install Ledger" description="Add the app to your home screen for one-tap access.">
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>
            Tap the <Share className="mx-1 inline h-4 w-4 align-text-bottom" aria-hidden /> <strong>Share</strong> button in Safari.
          </li>
          <li>
            Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
          </li>
          <li>Open Ledger from your home screen.</li>
        </ol>
        <div className="mt-5 flex justify-end">
          <button type="button" className="btn btn-primary" onClick={() => setHelp(false)}>
            Got it
          </button>
        </div>
      </Modal>
    </>
  );
}
