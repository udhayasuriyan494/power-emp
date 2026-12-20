import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Shows an install button only when the browser can actually install the app
 * (Chrome/Edge/Android via beforeinstallprompt). Hidden elsewhere – iOS users
 * install through Share → Add to Home Screen.
 */
export function InstallButton({ className = '', label = 'Install app' }: { className?: string; label?: string }) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferred(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!deferred) return null;

  const install = async () => {
    if (busy) return;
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
    <button type="button" className={`btn btn-secondary btn-sm ${className}`} onClick={install} aria-disabled={busy}>
      <Download className="h-4 w-4" aria-hidden /> {label}
    </button>
  );
}
