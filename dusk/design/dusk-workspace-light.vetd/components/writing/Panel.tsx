import { useLayoutEffect, useRef } from 'react';
import { BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, FileText, Folders, Globe, ListChecks, Maximize, Minus, MonitorSmartphone, PanelsTopLeft, Plus, UsersRound, X } from 'lucide-react';
import { files, night, trees, otherCopy, pages, seventh, type Person } from './story';
import { Portrait } from './Chat';
import type { Board } from './Desk';
import { Work } from './Work';

const icons=[UsersRound,ListChecks,Folders,PanelsTopLeft,Globe,MonitorSmartphone];
function Paper({session,place,phase,change,pop,setPop,panel}:Board) {
  const {file,scroll,size}=place;
  const el=useRef<HTMLElement>(null);
  useLayoutEffect(()=>{ if(el.current)el.current.scrollTop=scroll; },[file]);
  const manuscript=session.project==='雾港来信';
  const fixed=phase>1;
  if(!manuscript) return <div className="empty"><Folders/><h2>{session.project==='临时会话'?'未关联项目':'封面工作室'}</h2>{session.project==='临时会话'?<p>临时会话不访问项目文件。</p>:<button className="link" onClick={()=>panel('设计画布')}>雾港来信 · 封面.vetd <ChevronRight/></button>}</div>;
  return <div className="filePage">
    <div className="fileBar" data-pop>
      <button onClick={()=>setPop(pop==='file'?null:'file')} aria-expanded={pop==='file'}><FileText/>{files[file]}<ChevronDown/></button>
      {file===0&&<em className={phase===3?'green':''}>{['v1 · 初稿','v1 · 待修订','v2 · 待复核','v2 · 已交付'][phase]}</em>}
      {pop==='file'&&<div className="float fileMenu"><div className="which"><b>雾港来信</b></div>{files.map((f,i)=><button key={f} onClick={()=>panel('文件',i)}><FileText/>{f}{i===file&&<Check/>}</button>)}</div>}
    </div>
    <article className="manuscript" ref={el} onScroll={e=>change({scroll:e.currentTarget.scrollTop})} style={{fontSize:size}}>
      <div className="art"><img alt="灯塔和末班渡船" src={file===0?night:trees}/></div>
      <div className="chapter"><span>{['第 七 章','第 三 章','人 物 小 传'][file]}</span><h1>{['夜渡','旧码头','林舟'][file]}</h1></div>
      {file===0?<><p>{seventh[0]}</p><p>末班船在<button className={'timestamp '+(fixed?'fixed':phase===1?'flag':'')} title="查看船期核对" onClick={()=>panel('工作状态')}>{fixed?'九点四十':'十点十分'}</button>离岸。缆绳落进水里，发出一声短促的叹息。</p>{seventh.slice(1).map(text=><p key={text}>{text}</p>)}</>:otherCopy[file].map(text=><p key={text}>{text}</p>)}
      <div className="end">◆</div>
    </article>
    <div className="readerFoot">
      {session.id==='story'?<button className="link" onClick={()=>panel('工作状态')}><ListChecks/>{file?'返回分工':fixed?'船期已核对':phase===1?'船期有冲突':'船期待核对'}<ChevronRight/></button>:<span><BookOpen/>阅读预览</span>}
      <span className="space"/><button disabled={size<=14} aria-label="缩小正文" onClick={()=>change({size:size-2})}>A−</button><span>{size}</span><button disabled={size>=22} aria-label="放大正文" onClick={()=>change({size:size+2})}>A+</button>
    </div>
  </div>;
}

function Canvas({place,change,session}:Board) {
  const {zoom,cover}=place;
  if(session.project==='临时会话')return <div className="empty"><PanelsTopLeft/>临时会话没有项目画布</div>;
  return <div className="canvasPage">
    <div className="fileBar"><span><PanelsTopLeft/>雾港来信 · 封面.vetd</span><small>交互预览</small></div>
    <div className="designArea">
      <div className="book" style={{transform:`scale(${zoom/100})`}}>
        <img src={cover?trees:night} alt=""/><div className="bookText"><h1>雾港来信</h1><span>林　遥　 著</span></div><b>LETTERS FROM THE HARBOR</b>
      </div>
    </div>
    <div className="readerFoot designFoot"><button title="上一张画板" onClick={()=>change({cover:cover?0:1})}><ChevronLeft/></button><span>{cover?'02　林间':'01　夜渡'}</span><button title="下一张画板" onClick={()=>change({cover:cover?0:1})}><ChevronRight/></button><span className="space"/><button disabled={zoom<=50} title="缩小画布" onClick={()=>change({zoom:zoom-10})}><Minus/></button><span>{zoom}%</span><button disabled={zoom>=140} title="放大画布" onClick={()=>change({zoom:zoom+10})}><Plus/></button><button title="适应窗口" onClick={()=>change({zoom:90})}><Maximize/></button></div>
  </div>;
}

function Other({place,panel,session}:Board) {
  if(place.tab==='在场伙伴') {
    const roles = session.id === 'batch' ? ['第七章主笔','第八章主笔','统稿审校'] : ['正文主笔','船期核对','旧物线索'];
    const people:Person[]=session.project==='雾港来信'?['云深','青禾','砚秋','见微','知夏']:['云深'];
    return <div className="teamPage"><h2>在场伙伴</h2>{people.map((name,i)=><div className="member" key={name}><Portrait who={name}/><span><b>{name}</b><small>{['会话主控','文稿组代表 · 分工与验收',...roles][i]}</small></span></div>)}<button className="link" onClick={()=>panel('工作状态')}>查看工作状态<ChevronRight/></button></div>;
  }
  if(place.tab==='浏览器')return <div className="empty"><Globe/>没有可恢复的页面<p>不会自动打开外部链接</p></div>;
  return <div className="empty"><MonitorSmartphone/>未连接模拟器<p>不会自动启动设备</p></div>;
}

export function Panel(board:Board) {
  const {place,change,setPop}=board;
  const {tab,width}=place;
  const drag=useRef<{x:number;start:number}|null>(null);
  return <aside className="pane" style={{width}} data-page={tab}>
    <div className="grip" role="separator" aria-orientation="vertical" aria-label="调整右栏宽度" tabIndex={0} onPointerDown={e=>{
      if(e.button!==0)return;
      e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,start:e.currentTarget.parentElement!.clientWidth};
    }} onPointerMove={e=>{if(drag.current)change({width:Math.min(800,Math.max(350,drag.current.start+drag.current.x-e.clientX))});}}
      onPointerUp={()=>drag.current=null} onLostPointerCapture={()=>drag.current=null}
      onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();change({width:Math.min(800,Math.max(350,width+(e.key==='ArrowLeft'?24:-24)))})}}}><i/></div>
    <div className="panelNav">{pages.map((p,i)=>{
      const Icon=icons[i]; return <button key={p} aria-label={p} title={p} aria-pressed={tab===p} onClick={()=>{change({tab:p});setPop(null)}}><Icon/>{tab===p&&p}</button>;
    })}<span className="space"/><button aria-label="关闭会话面板" onClick={()=>change({open:false})}><X/></button></div>
    <div className="page">{tab==='工作状态'?<Work {...board}/>:tab==='文件'?<Paper {...board}/>:tab==='设计画布'?<Canvas {...board}/>:<Other {...board}/>}</div>
  </aside>;
}
