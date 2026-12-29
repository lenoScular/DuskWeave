import { useState } from 'react';
import { ArrowRight, CircleCheck, Clock3, Feather, GitFork, ShieldCheck } from 'lucide-react';
import { faces, owl, type Person } from '../components/writing/story';

export const frame = { width:1440, height:900, title:'04 · 协作机制对照 / 谁必须等' };
const tasks:[Person,string][]=[['砚秋','写正文'],['见微','核对船期'],['知夏','找旧物线索']];

function Flow({proposal=false,waiting}:{proposal?:boolean;waiting:number}) {
  const ready=proposal&&waiting===2;
  const [who,job]=tasks[waiting];
  return <section className={'flow '+(proposal?'proposed':'')}>
    <header><strong>{proposal?'现行':'旧版'}</strong><b>{proposal?'只等必要产物，再过验收':'成员并行，但验收等全员'}</b><span>{proposal?'可选建议不阻塞，晚到不改稿。':'每份回报都能先展示，但还不能进代表验收。'}</span></header>
    <div className="paths">
      <svg viewBox="0 0 1240 184" fill="none" aria-hidden="true">
        {[31,92,153].map((y,i)=>{
          const optional=proposal&&i===2;
          return <g key={y} strokeWidth="2"><path d={`M188 92 C252 92 231 ${y} 298 ${y}`} stroke={optional?'#a4afc4':'#8e9ce3'} strokeDasharray={optional?'6 5':undefined}/>
            <path d={optional?'M625 153 H683':`M625 ${y} C688 ${y} 683 92 752 92`} stroke={optional?'#99a3b7':i===waiting?'#d69347':'#58ab9e'} strokeDasharray={optional?'5 4':undefined}/>
            {optional&&<circle cx="683" cy={y} r="4" fill="#99a3b7"/>}
          </g>;})}
        <path d="M966 92H1052m-9 -7 9 7 -9 7" stroke={ready?'#2b927f':'#a1acc2'} strokeWidth="2" strokeDasharray={ready?undefined:'6 4'}/>
      </svg>
      <div className="origin"><img src={faces.青禾}/><span><b>青禾 · 代表</b><small>接到委托并分工</small></span></div>
      {tasks.map(([name,action],i)=><div className={'person '+(i===waiting?'pending':'')} style={{top:8+61*i}} key={name}>
        <img src={faces[name]}/><b>{name}</b><span>{action}</span><em>{i===waiting?<><Clock3/>未返回</>:<><CircleCheck/>已返回</>}</em>
      </div>)}
      {proposal&&<span className="asideNote">可选 · 不影响本版</span>}
      <div className={'gate '+(ready?'clear':'')}><b>{ready?<ShieldCheck/>:<Clock3/>}{ready?'可以开始验收':'还在等'+who}</b><small>{ready?'主稿和船期都已就绪':`${job} · 未返回`}</small></div>
      <div className={'exit '+(ready?'clear':'')}><img src={faces.云深}/><span><b>云深 · 主控</b><small>{ready?'验收后复核交付':'等待代表验收'}</small></span></div>
    </div>
  </section>;
}

export default function Compare() {
  const [waiting,wait]=useState(2);
  return <div className="studio explainer">
    <div className="edition"><img src={owl}/>暮色　/　写作分工<span>机制对照　·　主控委托路径　/　示意，不代表实际耗时</span></div>
    <div className="choice"><div><h1>初稿写完了，还在等谁？</h1><p>第七章的船期必须核对。找一件呼应前文的旧物，是有余力再做的事。</p></div>
      <div><b>假设最后一份回报来自</b><div className="selector">{[2,1].map(i=><button key={i} aria-pressed={waiting===i} onClick={()=>wait(i)}>{i===2?'知夏 · 旧物建议':'见微 · 船期核对'}</button>)}</div></div>
    </div>
    <Flow waiting={waiting}/><Flow proposal waiting={waiting}/>
    <div className="verdict"><GitFork/><div><b>{waiting===2?'能省下的是等旧物建议的时间。':'两种方案都得等船期确认。'}</b><p>{waiting===2?'旧物建议可以晚到，不能让它压住整章。代表仍核对完整稿，主控不再重写一遍。':'这是用户明确要求的核对项。先交可读初稿，标明船期待核；不能把缺项算作通过。'}</p></div><div className="shortFlow"><b><Feather/>如果只润色一句，且没指定集群</b><p>主控直写 <ArrowRight/> 直接答复，不必先派单</p></div></div>
  </div>;
}
