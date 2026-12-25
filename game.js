/* ===== GAME ROOM（遊戲室）=====
   4 款小遊戲，題目全部來自使用者學過／正在學的字；答錯的字會自動排進今天的複習。 */
const GAMES=[
  {id:'match',name:'閃電配對',en:'FLASH MATCH',desc:'英文配中文，越快越高分。3 回合。',icon:'⚡',cls:'gold'},
  {id:'blitz',name:'60 秒搶答',en:'BLITZ',desc:'一分鐘內答越多越好，連對有倍數加成，答錯扣 3 秒。',icon:'⏱',cls:'coral'},
  {id:'ear',name:'聽音辨字',en:'EAR RUSH',desc:'只聽發音、選出正確英文字。3 條命，15 題。',icon:'🎧',cls:'sky'},
  {id:'spell',name:'拼字方塊',en:'SPELL BLOCKS',desc:'把打亂的字母排回單字。8 個字，可用提示。',icon:'🧩',cls:'violet'}
];
function gstate(){if(!S.game||typeof S.game!=='object')S.game={best:{},plays:0,hist:[]};if(!S.game.best)S.game.best={};if(!Array.isArray(S.game.hist))S.game.hist=[];return S.game;}
function gamePool(){const ids=new Set(Object.keys(S.srs).filter(id=>ALL[id]));
  const upto=Math.min(LESSONS.length-1,S.day||0);
  for(let li=0;li<=upto;li++)items(li).forEach(it=>ids.add(it.id));
  if(S.dest&&S.dest.items)S.dest.items.forEach(it=>ids.add(it.id));
  let arr=[...ids].map(id=>ALL[id]).filter(Boolean);
  if(arr.filter(x=>x.type==='w').length<16){for(let li=0;li<5;li++)items(li).forEach(it=>{if(!ids.has(it.id)){ids.add(it.id);arr.push(ALL[it.id]||it);}});}
  return arr;}
function gameWords(n,filter){const seenEn=new Set(),seenZh=new Set();const out=[];
  for(const it of shuffle(gamePool().filter(x=>x.type==='w'&&(!filter||filter(x))))){if(seenEn.has(it.en)||seenZh.has(it.zh))continue;seenEn.add(it.en);seenZh.add(it.zh);out.push(it);if(out.length>=n)break;}
  return out;}
function gRecord(id,ok,ms){try{logEv(id,ok,'game',ms||1500,'game');}catch(e){}
  const r=S.srs[id];if(!r)return;r.seen=(r.seen||0)+1;
  // 遊戲不會推進記憶排程（那由正式複習決定），但答錯要抓回來
  if(!ok){r.miss=(r.miss||0)+1;r.due=todayStr();if(r.n>1)r.n=1;}}
/* ---- 難度核心：干擾選項要「超像」正確答案 ---- */
/* 發音相似度：首字母、尾音、長度、母音骨架、共同字母 —— 給聽力題用 */
function phonSim(a,b){const x=String(a||'').toLowerCase().replace(/[^a-z]/g,''),y=String(b||'').toLowerCase().replace(/[^a-z]/g,'');
  if(!x||!y)return 0;let s=0;
  if(x[0]===y[0])s+=30;else if('bpdtgkvfszmn'.indexOf(x[0])>=0&&'bpdtgkvfszmn'.indexOf(y[0])>=0)s+=10;
  if(x[x.length-1]===y[y.length-1])s+=20;
  const dl=Math.abs(x.length-y.length);s+= dl===0?28:dl===1?18:dl===2?7:0;
  const vx=x.replace(/[^aeiou]/g,''),vy=y.replace(/[^aeiou]/g,'');
  if(vx===vy)s+=26;else if(vx[0]===vy[0])s+=10;
  if(vx.length===vy.length)s+=12;                       // 音節數接近
  const set=new Set(y.split(''));let share=0;
  new Set(x.split('')).forEach(c=>{if(set.has(c))share++;});
  s+=share*5;
  if(x.slice(0,2)===y.slice(0,2))s+=14;
  if(x.slice(-2)===y.slice(-2))s+=12;
  return s;}
/* 去標點比對：避免 help / help! 這種「同一個字」同時當答案和干擾 */
function gKey(s){return String(s||'').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g,'');}
function gLenBand(s){const n=String(s||'').replace(/[^a-z]/gi,'').length;return n<=3?0:n<=5?1:n<=7?2:3;}
/* 反異類：若三個干擾在某個特徵上彼此一致、只有答案不同，就是刪去法的破口，換掉一個 */
function gDeOutlier(it,dis,cand,field){
  const keys=[x=>groupOf(x.li),x=>fieldOf(x),x=>field==='en'?gLenBand(x.en):cjkLen(x.zh)];
  for(const key of keys){
    const a=key(it),d=dis.map(key);
    if(d.length<3||!d.every(v=>v===d[0])||d[0]===a)continue;
    const rep=cand.find(p=>key(p[1])===a&&dis.indexOf(p[1])<0);
    if(rep)dis[Math.floor(Math.random()*3)]=rep[1];}
  return dis;}
function gScore(it,x,mode){
  if(mode==='ear')return phonSim(it.en,x.en)*2.2+simScore(it,x,'en')*0.35;
  return simScore(it,x,mode);}
/* 自己挑選項：只從「最像的前 5 名」裡抽 3 個，不像 makeQ 放寬到前 10 */
function gQ(it,kind){
  const field=(kind==='zh2en'||kind==='ear')?'en':'zh';
  const mode=kind==='ear'?'ear':field;
  const pool=Object.values(ALL).filter(x=>x.type===it.type&&x.id!==it.id&&gKey(x.en)!==gKey(it.en)&&gKey(x.zh)!==gKey(it.zh));
  const other=field==='en'?'zh':'en';
  const seenF=new Set([gKey(it[field])]),seenO=new Set([gKey(it[other])]);const cand=[];
  for(const x of pool){const v=x[field];if(!v)continue;const kf=gKey(v),ko=gKey(x[other]);
    if(seenF.has(kf)||seenO.has(ko))continue;seenF.add(kf);seenO.add(ko);
    cand.push([gScore(it,x,mode)+Math.random()*4,x]);}
  cand.sort((p,q)=>q[0]-p[0]);
  const top=cand.slice(0,Math.max(3,Math.min(5,cand.length)));
  const dis=shuffle(top).slice(0,3).map(p=>p[1]);
  for(let i=0;dis.length<3&&i<cand.length;i++){if(dis.indexOf(cand[i][1])<0)dis.push(cand[i][1]);}
  const items=shuffle([it,...gDeOutlier(it,dis,cand,field)]);
  const base={id:it.id,kind:kind==='ear'?'zh2en':kind,item:it,opts:items.map(x=>x[field]),optItems:items,optEn:field==='en',speak:it.en};
  if(kind==='zh2en')return Object.assign(base,{prompt:it.zh,answer:it.en});
  if(kind==='ear')return Object.assign(base,{prompt:'',answer:it.en});
  return Object.assign(base,{prompt:it.en,answer:it.zh});}
/* 配對題：一回合 6 組全部挑同一個語意群，不能靠主題刪去法 */
function gCluster(pool,k,used){
  const avail=pool.filter(x=>!used.has(x.id));if(avail.length<k)return null;
  const seed=avail[Math.floor(Math.random()*avail.length)];
  const scored=avail.filter(x=>x.id!==seed.id&&gKey(x.en)!==gKey(seed.en)&&gKey(x.zh)!==gKey(seed.zh))
    .map(x=>[simScore(seed,x,'zh')+simScore(seed,x,'en')+Math.random()*10,x]).sort((p,q)=>q[0]-p[0]);
  const out=[seed];const en=new Set([gKey(seed.en)]),zh=new Set([gKey(seed.zh)]);
  for(const p of scored){const x=p[1];if(en.has(gKey(x.en))||zh.has(gKey(x.zh)))continue;en.add(gKey(x.en));zh.add(gKey(x.zh));out.push(x);if(out.length>=k)break;}
  return out.length>=k?out:null;}

function gBar(label,frac){return `<div class="stepbar"><span class="eyebrow">${label}</span><div class="progress"><i style="width:${Math.round(frac*100)}%"></i></div><button class="btn quiet" style="width:auto;padding:4px 8px" onclick="gameScreen()">離開</button></div>`;}
let GT=null;function gStop(){if(GT){clearInterval(GT);GT=null;}}

/* ---- 遊戲室首頁 ---- */
function gameScreen(){gStop();currentScreen='game';paintHeader();const G=gstate();const n=gamePool().length;const t=todayStr();const today=G.hist.filter(x=>x.d===t).length;
  h(`<section class="card hero"><div class="eyebrow gold">遊戲室 · ARCADE</div><h1>用玩的，把英文記起來</h1>
    <p class="q" style="margin-top:8px">題目全部來自你學過的 <b style="color:#fff">${n}</b> 個字句。答錯的字會自動排進今天的複習，玩也算學。</p>
    <div style="margin-top:16px"><button class="btn" onclick="gameRandom()">🎲 隨便來一局</button></div>
    ${today?`<p class="q" style="margin-top:10px;text-align:center">今天已經玩了 ${today} 局</p>`:''}</section>
  <div class="gcards">${GAMES.map(g=>`<button class="gcard ${g.cls}" onclick="gameStart('${g.id}')"><span class="gicon">${g.icon}</span><span class="gbody"><b>${g.name}</b><small>${g.en}</small><span class="gdesc">${g.desc}</span></span><span class="gbest">${G.best[g.id]?`<i>最高</i>${G.best[g.id]}`:'<i>還沒玩過</i>'}</span></button>`).join('')}</div>
  ${G.hist.length?`<section class="card"><h2>最近戰績</h2><div class="plan" style="margin-top:4px">${G.hist.slice(-6).reverse().map(x=>{const g=GAMES.find(q=>q.id===x.g)||{};return `<div><span>${g.icon||''} ${g.name||x.g}</span><span>${x.score} 分 · ${x.d.slice(5)}</span></div>`;}).join('')}</div></section>`:''}`,'game');}
function gameRandom(){gameStart(GAMES[Math.floor(Math.random()*GAMES.length)].id);}
function gameStart(id){gStop();sess=null;if(id==='match')gMatch();else if(id==='blitz')gBlitz();else if(id==='ear')gEar();else if(id==='spell')gSpell();else gameScreen();}
function gFinish(id,score,xp,lines){gStop();const G=gstate();const g=GAMES.find(x=>x.id===id);const prev=G.best[id]||0;const best=score>prev;if(best)G.best[id]=score;
  G.plays=(G.plays||0)+1;G.hist.push({g:id,score,d:todayStr()});if(G.hist.length>30)G.hist=G.hist.slice(-30);S.xp+=xp;save();paintHeader();
  h(`<section class="card hero done" style="text-align:center"><div class="eyebrow gold">${g.icon} ${g.name} · 結束</div>
    <div class="big pop" style="margin:14px 0 4px">${score}<small> 分</small></div>
    <div class="q">${best?'🏆 新紀錄！':prev?'最高紀錄 '+prev+' 分':''} · <span class="xp">+${xp} XP</span></div>
    ${lines&&lines.length?`<div class="plan" style="margin-top:16px;text-align:left">${lines.map(l=>`<div><span>${l[0]}</span><span>${l[1]}</span></div>`).join('')}</div>`:''}
  </section>
  <div class="row"><button class="btn ghost" onclick="gameScreen()">換個遊戲</button><button class="btn" onclick="gameStart('${id}')">再玩一次</button></div>
  <button class="btn quiet" onclick="home()">回首頁</button>`,'game');sfx('done');if(best&&prev)confetti();}

/* ---- 1. 閃電配對 ---- */
function gMatch(){const ROUNDS=3,PAIRS=6;
  const wp=gamePool().filter(x=>x.type==='w');const used=new Set();const rounds=[];
  for(let r=0;r<ROUNDS;r++){const c=gCluster(wp,PAIRS,used);if(!c)break;c.forEach(x=>used.add(x.id));rounds.push(c);}
  if(!rounds.length)return gNeedMore();
  const NR=rounds.length;
  let round=0,total=0,allMiss=0,t0=0;const stats=[];
  const play=()=>{currentScreen='game-match';const set=rounds[round];if(!set){return done();}
    const L=shuffle(set.map(w=>({id:w.id,t:w.en,side:'en',w}))),R=shuffle(set.map(w=>({id:w.id,t:w.zh,side:'zh',w})));
    let sel=null,left=PAIRS,miss=0;t0=Date.now();
    h(`${gBar('閃電配對 '+(round+1)+'/'+NR,round/NR)}
      <section class="card"><div class="gtop"><span class="q">點一個英文，再點它的中文</span><span class="gclock" id="gclock">0.0s</span></div>
      <div class="mgrid"><div class="mcol">${L.map((x,i)=>`<button class="mtile en" data-side="en" data-id="${esc(x.id)}">${esc(x.t)}</button>`).join('')}</div><div class="mcol">${R.map((x,i)=>`<button class="mtile" data-side="zh" data-id="${esc(x.id)}">${esc(x.t)}</button>`).join('')}</div></div></section>`,'game');
    gStop();GT=setInterval(()=>{const c=document.getElementById('gclock');if(!c){gStop();return;}c.textContent=((Date.now()-t0)/1000).toFixed(1)+'s';},100);
    view.querySelectorAll('.mtile').forEach(b=>b.addEventListener('click',()=>{if(b.classList.contains('gone')||b.classList.contains('ok')||b.classList.contains('bad'))return;
      if(sel===b){b.classList.remove('sel');sel=null;return;}
      if(!sel||sel.dataset.side===b.dataset.side){if(sel)sel.classList.remove('sel');sel=b;b.classList.add('sel');sfx('tap');return;}
      const a=sel;sel=null;a.classList.remove('sel');
      if(a.dataset.id===b.dataset.id){a.classList.add('ok');b.classList.add('ok');sfx('ok');const w=set.find(x=>x.id===a.dataset.id);if(w)say(w.en,0.95);gRecord(a.dataset.id,true,Date.now()-t0);
        setTimeout(()=>{a.classList.add('gone');b.classList.add('gone');},260);left--;
        if(!left){const sec=(Date.now()-t0)/1000;const pts=Math.max(120,Math.round(620-sec*9-miss*45));total+=pts;allMiss+=miss;stats.push([`第 ${round+1} 回合 · ${sec.toFixed(1)} 秒 · 錯 ${miss} 次`,pts+' 分']);round++;gStop();setTimeout(()=>round<NR?play():done(),600);}}
      else{a.classList.add('bad');b.classList.add('bad');sfx('no');miss++;gRecord(a.dataset.id,false,Date.now()-t0);gRecord(b.dataset.id,false,Date.now()-t0);setTimeout(()=>{a.classList.remove('bad');b.classList.remove('bad');},420);}
    }));};
  const done=()=>gFinish('match',total,Math.min(60,Math.round(total/25)),stats);
  play();}

/* ---- 2. 60 秒搶答 ---- */
function gBlitz(){const pool=gamePool().filter(x=>x.type==='w'||String(x.en).split(/\s+/).length<=4);if(pool.length<8)return gNeedMore();
  let left=60,score=0,streak=0,best=0,n=0,ok=0,asked=0,q=null,qt=0;const used=new Set();
  const nextItem=()=>{let c=shuffle(pool).find(x=>!used.has(x.id))||shuffle(pool)[0];if(used.size>=pool.length)used.clear();used.add(c.id);return c;};
  const mult=()=>Math.min(4,1+Math.floor(streak/3));
  const paintTop=()=>{const b=document.getElementById('blitzBar'),s=document.getElementById('bscore'),c=document.getElementById('bcombo'),t=document.getElementById('btime');
    if(b)b.style.width=Math.max(0,left/60*100)+'%';if(b)b.style.background=left<=10?'var(--bad)':'';if(s)s.textContent=score;if(t)t.textContent=Math.ceil(left);
    if(c){c.textContent='×'+mult();c.classList.toggle('hot',mult()>1);}};
  const ask=()=>{currentScreen='game-blitz';const it=nextItem();const kind=Math.random()<0.5?'en2zh':'zh2en';q=gQ(it,kind);asked++;qt=Date.now();
    h(`<div class="stepbar"><span class="eyebrow">60 秒搶答</span><div class="progress blitz"><i id="blitzBar" style="width:${left/60*100}%"></i></div><button class="btn quiet" style="width:auto;padding:4px 8px" onclick="gameScreen()">離開</button></div>
      <section class="card"><div class="gtop"><span class="gstat"><b id="bscore">${score}</b> 分</span><span class="gcombo" id="bcombo">×${mult()}</span><span class="gstat"><b id="btime">${Math.ceil(left)}</b> 秒</span></div>
      <div class="qword ${q.optEn?'zhq':''}" style="margin-top:14px;font-size:${q.optEn?26:30}px">${esc(q.prompt)}</div>
      <div class="opts">${q.opts.map((o,k)=>`<button class="opt ${q.optEn?'en':''} compact" data-k="${k}">${esc(o)}</button>`).join('')}</div></section>`,'game');
    paintTop();let locked=false;
    view.querySelectorAll('.opt').forEach(b=>b.addEventListener('click',()=>{if(locked)return;locked=true;const good=q.opts[+b.dataset.k]===q.answer;n++;
      view.querySelectorAll('.opt').forEach(x=>{if(q.opts[+x.dataset.k]===q.answer)x.classList.add('right');});
      if(good){ok++;score+=10*mult();streak++;best=Math.max(best,streak);sfx('ok');}else{b.classList.add('wrong');streak=0;left=Math.max(0,left-3);sfx('no');}
      gRecord(q.id,good,Date.now()-qt);paintTop();setTimeout(()=>{if(left>0)ask();},good?260:650);}));};
  gStop();GT=setInterval(()=>{if(!document.getElementById('blitzBar')){gStop();return;}left-=0.1;paintTop();
    if(left<=0){gStop();gFinish('blitz',score,Math.min(60,Math.round(score/8)),[['答題數',n+' 題'],['答對',ok+' 題'+(n?' · '+Math.round(ok/n*100)+'%':'')],['最長連對',best+' 題']]);}},100);
  ask();}

/* ---- 3. 聽音辨字 ---- */
function gEar(){const N=15;const words=gameWords(N);if(words.length<6)return gNeedMore();
  let i=0,lives=3,score=0,ok=0,fast=0,qt=0;
  const ask=()=>{currentScreen='game-ear';if(i>=words.length||lives<=0)return done();const it=words[i];const q=gQ(it,'ear');qt=Date.now();
    h(`${gBar('聽音辨字 '+(i+1)+'/'+words.length,i/words.length)}
      <section class="card"><div class="gtop"><span class="gstat"><b>${score}</b> 分</span><span class="lives">${'❤️'.repeat(lives)}${'🖤'.repeat(3-lives)}</span></div>
      <div class="q" style="margin-top:10px">聽一聽，哪一個字？</div><button class="speak gold" style="margin:8px 0 14px;font-size:18px;padding:12px 20px" onclick="say('${js(it.en)}',0.85)">${SPK} 再聽一次</button>
      <div class="opts">${q.opts.map((o,k)=>`<button class="opt en compact" data-k="${k}">${esc(o)}</button>`).join('')}</div><div class="feedback" id="fb" style="margin-top:12px"></div></section>`,'game');
    setTimeout(()=>say(it.en,0.85),150);let locked=false;
    view.querySelectorAll('.opt').forEach(b=>b.addEventListener('click',()=>{if(locked)return;locked=true;const good=q.opts[+b.dataset.k]===q.answer;const ms=Date.now()-qt;
      view.querySelectorAll('.opt').forEach(x=>{x.classList.add('locked');if(q.opts[+x.dataset.k]===q.answer)x.classList.add('right');});
      const fb=document.getElementById('fb');
      if(good){ok++;const quick=ms<2500;if(quick)fast++;score+=quick?15:10;sfx('ok');fb.className='feedback ok';fb.innerHTML=`<span>${quick?'⚡ 快答 +15':'+10'} · ${esc(it.zh)}</span>`;}
      else{b.classList.add('wrong');lives--;sfx('no');fb.className='feedback no';fb.innerHTML=`<span>${esc(it.en)} = ${esc(it.zh)}</span>`;}
      gRecord(it.id,good,ms);i++;setTimeout(ask,good?700:1300);}));};
  const done=()=>gFinish('ear',score,Math.min(50,Math.round(score/4)),[['答對',ok+' / '+i],['快答（2.5 秒內）',fast+' 題'],['剩餘生命',lives+' 條']]);
  ask();}

/* ---- 4. 拼字方塊 ---- */
function gSpell(){const N=8;const words=gameWords(N,x=>/^[a-z]{3,10}$/i.test(String(x.en).trim()));if(words.length<4)return gNeedMore();
  let i=0,score=0,solved=0,hintsAll=0;
  const ask=()=>{currentScreen='game-spell';if(i>=words.length)return done();const it=words[i];const ans=String(it.en).trim().toLowerCase();
    let letters=ans.split('');let tries=0,hints=0;do{letters=shuffle(letters);}while(letters.join('')===ans&&ans.length>1);
    const picked=[];// indices into letters
    h(`${gBar('拼字方塊 '+(i+1)+'/'+words.length,i/words.length)}
      <section class="card"><div class="gtop"><span class="gstat"><b>${score}</b> 分</span><span class="q">拼出這個字</span></div>
      <div class="qword zhq" style="margin:10px 0 4px">${esc(it.zh)}</div><button class="speak plain" style="margin:0 0 14px" onclick="say('${js(it.en)}',0.85)">${SPK} 聽發音</button>
      <div class="slots" id="slots">${ans.split('').map(()=>'<i></i>').join('')}</div>
      <div class="tiles bank" id="bank" style="margin-top:12px;justify-content:center">${letters.map((ch,k)=>`<button class="tile ltile" data-k="${k}">${esc(ch)}</button>`).join('')}</div>
      <div class="row" style="margin-top:12px"><button class="btn sm ghost" id="undo">⌫ 退回</button><button class="btn sm ghost" id="clear">清空</button><button class="btn sm ghost" id="hint">💡 提示</button></div>
      <div class="feedback" id="fb" style="margin-top:12px"></div></section>`,'game');
    const slots=document.getElementById('slots'),bank=document.getElementById('bank'),fb=document.getElementById('fb');
    const paint=()=>{[...slots.children].forEach((s,k)=>{const p=picked[k];s.textContent=p==null?'':letters[p];s.classList.toggle('on',p!=null);});
      bank.querySelectorAll('.ltile').forEach(t=>t.classList.toggle('used',picked.indexOf(+t.dataset.k)>=0));
      const u=document.getElementById('undo'),c=document.getElementById('clear');
      if(u)u.disabled=!picked.length;if(c)c.disabled=!picked.length;};
    const back=()=>{if(lockedQ||!picked.length)return;picked.pop();sfx('tap');paint();};
    let lockedQ=false;
    const check=()=>{const got=picked.map(k=>letters[k]).join('');if(got.length<ans.length)return;lockedQ=true;
      if(got===ans){const pts=Math.max(5,20-hints*5-tries*5);score+=pts;solved++;hintsAll+=hints;sfx('ok');slots.classList.add('ok');say(it.en,0.9);fb.className='feedback ok';fb.innerHTML=`<span>正確 +${pts}</span>`;gRecord(it.id,true,0);i++;setTimeout(ask,900);}
      else{tries++;sfx('no');slots.classList.add('bad');
        if(tries>=2){fb.className='feedback no';fb.innerHTML=`<span>答案：${esc(it.en)}</span>`;gRecord(it.id,false,0);say(it.en,0.9);i++;setTimeout(ask,1500);}
        else{setTimeout(()=>{slots.classList.remove('bad');picked.length=0;paint();lockedQ=false;},480);}}};
    bank.querySelectorAll('.ltile').forEach(t=>t.onclick=()=>{if(lockedQ||picked.indexOf(+t.dataset.k)>=0)return;sfx('tap');picked.push(+t.dataset.k);paint();check();});
    slots.onclick=back;
    document.getElementById('undo').onclick=back;
    document.getElementById('clear').onclick=()=>{if(lockedQ||!picked.length)return;picked.length=0;sfx('tap');paint();};
    document.getElementById('hint').onclick=()=>{if(lockedQ||hints>=2)return;const pos=picked.length;if(pos>=ans.length)return;
      const need=ans[pos];const k=letters.findIndex((ch,idx)=>ch===need&&picked.indexOf(idx)<0);if(k<0)return;hints++;picked.push(k);sfx('tap');paint();check();
      if(hints>=2)document.getElementById('hint').disabled=true;};
    paint();};
  const done=()=>gFinish('spell',score,Math.min(50,Math.round(score/3)),[['拼對',solved+' / '+words.length],['用掉的提示',hintsAll+' 次']]);
  ask();}

function gNeedMore(){h(`<section class="card" style="text-align:center"><h2>再多學一點就能玩</h2><p class="q" style="margin-top:8px">遊戲題目來自你學過的字，先完成第一課再回來。</p><div style="margin-top:14px"><button class="btn" onclick="home()">去上課</button></div></section>`,'game');}

/* 數據頁多一段「遊戲紀錄」，說清楚遊戲算進哪些指標 */
(function(){const _data=window.dataScreen;if(typeof _data!=='function')return;
  window.dataScreen=function(){_data.apply(this,arguments);
    if(document.getElementById('gameStats'))return;
    const G=gstate();const ge=(Array.isArray(S.ev)?S.ev:[]).filter(e=>e&&e[5]==='game');
    const acc=ge.length?Math.round(ge.filter(e=>e[2]).length/ge.length*100):null;
    view.insertAdjacentHTML('beforeend',`<section class="card" id="gameStats"><h2>遊戲紀錄</h2>
      <div class="grid3" style="margin-top:12px"><div class="mini"><b>${G.plays||0}</b><span>總局數</span></div><div class="mini"><b>${ge.length}</b><span>遊戲答題數</span></div><div class="mini"><b>${acc===null?'—':acc+'%'}</b><span>遊戲正確率</span></div></div>
      <div class="plan" style="margin-top:14px">${GAMES.map(g=>`<div><span>${g.icon} ${g.name}</span><span>${G.best[g.id]?G.best[g.id]+' 分':'還沒玩過'}</span></div>`).join('')}</div>
      <div class="adjust" style="margin-top:14px">遊戲答題會計入上面的每日題數、作答速度與弱點排行，答錯的字當天就會被排回複習。「7 天記憶率」只看排程複習，不含遊戲，所以不會被遊戲衝高。遊戲也不會提前推進記憶間隔——那仍然由正式複習決定。</div>
      </section>`);};})();

/* 首頁多一張「玩遊戲記英文」卡 */
(function(){const _home=window.home;if(typeof _home!=='function')return;
  window.home=function(){_home.apply(this,arguments);const g=view.querySelector('.grid3');if(!g||document.getElementById('gameCard'))return;const G=gstate();
    g.insertAdjacentHTML('afterend',`<section class="card gamecard" id="gameCard"><div style="flex:1;min-width:0"><div class="eyebrow gold">ARCADE</div><h2 style="margin-top:4px">玩遊戲記英文</h2><p class="q" style="margin-top:4px">配對、搶答、聽音、拼字 4 款小遊戲，用你學過的字。${G.plays?'已玩 '+G.plays+' 局。':''}</p></div><button class="btn sm" onclick="gameScreen()">🎮 開始玩</button></section>`);};})();
