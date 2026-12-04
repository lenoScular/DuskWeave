import { type DuskCard, type DuskParty, duskActor } from '@shared/duskRoster';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { RoleDetails } from './DuskProfileDetails';
import { DuskStamp, type useDuskArtLibrary } from './DuskRosterArt';
import './duskRoster.css';

export function DuskProfileDialog({
  card,
  memberOf,
  clusterOverview,
  library,
  onClose,
  onEdit,
  finalFocus,
}: {
  card: DuskCard;
  memberOf?: DuskParty;
  clusterOverview?: DuskParty;
  library: ReturnType<typeof useDuskArtLibrary>;
  onClose: () => void;
  onEdit?: () => void;
  finalFocus?: React.RefObject<HTMLButtonElement | null>;
}) {
  const representative = clusterOverview && duskActor(clusterOverview);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup
        className="dusk-roster-popup sm:max-w-[620px]"
        showCloseButton={false}
        finalFocus={finalFocus}
      >
        <DialogHeader>
          <div className="dusk-roster-title">
            <DuskStamp card={clusterOverview ?? card} large library={library} />
            <div>
              <DialogTitle className="dusk-roster-heading">
                {card.name}
                {clusterOverview ? ' · 集群简介' : ' · 角色档案'}
              </DialogTitle>
              <DialogDescription className="mt-2">
                {clusterOverview
                  ? '集群'
                  : memberOf
                    ? `${memberOf.name} · ${memberOf.representativeId === card.id ? '会话代表' : '普通角色'}`
                    : '传奇'}{' '}
                · {card.role}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <DialogPanel className="dusk-profile-panel">
          {card.note && <p className="dusk-profile-summary">{card.note}</p>}
          {clusterOverview && (
            <dl className="dusk-roster-fields">
              <div>
                <dt>会话代表</dt>
                <dd>{representative?.name ?? '未指定'}</dd>
              </div>
              <div>
                <dt>普通角色编制</dt>
                <dd>{clusterOverview.members.length} 位成员</dd>
              </div>
            </dl>
          )}
          <RoleDetails card={card} library={library} cluster={Boolean(clusterOverview)} />
        </DialogPanel>
        <DialogFooter variant="bare">
          {onEdit && (
            <button type="button" className="dusk-roster-secondary" onClick={onEdit}>
              编辑角色卡
            </button>
          )}
          <DialogClose className="dusk-roster-secondary">关闭</DialogClose>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
