import { Link } from 'react-router';
import forest from '../assets/dusk-forest.svg';
import { useWorkspace } from '../frames/_layout';
import { ActivityToggle } from './ConversationActivity';

export function Welcome() {
  const { createTemporarySession, openDemo, defaultModel, defaultLegend } = useWorkspace();

  return (
    <main className="light-welcome h-full min-h-0 overflow-y-auto" aria-labelledby="welcome-title">
      <div className="mx-auto flex min-h-full max-w-[1160px] flex-col justify-between gap-14 px-12 pb-9 pt-12">
        <div className="flex items-center justify-end gap-3">
          <Link to="/models" className="inline-flex min-h-9 items-center gap-2 rounded-control px-3 text-sm text-muted hover:bg-panel hover:text-primary">
            <span className="icon-[lucide--sliders-horizontal] size-4" aria-hidden="true" />
            基础配置
          </Link>
          <ActivityToggle />
        </div>

        <section className="grid items-center gap-9 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] xl:gap-12">
          <div className="min-w-0 pb-3">
            <h1 id="welcome-title" className="font-display text-[68px] font-semibold leading-[1.12] tracking-[-0.04em]">
              欢迎来到暮色
            </h1>
            <p className="mt-5 max-w-[22rem] text-base leading-8 text-muted">
              打开一个项目，或者先聊一件事。<br />
              需要时，再邀请传奇和集群一起参与。
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <button type="button" onClick={createTemporarySession} className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-control bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/90">
                <span className="icon-[lucide--message-square-dashed] size-4 shrink-0" aria-hidden="true" />
                新建临时会话
              </button>
              <Link to="/workspace-picker" state={{ returnTo: '/' }} className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-control border border-line bg-panel/75 px-4 font-semibold hover:bg-panel hover:text-primary">
                <span className="icon-[lucide--folder-open] size-4 shrink-0" aria-hidden="true" />
                打开项目目录
              </Link>
            </div>
            <p className="mt-4 text-sm leading-6 text-muted">
              临时会话不使用项目文件。{defaultLegend ? `默认由${defaultLegend.name}接手。` : ''}
            </p>
          </div>

          <figure className="mist-window min-w-0 rounded-[24px] p-3.5">
            <div className="mist-view aspect-[4/3] rounded-[14px]">
              <img src={forest} alt="暮色森林里横跨水面的桥" className="block size-full object-cover" />
            </div>
            <figcaption className="flex items-center justify-between gap-3 px-2 pb-0.5 pt-3 text-sm">
              <span className="font-medium">暮色森林 · 桥边</span>
              <button type="button" onClick={() => openDemo()} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-control py-1 text-primary hover:underline">
                体验示例：桥边初会
                <span className="icon-[lucide--arrow-up-right] size-4 shrink-0" aria-hidden="true" />
              </button>
            </figcaption>
          </figure>
        </section>

        <footer className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-t border-line/55 pt-5 text-sm text-muted">
          <p>项目会话和历史按目录归在一起。</p>
          <p>{defaultModel ? '可在设置中调整默认模型。' : '还没配置对话模型，可以稍后设置。'}</p>
        </footer>
      </div>
    </main>
  );
}
