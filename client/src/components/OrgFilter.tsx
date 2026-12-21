import { useQuery } from '@tanstack/react-query';
import type { OrganizationDto } from '@ems/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

// SuperNova-only organization dropdown; renders nothing for other roles.
export function OrgFilter({ value, onChange, className = '' }: { value: string; onChange: (v: string) => void; className?: string }) {
  const { isSuperNova } = useAuth();
  const orgs = useQuery({ queryKey: ['organizations'], queryFn: () => api.get<{ items: OrganizationDto[] }>('/organizations'), enabled: isSuperNova });
  if (!isSuperNova) return null;
  return (
    <select className={`field no-print sm:w-56 ${className}`} aria-label="Filter by organization" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">All organizations</option>
      {(orgs.data?.items ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );
}
