import { ArrowRight, Check, ChevronRight, Clock3, FileCheck2, RotateCcw, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { batchView, type Stage, type Step } from '../collaboration';
import { faces } from './story';

const tasks = [
  ['砚秋', '第七章', '夜渡.md · 已核对最终稿，逐稿审校通过。'],
  ['见微', '第八章', '无人签收.md · 核对更名后的局部修订。'],
  ['知夏', '统稿', '只在两份终稿核实并逐稿审校通过后，检查两章衔接。'],
] as const;
const report: Record<Stage, string> = {
  writing: '第七章已核实。见微正在修订第八章，知夏等两份完整稿，不拿初稿统稿。',
  merging: '两章都通过逐稿审校。知夏现在可以核对船期和信封的衔接。',
  review: '知夏已交统稿意见，青禾正在对照两份最终稿逐项验收。',
  lead: '青禾验收通过。云深还要复核交付范围，尚未定稿。',
  accepted: '两章已复核。末班船在 21:40 离岸，信封没有署名。已生成本地短记草稿，尚未发布。',
  stopped: '保留砚秋已提交的第七章。第八章已中断，未启动统稿。没有自动重派或代写。',
  mismatch: '第八章与最后一次写入的全文不一致。不能仅凭文件名验收，未启动统稿，等待你决定下一步。',
};
const steps: Partial<Record<Stage, string>> = {
  writing: '核实修订稿并逐稿审校', merging: '提交统稿意见', review: '代表验收通过', lead: '主控复核通过',
};
type Summary = { stage: Stage; showWork: () => void };
export function BatchStrip({stage, showWork}: Summary) {
  const {labels} = batchView(stage);
  return <button className="batchStrip" aria-label="打开后台分章进度" onClick={showWork}>
    {tasks.map(([name], i) => <span key={name}><img src={faces[name]} alt=""/>{name}<small>{labels[i]}</small></span>)}<ChevronRight />
  </button>;
}

export function BatchMessage({stage, showWork}: Summary) {
  return <>
    <p>我把两章交给砚秋和见微并行写。等稿期间，我先查第三章时刻表，不修改在途稿件。</p>
    <button className="crewLine" onClick={showWork}>
      <span className="portraits">{tasks.map(([name]) => <img key={name} className="portrait" src={faces[name]} alt={name}/>)}</span>
      <b>文稿组</b><span>双主笔 · 一统稿</span><span className="space"/><span>查看分工</span><ChevronRight/>
    </button>
    <div className="batchReceipt"><small>云深 · 只读查证</small><p>第三章《旧码头》：冬季末班船 21:40 离岸。</p></div>
    <p aria-live="polite">{report[stage]}</p>
  </>;
}

export function BatchProgress({stage, advance, openMemory}: {stage: Stage; advance: (step: Step) => void; openMemory: () => void}) {
  const [focus, select] = useState(1);
  const {title, labels, ended, accepted} = batchView(stage);
  const held = ended && !accepted;
  const pending = stage === 'writing';
  const detail = focus === 0 ? tasks[0][2] : held ? report[stage] : pending ? tasks[focus][2] : focus === 1
    ? '无人签收.md · 修订稿与最终回执一致，逐稿审校通过。'
    : stage === 'merging' ? '已拿到两份核实稿，正在比对时间线。' : '已交统稿意见，未重写正文。';
  return <>
    <div className="projectLine"><img className="portrait" src={faces.青禾} alt="青禾"/>
      <span><b>第七、八章 · 合稿</b><small>文稿组　/　青禾负责验收</small></span>
      <em className={held ? 'amber' : accepted ? 'green' : ''}>{title}</em>
    </div>
    <div className="lanes">
      <div className="laneTitle"><b>两章并行 · 统稿有前置</b><span>点选成员看依据</span></div>
      {tasks.map(([name, task], i) => <button key={name} className="lane batchLane" aria-pressed={focus===i} onClick={()=>select(i)} data-state={labels[i]}>
        <img className="portrait" src={faces[name]} alt=""/><span><b>{name}</b><small>{task}</small></span>
        <div className="track"><i/><span>{i===2?'两章衔接':'主笔'}</span></div><span className="jobStatus">{labels[i]}</span>
      </button>)}
      <div className="detail">{tasks[focus][0]} · {detail}</div>
    </div>
    <section className={`proof ${held?'proof1':pending?'proof0':'proof2'}`}>
      <h3>{held?<TriangleAlert/>:accepted?<ShieldCheck/>:pending?<Clock3/>:<FileCheck2/>}{held?title:pending?'核对第八章的最后一次写入':title}</h3>
      <p>{report[stage]}</p>
      <details className="batchProof" open={pending}>
        <summary>初稿 → 更名 → 局部修订 → 全文比对</summary>
        <p>八.md → 无人签收.md　·　末班船 <del>22:10</del> → 21:40</p>
        <p>{stage==='stopped'?'核验已停止。':stage==='mismatch'?'写入后文件发生变化，不能作为已核实正文。':pending?'先核对唯一来源、旧路径消失与连续修订，再逐字节比较最终文件。':'更名前后来源唯一，旧路径已消失；修订连续，最终回执与文件一致。'}</p>
      </details>
      {accepted && <button className="link" onClick={openMemory}><Check/>审阅协作记忆<ChevronRight/></button>}
    </section>
    <div className="progression batchActions">
      <span>分章演示</span>
      {pending && <><button className="link" onClick={()=>advance('stop')}>中断任务</button><button className="link" onClick={()=>advance('mismatch')}>模拟文件不符</button></>}
      <button className="primary" onClick={()=>advance(ended?'reset':'next')}>{ended?'重置演示':steps[stage]}{ended?<RotateCcw/>:<ArrowRight/>}</button>
    </div>
  </>;
}
