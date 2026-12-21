import { useEffect, useState } from 'react';
import { Download, MoreVertical, Share, X } from 'lucide-react';
import { Modal } from './ui';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// Not prefixed "ems:" on purpose: sign-out wipes those keys, but installation outlives a session.
const INSTALLED_KEY = 'ledger:pwaInstalled';
const DISMISSED_KEY = 'ledger:installBannerDismissed';
const BANNER_DISMISSED_EVENT = 'ledger:installBannerDismissed';

const isStandalone = () =>
  ['standalone', 'fullscreen', 'minimal-ui'].some((m) => window.matchMedia(`(display-mode: ${m})`).matches) ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const isMobile = () => isIOS() || /android|mobile/i.test(navigator.userAgent);

const flag = (key: string) => ({
  get: () => {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  },
  set: (on: boolean) => {
    try {
      if (on) localStorage.setItem(key, '1');
      else localStorage.removeItem(key);
    } catch {
      // storage unavailable; the state just isn't remembered
    }
  },
});
const installedFlag = flag(INSTALLED_KEY);
const dismissedFlag = flag(DISMISSED_KEY);

/**
 * Install state shared by the button and the banner.
 *  - installed: running as an installed app, `appinstalled` fired, or it was installed before (remembered)
 *  - Chrome/Edge/Android: the native prompt is used when the browser offers it
 *  - phones without a prompt (iOS, Firefox, Samsung…): `canInstall` stays true and `install()` opens step-by-step help
 *  - desktop browsers that don't offer a prompt: nothing to show
 */
function useInstall() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(() => isStandalone() || installedFlag.get());
  const [help, setHelp] = useState(false);

  useEffect(() => {
    if (isStandalone()) installedFlag.set(true);
    const mode = window.matchMedia('(display-mode: standalone)');
    const onMode = () => {
      if (isStandalone()) {
        installedFlag.set(true);
        setInstalled(true);
      }
    };
    const onPrompt = (e: Event) => {
      e.preventDefault();
      // The browser only offers installation when the app is not installed, so a remembered
      // "installed" flag is stale (e.g. the app was uninstalled).
      installedFlag.set(false);
      setInstalled(false);
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      installedFlag.set(true);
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

  const standalone = isStandalone();
  const canInstall = !standalone && (deferred !== null || (!installed && isMobile()));

  const install = async () => {
    if (!deferred) {
      setHelp(true);
      return;
    }
    const event = deferred;
    setDeferred(null); // the event is single-use
    await event.prompt();
    await event.userChoice;
  };

  return { canInstall, install, help, closeHelp: () => setHelp(false) };
}

function InstallHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ios = isIOS();
  return (
    <Modal open={open} onClose={onClose} title="Install Ledger" description="Add the app to your home screen for one-tap access.">
      {ios ? (
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>
            Open this page in <strong>Safari</strong>, then tap the <Share className="mx-1 inline h-4 w-4 align-text-bottom" aria-hidden />{' '}
            <strong>Share</strong> button.
          </li>
          <li>
            Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
          </li>
          <li>Open Ledger from your home screen.</li>
        </ol>
      ) : (
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>
            Open this page in <strong>Chrome</strong> and tap the <MoreVertical className="mx-1 inline h-4 w-4 align-text-bottom" aria-hidden />{' '}
            <strong>menu</strong>.
          </li>
          <li>
            Choose <strong>Install app</strong> (or <strong>Add to Home screen</strong>), then confirm.
          </li>
          <li>Open Ledger from your home screen.</li>
        </ol>
      )}
      <div className="mt-5 flex justify-end">
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Got it
        </button>
      </div>
    </Modal>
  );
}

/** Header/sidebar install button; hidden when the app is already installed. */
export function InstallButton({
  className = '',
  label = 'Install app',
  unlessBanner = false,
}: {
  className?: string;
  label?: string;
  /** On phones the banner already offers install; show this button only once the banner is dismissed. */
  unlessBanner?: boolean;
}) {
  const { canInstall, install, help, closeHelp } = useInstall();
  const [bannerDismissed, setBannerDismissed] = useState(() => dismissedFlag.get());
  useEffect(() => {
    const onDismiss = () => setBannerDismissed(true);
    window.addEventListener(BANNER_DISMISSED_EVENT, onDismiss);
    return () => window.removeEventListener(BANNER_DISMISSED_EVENT, onDismiss);
  }, []);
  if (!canInstall || (unlessBanner && !bannerDismissed)) return null;
  return (
    <>
      <button type="button" className={`btn btn-secondary btn-sm ${className}`} onClick={() => void install()}>
        <Download className="h-4 w-4" aria-hidden /> {label}
      </button>
      <InstallHelp open={help} onClose={closeHelp} />
    </>
  );
}

/** Dedicated phone install prompt (dismissible). Not shown on desktop or once installed. */
export function InstallBanner({ className = '' }: { className?: string }) {
  const { canInstall, install, help, closeHelp } = useInstall();
  const [dismissed, setDismissed] = useState(() => dismissedFlag.get());
  if (!canInstall || dismissed || !isMobile()) return null;
  return (
    <>
      <div className={`no-print flex items-center gap-3 rounded-2xl border border-line bg-brand-soft p-3 ${className}`} role="region" aria-label="Install app">
        <img src="/icons/icon-192.png" alt="" className="h-10 w-10 shrink-0 rounded-xl" width={40} height={40} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-brand-strong">Install Ledger</p>
          <p className="text-xs text-brand-strong/80">Open it like an app from your home screen.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm shrink-0" onClick={() => void install()}>
          Install
        </button>
        <button
          type="button"
          className="btn btn-ghost min-h-0 shrink-0 p-1.5"
          aria-label="Dismiss install prompt"
          onClick={() => {
            dismissedFlag.set(true);
            setDismissed(true);
            window.dispatchEvent(new Event(BANNER_DISMISSED_EVENT));
          }}
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <InstallHelp open={help} onClose={closeHelp} />
    </>
  );
}
