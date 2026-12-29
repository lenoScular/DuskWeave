import { useState } from 'react';
import { ArrowUp, ArrowUpRight, BadgeCheck, ChartPie, Check, ChevronDown, ChevronRight, Clock3, Feather, FileText, FolderOpen, GitFork, Hash, ListChecks, MessageSquareDashed, Pencil, Sparkles, UsersRound } from 'lucide-react';
import type { Board } from './Desk';
import { BatchMessage, BatchStrip } from './Batch';
import { faces, files, night, stages, type Person } from './story';

export function Portrait({who}:{who:Person}) { return <img className="portrait" src={faces[who]} alt={who}/>; }
const nextMode = [
  { name:'自动', Icon:Sparkles, text:'短文直接写；有独立任务时再分工。' },
  { name:'直接写', Icon:Feather, text:'由主控执笔，不额外派单。' },
  { name:'分工协作', Icon:GitFork, text:'一人主笔，其他人并行查证、校对。' },
];
export function Chat({ session,place,panel,phase,pop,setPop,rename,batch }:Board) {
  const {id,name,project,ask,answer}=session;
  const story=id==='story', cover=id==='cover', done=phase===3;
  const [mode,choose]=useState(0);
  const item=nextMode[mode];
  const openDoc=()=>panel('文件',0);
  const showWork=()=>panel('工作状态');
  const direct=id==='short';
  return <main className="chat">
    <div className="crumbs">{project==='临时会话'?<MessageSquareDashed/>:<FolderOpen/>}{project}<ChevronRight/><button onClick={rename}><b>{name}</b><Pencil/></button></div>
    {id==='batch' && <BatchStrip stage={batch} showWork={showWork} />}
    <section className="thread"><div className="lines">
      <div className="date">今天　21:08</div>
      {ask&&<div className="ask"><p>{ask}</p><span>我</span></div>}
      {ask?<div className="reply"><Portrait who="云深"/><div className="bubble">
        <div className="speaker"><b>云深</b><small>会话主控</small><small>21:09</small></div>
        {id==='batch'?<BatchMessage stage={batch} showWork={showWork}/>:story?<>
          <p>砚秋写正文，见微同时核对第三章的船期。知夏找旧物线索，这一项不耽误交稿。</p>
          <button className="crewLine" onClick={showWork}>
            <span className="portraits"><Portrait who="砚秋"/><Portrait who="见微"/><Portrait who="知夏"/></span>
            <b>文稿组</b><span>{done?'已交付':'3 人并行'}</span><span className="space"/><span>查看分工</span><ChevronRight/>
          </button>
        </>:<>
          <p className={direct?'phrase':''}>{answer}</p>
          {direct&&<small className="directNote"><Feather/>主控直写 · 单句润色，未派单</small>}
          {cover&&<button className="attachment" onClick={()=>panel('设计画布')}><img src={night}/><span><b>雾港来信 · 封面.vetd</b><small>2 张画板　·　查看封面</small></span><ChevronRight/></button>}
          {id==='notes'&&<button className="link" onClick={()=>panel('文件',2)}><FileText/>人物小传.md<ArrowUpRight/></button>}
        </>}
      </div></div>:<div className="empty"><MessageSquareDashed/><h2>新会话</h2><span>本页是交互示意，不会发送消息。</span></div>}
      {story&&<div className="reply">
        <Portrait who={done?'云深':phase===1?'见微':'砚秋'}/><div className="bubble">
          <div className="speaker"><b>{done?'云深':phase===1?'见微':'砚秋'}</b><small>{done?'主控复核':phase===1?'船期核对':'正文主笔'}</small><small>{['21:12','21:13','21:14','21:15'][phase]}</small></div>
          <p>{[
            '夜渡的初稿可以读了。信封上只写了林舟的名字，她没有拆。船期还在核对，先不定稿。',
            '第三章写的是冬季末班船，九点四十开。初稿写成了十点十分，只用改第二段的时间。',
            '已改正开船时间，其余段落未动。青禾核过第二版，正等云深复核。',
            '第二版已核过全文。末班船是晚上九点四十，寄信人仍未揭晓。只改了第二段的时间，其他段落没动。'
          ][phase]}</p>
          <button className="attachment" onClick={openDoc}><span className="sheet"><FileText/></span><span><b>{files[0]}</b><small>{phase<2?'v1 · 初稿':done?'v2 · 已交付':'v2 · 修订稿'}　·　{place.open&&place.tab==='文件'&&place.file===0?'正在右侧阅读':'查看全文'}</small></span><ChevronRight/></button>
          <button className={'link statusLine phase'+phase} onClick={showWork}>
            {done?<BadgeCheck/>:<Clock3/>}{stages[phase]}<span>·</span>{['等 1 项必要核对','查看修改依据','代表验收通过','查看验收记录'][phase]}<ChevronRight/>
          </button>
        </div>
      </div>}
      {direct&&<><div className="ask"><p>口语一点，不要拟人。</p><span>我</span></div><div className="reply"><Portrait who="云深"/><div className="bubble"><div className="speaker"><b>云深</b><small>会话主控</small><small>21:10</small></div><p className="phrase">「雾港没几个人写信，收到的倒总是去年的。」</p></div></div></>}
      {cover&&<div className="ask"><p>先看夜渡这版，书名不要挡住船。</p><span>我</span></div>}
    </div></section>
    <div className="composer">
      <div className="actions"><button onClick={showWork}><ListChecks/>{story?'第七章 · 不揭晓寄信人':cover?'封面 · 竖排书名':'工作状态'}</button><span className="space"/><button onClick={()=>panel('在场伙伴')}><UsersRound/>在场伙伴</button></div>
      <div className="write">
        <textarea aria-label="草稿示意" readOnly placeholder="和云深说点什么，或用 @ 点名…"/>
        <div className="tools"><span className="ref"><Hash/>引用原文</span><div className="modeBox" data-pop>
          <button className="mode" aria-expanded={pop==='mode'} onClick={()=>setPop(pop==='mode'?null:'mode')}><item.Icon/>{mode?item.name:direct?'自动 · 直写':story?'自动 · 分工':'自动'}<ChevronDown/></button>
          {pop==='mode'&&<div className="float modes"><div className="which"><b>下一条消息</b><small>只改变下一次分工，不打断当前任务。</small></div>
            {nextMode.map(({name,Icon,text},i)=><button key={name} aria-pressed={mode===i} onClick={()=>{choose(i);setPop(null)}}><Icon/><span><b>{name}</b><small>{text}</small></span>{mode===i&&<Check/>}</button>)}
            <div className="fine">明确 @ 某位伙伴或集群时，按点名对象处理。</div></div>}
        </div><div className="space"/><span className="model">GPT-5 mini <ChevronDown/></span><span><ChartPie/>36%</span><span className="send"><ArrowUp/></span></div>
      </div>
    </div>
  </main>;
}
