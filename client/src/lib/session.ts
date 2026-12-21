import { useEffect, useRef } from 'react';
import { ApiError, api, notifyClosing, onApiActivity } from './api';

export const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
// The server session slides forward on each request; real-world activity that makes no request
// (typing, scrolling) pings it at most this often so the two clocks stay in step.
const KEEPALIVE_MS = 2 * 60 * 1000;
const CHECK_MS = 15 * 1000;
const SESSION_CHECK_MS = 10 * 1000;
const WRITE_THROTTLE_MS = 5 * 1000;

const ACTIVITY_KEY = 'ems:lastActivity';
const CLOSING_KEY = 'ems:tabClosing';
const DOM_ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'click', 'keydown', 'scroll', 'wheel', 'touchstart'] as const;

const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches;

/** Removes every auth-related trace the browser can reach: session/local storage, readable cookies and the app-shell cache. */
export function clearClientAuthState() {
  try {
    sessionStorage.clear();
    for (const key of Object.keys(localStorage)) if (key.startsWith('ems:')) localStorage.removeItem(key);
  } catch {
    // storage can be unavailable (private mode / blocked); nothing to clear then
  }
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0].trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
  if ('caches' in window) {
    void caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .catch(() => undefined);
  }
}

function sharedActivity(): number {
  try {
    return Number(localStorage.getItem(ACTIVITY_KEY)) || 0;
  } catch {
    return 0;
  }
}

/**
 * While `active`: signs out after 10 minutes without activity (mouse, keyboard, touch, scroll or API
 * calls, shared across tabs), keeps the server session alive while the user is active, and cuts the
 * cookie short when the page closes. `onIdle` runs on timeout; `onEnded` when the session ended elsewhere.
 */
export function useSessionGuard(active: boolean, handlers: { onIdle: () => void; onEnded: () => void }) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!active) return;
    let last = Date.now();
    let lastWrite = 0;
    let lastPing = Date.now();
    let stopped = false;

    const touch = () => {
      last = Date.now();
      if (last - lastWrite < WRITE_THROTTLE_MS) return;
      lastWrite = last;
      try {
        localStorage.setItem(ACTIVITY_KEY, String(last));
      } catch {
        // ignore
      }
    };
    const ping = () => {
      lastPing = Date.now();
      api.get('/auth/me').catch((e) => {
        if (e instanceof ApiError && e.status === 401 && !stopped) handlersRef.current.onEnded();
      });
    };
    // Detects a newer sign-in on another device without counting as activity or extending the session
    const checkSession = async () => {
      if (stopped || document.visibilityState === 'hidden') return;
      try {
        const res = await fetch('/api/auth/session-check', { credentials: 'same-origin', cache: 'no-store' });
        if (res.status === 401 && !stopped) {
          stopped = true;
          handlersRef.current.onEnded();
        }
      } catch {
        // offline; retry on the next tick
      }
    };
    const onFocus = () => void checkSession();
    const onUserActivity = () => {
      touch();
      if (Date.now() - lastPing > KEEPALIVE_MS) ping();
    };
    const checkIdle = () => {
      if (stopped || Date.now() - Math.max(last, sharedActivity()) < IDLE_TIMEOUT_MS) return;
      stopped = true;
      handlersRef.current.onIdle();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === ACTIVITY_KEY && e.newValue === null && !stopped) {
        // Another tab signed out (it clears our keys); follow it
        stopped = true;
        handlersRef.current.onEnded();
      } else if (e.key === CLOSING_KEY && e.newValue) {
        // Another tab is closing and shortened the shared cookie; renew it for this still-open tab
        window.setTimeout(ping, 1500);
      }
    };
    const onPageHide = () => {
      if (stopped) return;
      try {
        localStorage.setItem(CLOSING_KEY, String(Date.now()));
      } catch {
        // ignore
      }
      notifyClosing();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        touch();
        ping();
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'hidden') {
        // Phones don't reliably fire pagehide when the app is swiped away, so leaving the app is treated
        // like closing it: the cookie is cut to a short grace period and lapses if the app doesn't come back.
        if (isTouchDevice() && !stopped) notifyClosing();
        return;
      }
      if (stopped) return;
      checkIdle();
      void checkSession();
      // Coming back within the grace period renews the session; after it, this 401s and signs out.
      if (isTouchDevice() && !stopped) {
        touch();
        ping();
      }
    };

    touch();
    const timer = window.setInterval(checkIdle, CHECK_MS);
    const sessionTimer = window.setInterval(() => void checkSession(), SESSION_CHECK_MS);
    window.addEventListener('focus', onFocus);
    const offApi = onApiActivity(touch);
    for (const ev of DOM_ACTIVITY_EVENTS) window.addEventListener(ev, onUserActivity, { passive: true });
    window.addEventListener('storage', onStorage);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.clearInterval(sessionTimer);
      window.removeEventListener('focus', onFocus);
      offApi();
      for (const ev of DOM_ACTIVITY_EVENTS) window.removeEventListener(ev, onUserActivity);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [active]);
}
