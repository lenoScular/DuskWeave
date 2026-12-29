import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, CircleArrowUp, Ellipsis, FolderOpen, FolderPlus, History, LibraryBig, ListChecks, MessageSquare, MessagesSquare, Moon, PanelRight, Pencil, Pin, PinOff, Plus, Search, SlidersHorizontal, Sun, X, XCircle, ArrowRightToLine, Check, PanelRightClose } from 'lucide-react';
import { batchSession, samples, presets, shelf, owl, type Page, type Scene, type Session, type Shelf } from './story';
import { acceptedCards, advance, batchView, type Stage, type Step } from '../collaboration';
import { useCards } from '../TeamMemory';
import { Chat } from './Chat';
import { Panel } from './Panel';
import {Link} from 'react-router';
import {ChartNoAxesCombined} from 'lucide-react';

type Pop = 'history'|'mode'|'file'|{id:string; x:number; y:number; edit?:boolean}|null;
export type Board = {
  session:Session; place:Shelf; change:(patch:Partial<Shelf>)=>void; panel:(tab:Page,file?:number)=>void;
  pop:Pop; setPop:(next:Pop)=>void; phase:number; stage:(n:number)=>void; rename:()=>void;
  batch:Stage; advanceBatch:(step:Step)=>void; sessions:Session[];
};

export function Desk({ scene }:{ scene:Scene }) {
  const first = scene==='batch'?'batch':scene==='art'?'cover':scene==='direct'?'short':'story';
  const [rows,setRows] = useState(() => scene==='batch' ? [batchSession, ...samples] : samples);
  const [batch,setBatch] = useState<Stage>('writing');
  const [,setCards] = useCards();
  function advanceBatch(step:Step) {
    const next = advance(batch, step);
    if (next === batch) return;
    if (next === 'accepted') setCards(all => [...acceptedCards.filter(c => !all.some(i => i.id === c.id)), ...all]);
    setBatch(next);
  }
  const [pins,setPins] = useState(['notes']);
  const [tabs,setTabs] = useState(rows.slice(0,6).map(s=>s.id));
  const [recent,setRecent] = useState([first,...tabs.filter(id=>id!==first)]);
  const [id,activate] = useState(first);
  const [saved,save] = useState(()=>presets(scene));
  const [phase,stage] = useState(scene==='revision'?1:scene==='delivery'?3:0);
  const [pop,setPop] = useState<Pop>(scene==='menu'?{id:'cover',x:675,y:55}:scene==='list'?'history':scene==='direct'?'mode':null);
  const [dark,setDark] = useState(scene==='return');
  const [filter,search] = useState('');
  const [fold,toggle] = useState<string[]>([]);
  const [limit,setLimit] = useState(scene==='list'?2:4);
  const [notice,notify] = useState('');
  const head=useRef<HTMLElement>(null);
  const byId = (key:string)=>rows.find(s=>s.id===key)!;
  const session=byId(id), place=saved[id]??shelf('在场伙伴',432,false);
  const pinned=(key:string)=>pins.includes(key);
  const lineup=[...pins,...tabs.filter(k=>!pinned(k))];
  const shown=lineup.slice(0,limit);
  if(id && !shown.includes(id)) shown.splice(-1,1,id);
  const menu=pop && typeof pop==='object'?pop:null;
  const change=(patch:Partial<Shelf>)=>save(all=>({...all,[id]:{...place,...all[id],...patch}}));
  function panel(tab:Page,file?:number) {
    change({open:true,tab,...(file!==undefined && file!==place.file?{file,scroll:0}:{}),...(tab==='工作状态'&&['story','batch'].includes(id)?{notes:false,memory:false}:{})});
    setPop(null);
  }
  function pick(key:string) {
    if(!tabs.includes(key))setTabs([...tabs,key]);
    setRecent([key,...recent.filter(k=>k!==key)]);activate(key);setPop(null);
  }
  function close(keys:string[]) {
    const next=recent.filter(k=>!keys.includes(k));
    setTabs(tabs.filter(k=>!keys.includes(k))); setRecent(next);
    save(Object.fromEntries(Object.entries(saved).filter(([k])=>!keys.includes(k))));
    if(keys.includes(id)) activate(next[0]??'');
    setPop(null);notify(`已关闭 ${keys.length} 个标签 · 会话和任务仍保留`);
  }
  function create(project:string) {
    const key='empty'+rows.length;
    setRows([...rows,{id:key,project,name:'新会话',ask:'',answer:''}]);toggle(fold.filter(f=>f!==project));search('');pick(key);
  }
  function openMenu(key:string, el:HTMLElement, edit=false) {
    const b=el.getBoundingClientRect();
    setPop({id:key,x:Math.min(window.innerWidth-274,b.left+(b.left<200?52:8)),y:Math.min(window.innerHeight-310,b.bottom+6),edit});
  }
  useLayoutEffect(()=>{
    const ro=new ResizeObserver(()=>setLimit(head.current!.clientWidth<800?2:head.current!.clientWidth<996?3:4));
    ro.observe(head.current!); return ()=>ro.disconnect();
  },[]);
  useEffect(()=>{
    if(!notice)return;
    const timer=setTimeout(()=>notify(''),2300);return ()=>clearTimeout(timer);
  },[notice]);
  useEffect(()=>{
    const outside=(e:PointerEvent)=>{ if(!(e.target as Element).closest('[data-pop]'))setPop(null); };
    const esc=(e:KeyboardEvent)=>{ if(e.key==='Escape'){if(pop)setPop(null);else if(place.open) change({open:false});} };
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',esc);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',esc);};
  });
  const rename=()=>setPop({id,x:head.current!.offsetLeft+50,y:120,edit:true});
  const board={session,place,change,panel,pop,setPop,phase,stage,rename,batch,advanceBatch,sessions:rows};
  const groups=['临时会话','雾港来信','封面工作室'];
  const status=(key:string)=>saved[key]?.open?saved[key].tab:'已收起';
  const pulse=(key:string)=>(key==='batch' ? !batchView(batch).ended : key==='story' && phase<3 && scene!=='batch')?<i className="pulse" title="协作中"/>:null;
  const others=menu?lineup.filter(k=>k!==menu.id&&!pinned(k)):[];
  const right=menu?lineup.slice(lineup.indexOf(menu.id)+1).filter(k=>!pinned(k)):[];
  const listToggle=()=>setPop(pop==='history'?null:'history');
  return <div className="studio" data-theme={dark?'dark':'light'}>
    <aside className="library">
      <div className="system" aria-hidden="true"><i/><i/><i/></div>
      <div className="nav"><strong><MessagesSquare/>会话</strong><Link to="/roster"><span><LibraryBig/>智能体名册</span></Link><Link to="/models"><span><SlidersHorizontal/>基础配置</span></Link><Link to="/usage"><span><ChartNoAxesCombined/>用量统计</span></Link></div>
      <label className="search"><Search/><input aria-label="搜索项目与会话" placeholder="搜索项目与会话" value={filter} onChange={e=>search(e.target.value)}/></label>
      <div className="groups">
        {groups.map((g,index)=>{
          const group=rows.filter(s=>s.project===g && (s.project+s.name).includes(filter.trim()));
          const closed=fold.includes(g)&&!filter;
          return <section key={g}>
            {index===1 && <div className="groupLabel">项目<FolderPlus/></div>}
            {index===0?<div className="groupLabel">对话 <span>不绑定项目</span><button title="新建临时会话" onClick={()=>create(g)}><Plus/></button></div>:<div className="folder"><button onClick={()=>toggle(closed?fold.filter(f=>f!==g):[...fold,g])}>{closed?<ChevronRight/>:<ChevronDown/>}<FolderOpen/>{g}</button><button title={'在'+g+'新建'} onClick={()=>create(g)}><Plus/></button></div>}
            {!closed&&<div className={index?'branch':''}>{group.map(s=><button className="session" key={s.id} data-side={s.id} aria-current={id===s.id} onClick={()=>pick(s.id)}><MessageSquare/><span>{s.name}</span>{pulse(s.id)??<Ellipsis/>}</button>)}</div>}
          </section>})}
        {!rows.some(s=>(s.project+s.name).includes(filter.trim()))&&<small>没有匹配的会话</small>}
      </div>
      <div className="themes"><button aria-pressed={!dark} onClick={()=>setDark(false)}><Sun/>浅色</button><button aria-pressed={dark} onClick={()=>setDark(true)}><Moon/>深色</button></div>
      <div className="foot"><img src={owl} alt=""/>本地工作区<CircleArrowUp/></div>
    </aside>
    <header ref={head} className="recent">
      <button className="historyButton" data-pop aria-expanded={pop==='history'} onClick={listToggle}><History/>最近打开</button>
      <div aria-label="顶部会话" className="tabs">
        {shown.map(k=><div className="tab" key={k} data-tab={k} data-active={k===id} data-target={menu?.id===k} onContextMenu={e=>{e.preventDefault();openMenu(k,e.currentTarget)}} onKeyDown={e=>{
          if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();openMenu(k,e.currentTarget)}
          if(e.key==='ArrowRight'||e.key==='ArrowLeft') {e.preventDefault();const j=(lineup.indexOf(k)+(e.key==='ArrowRight'?1:-1)+lineup.length)%lineup.length;pick(lineup[j]);requestAnimationFrame(()=>head.current?.querySelector<HTMLButtonElement>('.tab[data-active=true] .tabName')?.focus());}
        }}>
          <button className="tabName" aria-pressed={k===id} title={`${byId(k).project} / ${byId(k).name} · ${status(k)}`} onClick={()=>pick(k)}>
            {pinned(k)?<Pin/>:pulse(k)??(saved[k]?.open?<PanelRight/>:<MessageSquare/>)}<span>{byId(k).name}</span>
          </button>
          <button className="more" title={'管理 '+byId(k).name} data-pop onClick={e=>menu?.id===k?setPop(null):openMenu(k,e.currentTarget.parentElement!)}><Ellipsis/></button>
        </div>)}
      </div>
      {lineup.length>shown.length&&<button className="extra" title="全部顶部会话" data-pop onClick={listToggle}>+{lineup.length-shown.length}<ChevronDown/></button>}
      <div className="space"/>
      {id&&<><button className="workKey" aria-pressed={place.open&&place.tab==='工作状态'} onClick={()=>place.open&&place.tab==='工作状态'?change({open:false}):panel('工作状态')}><ListChecks/>工作状态</button>
      <button className="iconKey" aria-label={place.open?'收起右栏':'展开右栏'} aria-pressed={place.open} onClick={()=>change({open:!place.open})}><PanelRight/></button></>}
    </header>
    {session?<div className="layout"><Chat key={'chat:'+id} {...board}/>{place.open&&<Panel key={'panel:'+id} {...board}/>}</div>:<div className="empty"><History/><h2>没有打开的会话</h2><p>从左侧选择一场会话，继续上次的工作。</p></div>}
    {pop==='history'&&<div className="float switcher" data-pop>
      <div className="switchHead">最近打开 <small>{recent.length} 场会话</small><button title="收起列表" onClick={()=>setPop(null)}><X/></button></div>
      {recent.map(k=><button key={k} data-pick={k} aria-current={k===id} onClick={()=>pick(k)}>
        {pinned(k)?<Pin/>:pulse(k)??<MessageSquare/>}<span><b>{byId(k).name}</b><small>{byId(k).project}</small></span><small>{status(k)==='已收起'?<PanelRightClose/>:<PanelRight/>}{status(k)}</small>{id===k?<Check/>:<i/>}
      </button>)}
      {!recent.length&&<p>从左侧打开一场会话。</p>}
    </div>}
    {menu&&<div className="float manage" data-pop style={{left:menu.x,top:menu.y}}>
      <div className="which"><b>{byId(menu.id).name}</b><small>{byId(menu.id).project} · 右栏{status(menu.id)==='已收起'?'已收起':'：'+status(menu.id)}</small></div>
      {menu.edit?<form onSubmit={e=>{e.preventDefault();const name=String(new FormData(e.currentTarget).get('name')??'').trim();if(!name)return;setRows(rows.map(s=>s.id===menu.id?{...s,name}:s));setPop(null);}}>
        <input autoFocus onFocus={e=>e.currentTarget.select()} aria-label="会话名称" name="name" required maxLength={72} defaultValue={byId(menu.id).name}/><button type="button" onClick={()=>setPop(null)}>取消</button><button className="primary">保存</button>
      </form>:<>
        <button onClick={()=>{setPins(pinned(menu.id)?pins.filter(k=>k!==menu.id):[...pins,menu.id]);setPop(null)}}>{pinned(menu.id)?<><PinOff/>取消固定</>:<><Pin/>固定到左侧</>}</button>
        <button onClick={()=>setPop({...menu,edit:true})}><Pencil/>重命名会话</button><hr/>
        <button disabled={pinned(menu.id)} onClick={()=>close([menu.id])}><X/>关闭此标签</button>
        <button disabled={!others.length} onClick={()=>close(others)}><XCircle/>关闭其他标签</button>
        <button disabled={!right.length} onClick={()=>close(right)}><ArrowRightToLine/>关闭右侧标签</button>
        <div className="fine">保留固定标签，不删会话、不停止任务。</div>
      </>}
    </div>}
    {notice&&<div className="notice" role="status">{notice}</div>}
  </div>;
}
