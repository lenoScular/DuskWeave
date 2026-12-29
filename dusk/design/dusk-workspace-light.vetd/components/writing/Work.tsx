import { ArrowRight, ArrowUpRight, Check, ChevronRight, Clock3, FileCheck2, FileText, Flag, GitFork, NotebookPen, RotateCcw, ShieldCheck, TriangleAlert } from 'lucide-react';
import type { Board } from './Desk';
import { Portrait } from './Chat';
import { files, type Person } from './story';
import { TeamMemory } from '../TeamMemory';
import { BatchProgress } from './Batch';

const writers = [{ id: 'writers', name: '文稿组', members: [
  {id:'writer',name:'砚秋'}, {id:'clock',name:'见微'}, {id:'prop',name:'知夏'},
]}];

const jobs:{who:Person;job:string;role:string;copy:string[]}[]=[
  {who:'砚秋',job:'正文主笔',role:'必要',copy:['独自维护第七章的正文，先交可读初稿。','只修改第 2 段的开船时间。','已交 v2，没有重写其余段落。','完整稿 v2 已交付。']},
  {who:'见微',job:'船期核对',role:'必要',copy:['正在对照第三章的冬季时刻表。','找到了时间冲突，已交给砚秋。','已核对修订句与第三章一致。','船期核对通过。']},
  {who:'知夏',job:'旧物线索',role:'可选',copy:['只查旧物，不改原稿；不影响这次交稿。','仍在查找旧物，不占用主笔的时间。','暂未返回，建议不纳入本版。','未纳入本版，不自动追加或改稿。']},
];
const state=[['初稿已交','核对中','查找中'],['改 1 句','有冲突','查找中'],['修订已交','已核对','未纳入'],['已交稿','已核对','未纳入']];
const steps=['演示收到核对结果','演示局部修订','演示主控复核','重看分工'];

export function Work({session,phase,stage,change,place,panel,batch,advanceBatch,sessions}:Board) {
  const {detail,notes}=place;
  const story=session.id==='story';
  const divided=story||session.id==='batch';
  const memory=!!place.memory;
  const inHarbor=session.project==='雾港来信';
  const showFile=(n=0)=>panel('文件',n);
  const done=phase===3;
  const revision=phase===1;
  const task=jobs[detail];
  const concept=story?'收束第七章，不揭开寄信人。':({cover:'封面双案，书名与船不要重叠。',short:'保留一句话，口吻自然。',notes:'统一林舟的动机和动作。'} as Record<string,string>)[session.id]??session.name;
  return <div className="workPage">
    <div className="workTop"><h2>工作状态</h2><div className="selector" role="group" aria-label="工作状态视图">
      {divided&&<button onClick={()=>change({memory:false,notes:false})} aria-pressed={!memory&&!notes}>分工进度</button>}
      <button onClick={()=>change({memory:false,notes:true})} aria-pressed={!memory&&(!divided||notes)}>目标与笔记</button>
      <button onClick={()=>change({memory:true})} aria-pressed={memory}>协作记忆</button>
    </div></div>
    {memory ? <TeamMemory project={session.project==='临时会话'?null:inHarbor?'harbor':'cover'} provider="daily" model="GPT-5 mini" source={session.id} groups={inHarbor?writers:[]} sessions={sessions}/>
    :!divided||notes?<div className="goals"><h3><Flag/>当前目标</h3><p>{concept}</p><hr/><h3><NotebookPen/>工作笔记</h3><p>{story?'船期以第三章为准。旧物只作备选，不为它重写正文。':session.answer||'暂无笔记'}</p>{divided&&<button className="link" onClick={()=>change({notes:false})}><GitFork/>查看分工进度<ChevronRight/></button>}</div>
    :!story?<BatchProgress stage={batch} advance={advanceBatch} openMemory={()=>change({memory:true})}/>:<>
      <div className="projectLine"><Portrait who="青禾"/><span><b>第七章 · 夜渡</b><small>文稿组　/　青禾负责分工与验收</small></span><em className={done?'green':revision?'amber':''}>{['并行中','局部修订','待复核','已交付'][phase]}</em></div>
      <div className="lanes">
        <div className="laneTitle"><b>同时开始</b><span>点选成员查看分工</span></div>
        {jobs.map(({who,job,role},i)=><button key={who} className={'lane lane'+i} data-phase={phase} aria-pressed={detail===i} onClick={()=>change({detail:i})}>
          <Portrait who={who}/><span><b>{who}</b><small>{job}</small></span>
          <div className="track"><i/><span>{role}</span></div><span className="jobStatus">{state[phase][i]}</span>
        </button>)}
        <div className="detail"><span>{task.who} · {task.copy[phase]}</span>{detail<2&&<button aria-label={'查看'+files[detail]} onClick={()=>showFile(detail)}><FileText/><ArrowUpRight/></button>}</div>
      </div>
      <section className={'proof proof'+phase}>
        <h3>{revision?<TriangleAlert/>:phase===0?<Clock3/>:done?<ShieldCheck/>:<FileCheck2/>}{['还在等船期核对','只改第 2 段 · 船期冲突','青禾已验收，交云深复核','青禾验收 · 云深复核通过'][phase]}</h3>
        {phase===0?<><p>主稿已到。见微确认开船时间后，青禾就能验收。旧物线索不影响交稿。</p><button className="link" onClick={()=>showFile(1)}>依据：第三章 · 旧码头<ArrowUpRight/></button></>:
          revision?<><div className="sentence">末班船在 <del>22:10</del><ArrowRight/><ins>21:40</ins> 离岸。</div><button className="link" onClick={()=>showFile(1)}>查看第三章冬季时刻表<ArrowUpRight/></button></>:
          <><p><Check/>船期与第三章一致 · 21:40</p><p><Check/>信封未署名，寄信人身份未揭晓</p><p><Check/>已检查完整稿 v2，只有第 2 段改动</p></>}
      </section>
      <button className="workFile" onClick={()=>showFile()}><FileText/><b>{files[0]}</b><span>{phase<2?'v1':'v2'}</span><span className="space"/>读全文<ChevronRight/></button>
      <div className="progression"><span>分工演示　{phase+1} / 4</span><button className="primary" data-step onClick={()=>stage((phase+1)%4)}>{steps[phase]}{done?<RotateCcw/>:<ArrowRight/>}</button></div>
    </>}
  </div>;
}
