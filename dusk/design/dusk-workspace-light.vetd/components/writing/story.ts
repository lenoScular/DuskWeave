import yun from '../../assets/writing/yun.webp';
import writer from '../../assets/writing/writer.webp';
import editor from '../../assets/writing/editor.webp';
import clock from '../../assets/writing/clock.webp';
import prop from '../../assets/writing/prop.webp';
export { default as owl } from '../../assets/writing/owl.webp';
export { default as night } from '../../assets/writing/crossing.svg';
export { default as trees } from '../../assets/writing/forest.webp';

// 仅供画板交互的虚构会话。切换场景会重新装入本组样本。
export const faces = { 云深:yun, 砚秋:writer, 见微:clock, 知夏:prop, 青禾:editor };
export type Person = keyof typeof faces;
export const pages = ['在场伙伴','工作状态','文件','设计画布','浏览器','模拟器'] as const;
export type Page = (typeof pages)[number];
export type Scene = 'read'|'menu'|'list'|'art'|'direct'|'return'|'parallel'|'revision'|'delivery'|'batch';
export const batchSession = {
  id: 'batch', project: '雾港来信', name: '第七、八章 · 合稿',
  ask: '请文稿组并行写第七章《夜渡》和第八章《无人签收》。船期要一致，不揭晓寄信人。两章都核实后，再交给知夏统稿。',
  answer: '两章通过逐稿审校后，再统稿、验收和复核。',
};
export const samples = [
  {id:'notes', project:'雾港来信', name:'人物小传', ask:'林舟为什么一直不肯坐渡船？', answer:'她在码头长大，怕的不是水。十年前她送走了一个人，从那天起，她再也没有站到过船的那一边。'},
  {id:'story', project:'雾港来信', name:'第七章 · 夜渡', ask:'请文稿组续写第七章。林舟在末班船上捡到一封信，别点破寄信人。核对第三章的船期，有余力再找个旧物呼应前文。', answer:''},
  {id:'cover', project:'封面工作室', name:'封面构图', ask:'想看看《雾港来信》的两种封面。书名竖排，给雾和水面留点空间。', answer:'两版都把书名放在左上，留出完整的水面。第一版用末班船和灯塔，第二版只留下桥边等船的人。'},
  {id:'short', project:'临时会话', name:'引言润色', ask:'把「这里的人很少写信，信却总会迟到」改得更有画面感，保留一句话。', answer:'「雾港的邮筒一年也吃不饱一回，吐出来的却总是去年的信。」'},
  {id:'calendar', project:'雾港来信', name:'港口年表', ask:'把旧码头的两次停航分开记。',answer:'第一次是夏天的台风。第二次在初冬，船厂停工检修。两场雨隔了四个月。'},
  {id:'visual', project:'封面工作室', name:'人物小传', ask:'只整理画面里能看见的特征。',answer:'深灰色风衣，左手夹一张对折的票。人物只画到肩膀，背向灯塔。'},
  {id:'outline', project:'雾港来信', name:'卷二 · 章纲', ask:'先想一个第八章标题。',answer:'「第八章 · 无人签收」。读者知道信到了，林舟还不肯拆封。'},
  {id:'proof', project:'封面工作室', name:'装帧打样', ask:'护封用什么颜色？',answer:'雾蓝底色配一点暖金，书脊下方只留一盏灯。'},
];
export type Session = typeof samples[number];
export type Shelf = { open:boolean; tab:Page; width:number; file:number; scroll:number; size:number; zoom:number; cover:number; detail:number; notes:boolean; memory?:boolean };
export function shelf(tab:Page='在场伙伴',width=432,open=true):Shelf {
  return {open,tab,width,file:0,scroll:0,size:16,zoom:90,cover:0,detail:1,notes:false};
}
export function presets(scene:Scene):Record<string,Shelf> {
  return {
    story:scene==='return'?{...shelf('文件',565),size:18,scroll:262}:['parallel','revision','delivery'].includes(scene)?shelf('工作状态',484):shelf('文件',478),
    batch:shelf('工作状态',490), cover:shelf('设计画布',570), short:shelf('工作状态',410,false),
    notes:{...shelf('工作状态',400),notes:true},calendar:shelf('浏览器',470),visual:shelf('在场伙伴'),
  };
}
export const files=['第七章 · 夜渡.md','第三章 · 旧码头.md','人物小传.md'];
export const seventh=[
  '码头的灯亮到第三盏时，雾已经漫过了堤岸。林舟把车票叠好，塞进风衣左边的口袋。',
  '她走到空着的最后一排，坐下去，才发觉手掌底下压着什么。',
  '是一封信。',
  '信封很薄，边缘被潮气泡得微微卷起。没有邮票，也没有寄信人的地址。只有她的名字，写在正中。',
  '她没有拆。她先摸了摸那两个字，指尖沿着纸背上微微隆起的笔画，很慢地走了一遍。',
  '窗玻璃上的倒影也跟着低下头去，像是坐在河的另一边，和她读着同一封信。',
  '「到对岸吗？」',
  '售票员已经站了一会儿了。她从口袋里摸出车票，把那道折痕抹平，点了点头。',
  '「这班船回来，就不开了。」',
  '林舟回头望了望。码头只剩下三点微光，比她记忆里的，要近得多。',
  '她把信收在靠近心口的那层衣袋里，隔着布，又按了一下。',
  '雾里传来一声很轻的雁鸣。船舷外面，有人把那条白色的水路，一寸寸地合上了。',
];
export const otherCopy=[[],['站牌下钉着一块崭新的铜皮，最底下那行字，是今天早晨才漆上去的。','冬季渡运时刻表　东堤 → 西埠','首班 06:30　　末班 21:40','「最后一班，九点四十。」售票员拿手指敲了敲还没干的白漆。','林舟说她不急着过河。'],['林舟，旧码头长大的修表师。','离港十年，第一次回到对岸。总把船票夹在风衣左侧，出门时先摸一下衣袋。']];
export const stages=['核对船期','发现时间冲突','主控复核中','已交付'];
