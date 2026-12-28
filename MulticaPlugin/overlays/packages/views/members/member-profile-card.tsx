import type { LocalMemberView } from '@multica/dsh/api/team-data';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { PropertyGrid } from '@multica/dsh/ui/Section';

export function MemberProfileCard({ member }: { member: LocalMemberView; locale: TeamLocale }) {
  const t = useTeamCopy();
  return <article className="multica-member-card">
    <div className="multica-member-avatar" aria-hidden="true">{member.name.slice(0, 1).toUpperCase()}</div>
    <div><h2>{member.name}</h2><p>{t.owner} · {t.localMode}</p></div>
    <PropertyGrid items={[{ label: t.role, value: t.owner }, { label: t.memberId, value: <code>{member.id}</code> }]} />
  </article>;
}
