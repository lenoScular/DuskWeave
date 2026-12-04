import { Link } from 'react-router';
import { secondary } from './SettingsParts';

export function DesignCanvasAction({ available = false }: { available?: boolean }) {
  const icon = <span className="icon-[lucide--panels-top-left] size-4 shrink-0" aria-hidden="true" />;
  const style = `${secondary} shrink-0`;
  if (!available) {
    return (
      <button type="button" disabled title="先开启一个会话，再打开设计画布" className={style}>
        {icon}
        设计画布
      </button>
    );
  }
  return (
    <Link to="/design" className={style}>
      {icon}
      设计画布
    </Link>
  );
}
