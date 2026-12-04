import { DUSK_DESIGN_ID, type DuskCard, type DuskParty } from '@shared/duskRoster';
import { ArrowLeft, ChevronRight, Pencil } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useUsableProviders } from '@/stores/modelDirectory/useProviders';
import { useSettingsStore } from '@/stores/settings';
import { useRoleNotes } from './DuskProfileDetails';
import { DuskStamp, duskArtwork, type useDuskArtLibrary } from './DuskRosterArt';
import { type WindowChromeKind, WindowControls } from './WindowChrome';

type ProfilePair = [label: string, value: string | undefined];

export function DuskMemberProfile({
  member,
  party,
  library,
  chromeKind,
  onBack,
  onEdit,
}: {
  member: DuskCard;
  party: DuskParty;
  library: ReturnType<typeof useDuskArtLibrary>;
  chromeKind: WindowChromeKind;
  onBack: () => void;
  onEdit: () => void;
}) {
  const [view, setView] = useState<'work' | 'person'>('work');
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const notes = useRoleNotes(member);
  const portrait = duskArtwork(member, library)?.portrait;
  const profile = member.profile;
  const baseModel = useSettingsStore((state) => state.defaultModel);
  const model = member.model ?? party.model ?? baseModel;
  const entry = useUsableProviders()
    .find((provider) => provider.id === model?.providerId)
    ?.models.find((row) => row.id === model?.modelId);
  const modelName = entry?.label || model?.modelId;
  const contract: ProfilePair[] = [
    ['交付什么', profile?.deliverable],
    ['怎样算完成', profile?.acceptance],
    ['下一棒给谁', profile?.handoff],
  ];
  const character: ProfilePair[] = [
    ['性格', profile?.personality],
    ['林间爱好', profile?.hobby],
    ['协作偏好', profile?.collaboration],
    ['遇到压力时', profile?.pressure],
  ];

  return (
    <section
      className="dusk-member-profile"
      aria-label="成员角色卡"
      data-design={party.id === DUSK_DESIGN_ID || undefined}
    >
      <header
        className="dusk-start-header dusk-member-profile-header drag-region"
        data-enso="title-bar"
      >
        <nav className="no-drag" aria-label="角色卡位置">
          <button type="button" onClick={onBack}>
            智能体名册
          </button>
          <ChevronRight size={16} aria-hidden="true" />
          <button type="button" onClick={onBack}>
            {party.name}
          </button>
          <ChevronRight size={16} aria-hidden="true" />
          <span aria-current="page">角色卡</span>
        </nav>
        <button type="button" className="dusk-roster-secondary no-drag" onClick={onEdit}>
          <Pencil size={16} aria-hidden="true" />
          编辑角色卡
        </button>
        <WindowControls kind={chromeKind} />
      </header>
      <div className="dusk-member-profile-scroll">
        <div className="dusk-member-profile-grid" data-portrait={Boolean(portrait) || undefined}>
          <div className="dusk-member-profile-main">
            <div className="dusk-member-profile-identity">
              <DuskStamp card={member} large library={library} />
              <div>
                <h1 ref={title} tabIndex={-1}>
                  {member.name}
                </h1>
                <p>{[party.name, member.role, profile?.gender].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
            {member.note && <p className="dusk-member-profile-note">{member.note}</p>}
            <nav className="dusk-member-profile-tabs" aria-label="角色卡视图">
              {(['work', 'person'] as const).map((target) => (
                <button
                  type="button"
                  key={target}
                  aria-pressed={view === target}
                  onClick={() => setView(target)}
                >
                  {target === 'work' ? '工作卡' : '人物档案'}
                </button>
              ))}
            </nav>
            {view === 'work' ? (
              <section className="dusk-member-profile-section" aria-label="工作卡内容">
                <h2>接手场景{profile?.specialty && <small>{profile.specialty}</small>}</h2>
                <p>{profile?.description || '尚未填写接手场景。'}</p>
                <h2>工作方式与边界</h2>
                <p className="dusk-roster-notes" role={notes.error ? 'alert' : undefined}>
                  {notes.loading
                    ? '正在读取行为说明…'
                    : notes.error
                      ? '行为说明无法读取。'
                      : notes.text || '尚未填写行为说明。'}
                </p>
                <h2 className="dusk-member-profile-accent">交接约定</h2>
                <ProfilePairs rows={contract} bordered />
              </section>
            ) : (
              <section className="dusk-member-profile-section" aria-label="人物档案内容">
                {profile?.voice && (
                  <blockquote className="dusk-member-profile-accent">{profile.voice}</blockquote>
                )}
                <ProfilePairs rows={character} />
                <p className="dusk-member-profile-aside">
                  人物设定影响协作表达，不限制同岗位成员接单。
                </p>
              </section>
            )}
            <dl className="dusk-member-profile-meta">
              <div>
                <dt>会话身份</dt>
                <dd>
                  {party.representativeId === member.id
                    ? '会话代表 · 汇总并对外回应'
                    : '普通角色 · 随集群受邀'}
                </dd>
              </div>
              <div>
                <dt>角色用模</dt>
                <dd>
                  {member.model
                    ? `${modelName} · 角色指定`
                    : modelName
                      ? `${party.model ? '跟随集群默认' : '跟随工作区默认'} · ${modelName}`
                      : '跟随工作区默认（待配置）'}
                </dd>
              </div>
            </dl>
            <button
              type="button"
              className="dusk-roster-text dusk-member-profile-back"
              onClick={onBack}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              返回{party.name}
            </button>
          </div>
          {portrait && (
            <figure className="dusk-member-profile-portrait" aria-label="角色档案照">
              <img src={portrait} alt={`${member.name}的档案照`} />
              <figcaption>
                <strong>{member.name}的档案照</strong>
                <small>暮色森林 · {party.name}</small>
              </figcaption>
            </figure>
          )}
        </div>
      </div>
    </section>
  );
}

function ProfilePairs({ rows, bordered }: { rows: ProfilePair[]; bordered?: boolean }) {
  return (
    <dl className="dusk-member-profile-pairs" data-contract={bordered || undefined}>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || '尚未填写'}</dd>
        </div>
      ))}
    </dl>
  );
}
