import type { LocalMemberView } from '@multica/dsh/api/team-data';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';

export function MemberProfileCard({ member, locale }: { member: LocalMemberView; locale: TeamLocale }) {
  const t = useTeamCopy();
  return <article className="multica-member-card">
    <div className="multica-member-avatar" aria-hidden="true">{member.name.slice(0, 1).toUpperCase()}</div>
    <div><h2>{member.name}</h2><p>{t.owner} · {t.localMode}</p></div>
    <dl className="multica-property-grid">
      <div><dt>{t.role}</dt><dd>{t.owner}</dd></div>
      <div><dt>{t.memberId}</dt><dd><code>{member.id}</code></dd></div>
    </dl>
  </article>;
}
