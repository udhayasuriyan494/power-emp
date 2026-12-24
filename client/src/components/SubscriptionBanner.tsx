import { addDays, isSubscriptionExpired, todayISO } from '@ems/shared';
import { useAuth } from '../lib/auth';
import { formatDate } from '../lib/format';

/** Warns admins a week ahead, and tells everyone in an expired organization why changes are refused. */
export function SubscriptionBanner() {
  const { user, isAdmin, isSuperNova } = useAuth();
  const endsAt = user?.organization?.subscriptionEndsAt;
  if (!endsAt || isSuperNova) return null;
  const expired = isSubscriptionExpired(user.organization);
  if (!expired && (!isAdmin || endsAt > addDays(todayISO(), 7))) return null;
  return (
    <div role="status" className={`no-print mb-5 rounded-xl px-4 py-3 text-sm font-medium ${expired ? 'bg-absent-soft text-absent' : 'bg-brand-soft text-brand-strong'}`}>
      {expired
        ? `The subscription expired on ${formatDate(endsAt)}. Records are read-only until it is renewed.`
        : `The subscription ends on ${formatDate(endsAt)}. Contact us to renew.`}
    </div>
  );
}
