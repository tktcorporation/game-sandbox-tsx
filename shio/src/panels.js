import {lit,needed,order} from './locker.js'
export const $=s=>document.getElementById(s)
const svg=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>'
const button=(cmd,text,c='')=>'<button data-cmd="'+cmd+'" class="'+c+'">'+text+'</button>'
const primary=(cmd,text)=>button(cmd,text+svg('arrow'),'primary')
const head=title=>'<header><h1>'+title+'</h1><button aria-label="閉じる" data-cmd="back" class="close">'+svg('close')+'</button></header>'
const action=buttons=>'<div class="row">'+buttons.join('')+'</div>'
const row=(title,value)=>'<div class="line"><b>'+title+'</b><span>'+value+'</span></div>'
const text=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const saveStatus=(app,message='')=>'<small id="storage">'+(app.volatile?'端末に保存できません。記録はページを閉じるまで有効です。':message)+'</small><button data-cmd="save" id="saveRetry" '+(app.volatile?'':'hidden')+'>保存を再試行</button>'
const tool=k=>k==='aid'?'救急キット':'デコイ'
const fmt=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
const lost=g=>g.cases.filter(c=>c.got).map(c=>c.name)
export function homeText(app){
  const {g,profile:p}=app
  $('shelf').textContent=p.rescued.length+' / 5'
  $('equip').innerHTML=svg(p.kit==='aid'?'cross':'tone')+'<span>'+tool(p.kit)+'</span>'
  $('order').textContent=!p.escapes?'一品持って、港を出る。':!lit(p)?'灯台をもう一度ともす。':p.best===10?'夜明けの港を駆ける。':'一度に何点持ち帰れるか。'
  const next=order(g,p)
  $('story').textContent=!p.escapes?'黄色いケースを回収し、搬出車か桟橋へ。':!lit(p)?next.area+'の'+next.name+'を回収　・　残り'+needed(g,p).length+'品':next?'未回収　'+next.area+'の'+next.name+'　／　最高 '+p.best+' 点':'灯台が復旧　／　最高搬出 '+p.best+' 点　／　生還 '+p.escapes+' 回'
  $('starter').textContent=app.touch?'':'WASD　移動　　 E　回収　　 M　地図'
}
function setting(key,title,choices,value){
  return '<label>'+title+'<select data-pref="'+key+'">'+choices.map(([v,label])=>'<option '+(v===value?'selected ':'')+'value="'+v+'">'+label+'</option>').join('')+'</select></label>'
}
export function panels(app){
 const {profile:p,mode,g,report,prev}=app
 const el=$('panel'),prefs=p.prefs
 el.className=mode
 let s=''
 if(mode==='pause'){
   s=head('一時停止')+'<p>'+(g.roam?'散策中　記録は残りません。':'持ち物　'+(lost(g).join('・')||'なし')+'　／　'+g.casePoints+'点')+'</p>'
   s+=action([primary('back','再開'),button('map','港の地図'),button('settings','設定')])
   s+='<h2>回収を終える</h2><small>'+(g.roam?'出発地点へ戻ります。':'撤退すると、今回まだ運び出していない品を失います。')+'</small>'+action([button('abandon',g.roam?'散策を終える':'撤退する','negative')])
 }else if(mode==='settings'){
   s=head('設定')+setting('assist','照準アシスト',[[2,'強'],[1,'標準'],[0,'オフ']],prefs.assist)
    +setting('quality','表示品質',[['auto','自動'],['high','高画質'],['low','軽量']],prefs.quality)
    +setting('motion','カメラの揺れ',[[1,'標準'],[0,'抑える']],prefs.motion)
   for(const [key,name,min,max] of [['sensitivity','視点感度',.2,2.8],['noise','音量',0,1]]){
      s+='<label><span>'+name+'　<b id="read'+key+'">'+Math.round(prefs[key]*100)+'%</b></span><input type="range" data-pref="'+key+'" min="'+min+'" max="'+max+'" step="0.01" value="'+prefs[key]+'"></label>'
   }
   s+=saveStatus(app,'変更は端末に自動で保存します。')+action([primary('back','戻る'),button('map','操作を見る')])
 }else if(mode==='kit'){
   s=head('持ち込む道具')+'<p>一つを選択。使えるのは一戦に一度。出撃時に補充されます。</p>'
   for(const [key,info] of [['aid','体力を55回復。完了まで0.65秒。射撃で中断。'],['lure','投げた先で3回鳴ります。見つかる前に進路と違う方へ。反応中の機体には波形が出ます。']]){
      const locked=key==='lure'&&!p.escapes
      s+='<button class="kit" aria-pressed="'+(key===p.kit)+'" data-cmd="'+key+'" '+(locked?'disabled':'')+'>'+tool(key)+(key===p.kit?'　✓ 選択中':'')+'<p>'+info+'</p>'+(locked?'<small>一品持ち帰ると解放</small>':'')+'</button>'
   }
   s+=action([primary('back','戻る')])
 }else if(mode==='locker'){
   s=head('回収記録')+'<p>最高 '+p.best+' 点　／　生還 '+p.escapes+' 回</p><strong>'+(lit(p)?'灯台が復旧しました':'リレー、セル、基板を持ち帰ると灯台が復旧')+'</strong>'
   for(const c of g.cases)s+=row((p.rescued.includes(c.id)?'<span class="positive">✓</span> ':'◇ ')+c.name,c.area+'　'+c.value+' 点')
   if(p.records.length)s+='<h2>直近の出撃</h2>'+p.records.map(r=>row((r.won?'生還':'未帰還')+'　'+text(r.end),fmt(r.seconds)+'　'+r.points+' 点')).join('')
   if(app.volatile)s+=saveStatus(app)
   s+=action([primary('back','戻る')])
 }else if(mode==='map'){
   s='<canvas width="648" height="702" id="plan" aria-label="港の平面図"></canvas><div>'+head('汐見魚市場')
    +'<div class="legend"><b>▲ 現在地</b><strong>◆ 回収品</strong><b class="positive">◎ 出口</b></div>'
    +'<p>黄色いケースを一品以上回収し、<b class="positive">搬出車</b>か<b class="positive">桟橋</b>で長押しして搬出。倒れると今回の荷を失います。</p>'
    +'<p>製氷機の蒸気で道路と製氷所の足音が紛れます。銃声は響きます。警備機の赤い線が黄色に変わったら、横へかわすか切り返しましょう。</p>'
    +'<p>'+(app.touch?'左ドラッグで移動、外まで倒して走る。右で視点、射撃しながら照準、弾数タップで再装填。回収と搬出は長押し。':'WASD 移動　Shift 走る　C 低姿勢・滑走　Space 跳ぶ　マウス 視点　左 射撃　右 照準　R 再装填　Q 道具　E 長押しで回収・搬出　M 地図　Esc 中断')+'</p>'
    +'<small>'+(app.touch?'横向き推奨。':'視点を固定できない時はドラッグか矢印キー、F で射撃。')+'</small>'
    +action([primary('back',prev==='play'?'再開':'戻る')])+'</div>'
 }else if(mode==='result'){
   const won=g.end==='escaped'
   s='<b class="'+(won?'positive':'negative')+'">'+(won?g.cause+'から脱出':g.end==='retreat'?'自ら撤退':g.cause+'で停止')+'</b><h1>'+(won?'生還':'未帰還')+'</h1>'
   s+='<p class="gain">'+(won?'持ち帰り':'失った荷')+'　<b>'+g.casePoints+' 点</b></p><p>'+(lost(g).join('・')||'回収品なし')+'</p>'
   s+='<small>'+fmt(g.time)+'　／　撃破 '+g.downs+'　／　命中 '+g.hits+'発 / '+g.shots+'発</small>'
   // Lost cargo is eligible on the very next trip.
   const next=order(g,p)
   const news=[]
   if(report?.unlock)news.push('デコイ解放　道具で選択できます')
   if(report?.beacon)news.push('灯台が復旧　光が港に戻りました')
   if(report?.newBest)news.push('最高搬出を更新')
   if(!report?.beacon&&next)news.push((!p.escapes?'最寄りの品　':lit(p)?'未回収　':'灯台の部品　')+next.area+'に'+next.name)
   s+='<p><strong>'+news.join('<br>')+'</strong></p>'
   if(app.volatile)s+=saveStatus(app)
   s+=action([primary(won?'next':'retry',won?'次の出撃':'再挑戦'),button('kit',tool(p.kit)+'　変更'),button('home','港に戻る')])
 }
 el.hidden=!s
 el.innerHTML=s?'<section class="sheet '+mode+'">'+s+'</section>':''
 el.scrollTop=0
 if(mode==='map')plan(g)
}
function plan(g){
 const ctx=$('plan').getContext('2d')
 ctx.fillStyle='#102b38';ctx.fillRect(0,0,648,702)
 const xy=({x,y})=>[324+x*10.55,575-y*10.55]
 function rect(x,y,w,h,c){
   const [u,v]=xy({x,y})
   ctx.fillStyle=c;ctx.fillRect(u,v,w*10.55,-h*10.55)
 }
 rect(-27,-8,54,60,'#516167')
 for(const [x,X,y,Y,h,z,type] of g.level.colliders){
   if(type==='rail'||h>2.2)continue
   rect(x,y,X-x,Y-y,z>3?'#1c3541':z>1.5?'#2a4953':'#39535d')
 }
 for(const [x,X,y,Y] of g.level.ramps)for(let i=0;i<12;i++)rect(x,y+i*.5,X-x,.34,'#a59167')
 const text=(w,p,c,font='bold 22px sans-serif',dy=0)=>{
   const [u,v]=xy(p);ctx.font=font;ctx.textAlign='center';ctx.fillStyle=c;ctx.strokeStyle='#0a212b';ctx.lineWidth=5
   ctx.strokeText(w,u,v+dy);ctx.fillText(w,u,v+dy)
 }
 for(const [x,y,w] of [[-12,20,'競り場'],[0,34,'クレーン'],[17,17,'製氷所'],[-18,36,'無線室']])text(w,{x,y},'#d0dfdc')
 for(const c of g.cases){
   text(c.got?'✓':'◆',c,c.got?'#bcd1d6':'#ffcc51','28px sans-serif')
   if(!c.got)text(c.name+' '+c.value+(c.id==='relay'?'　2F':''),{...c,x:clampLabel(c.x)},'#ffda82','bold 18px sans-serif',c.id==='relay'?-31:18)
 }
 for(const e of g.exits){text('◎',e,'#75f9e1','34px sans-serif');text(e.name,e,'#75f9e1',undefined,23)}
 const [x,y]=xy(g.p);ctx.translate(x,y);ctx.rotate(g.p.yaw)
 ctx.beginPath();ctx.moveTo(0,-18);ctx.lineTo(-12,13);ctx.lineTo(0,8);ctx.lineTo(12,13);ctx.closePath();ctx.stroke();ctx.fillStyle='white';ctx.fill()
}
function clampLabel(x){return Math.min(Math.max(x,-22),22)}
