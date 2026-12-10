import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
const source = name => readFileSync(new URL('../public/' + name, import.meta.url),'utf8');

test('school-wide override expires on next Pacific school date', () => {
  const window = {};
  new Function('window',source('info-core.js'))(window);
  const now = new Date('2026-12-03T18:00:00Z'), next = new Date('2026-12-04T18:00:00Z');
  const key = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  const entries = [{start:'00:00',end:'23:59',slot:1}];
  const config = {calendarConfigured:true,bellConfigured:true,calendar:{[key(now)]:{dayType:'A',status:'school',schedule:'auto'},[key(next)]:{dayType:'B',status:'school',schedule:'auto'}},bellSchedules:{regular:entries,allPeriodsLateStart:entries},specialScheduleOverride:{date:'2026-12-03',key:'allPeriodsLateStart'},lateStartDays:[]};
  assert.equal(window.CALInfo.scheduleForNow(config,{},now).key,'allPeriodsLateStart');
  assert.equal(window.CALInfo.scheduleForNow(config,{},next).key,'regular');
  assert.ok(!window.CALInfo.snapshot(config,{},now).scheduleRemaining.includes('remaining'));
});

test('priority seats are reserved when possible and fixed assignments take precedence', () => {
  const app = source('app.js');
  const body = app.slice(app.indexOf('  function randomFloat()'),app.indexOf('  function manualMoveStudent('));
  const solve = new Function(`const window={crypto:null}; const TABLE_HISTORY_LIMIT=4;
    const effectiveLayoutForClass=()=>true, layoutHasSeats=()=>true;
    const layoutSeatInfos=cls=>cls.seats;
    const seatInfoFor=(cls,n)=>cls.seats.find(s=>s.number===Number(n));
    const validSeat=(n,cls)=>!!seatInfoFor(cls,n);
    const tableForSeat=(n,cls)=>seatInfoFor(cls,n)?.tableId||null;
    const separationGroupsForClass=cls=>cls.separationGroups||[];
    const separationPairAllowed=(cls,a,b)=>tableForSeat(a,cls)!==tableForSeat(b,cls);
    `+body+'return findValidShuffle;')();
  const seats = Array.from({length:8},(_,i)=>({number:i+1,tableId:'T'+Math.floor(i/2),column:i,row:1}));
  const make = n=>({seats,students:Array.from({length:n},(_,i)=>({id:'S'+i,seat:i+1,fixed:false})),fillLastSeats:[7,8],separationGroups:[],buddyGroups:[],tableHistory:{}});
  for (const n of [4,6,7,8]) {
    const result = solve(make(n));
    assert.ok(result.placements);
    assert.equal(result.lowPriorityCount,Math.max(0,n-6));
  }
  const fixed=make(4);
  fixed.students[0].fixed=true;
  fixed.students[0].seat=7;
  const result=solve(fixed);
  assert.equal(result.placements.get('S0'),7);
  assert.equal(result.lowPriorityCount,1);
  assert.ok(app.includes("cls.fillLastSeats = $$('[data-fill-last-seat]:checked'"));
});

test('dashboard starts, switches layouts and resets timer on close without overwriting typed input', () => {
  const map=new Map(), intervals=[];
  const make=id=>({id,hidden:false,value:id==='timerInput'?'5:00':'',textContent:'',dataset:{},attrs:{},handlers:{},classList:{set:new Set(),toggle(k,on){if(on===undefined)on=!this.set.has(k);on?this.set.add(k):this.set.delete(k);return on},contains(k){return this.set.has(k)}},style:{setProperty(){}},setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]??null},addEventListener(k,v){this.handlers[k]=v},focus(){},select(){},contains(){return false}});
  const get=id=>{if(!map.has(id))map.set(id,make(id));return map.get(id)};
  for(const m of source('dashboard.html').matchAll(/id="([\w-]+)"([^>]*?)>/g))get(m[1]).hidden=/\bhidden\b/.test(m[2]);
  const layouts=['classic','quadrant','notes'].map(k=>({...make(k),dataset:{dashboardLayout:k}}));
  const presets=[30,60,300].map(k=>({...make(k),dataset:{addTimer:k}}));
  const doc={querySelector:s=>get(s.startsWith('#')?s.slice(1):s),querySelectorAll:s=>s.includes('data-dashboard-layout')?layouts:s.includes('data-add-timer')?presets:[],addEventListener(){},hidden:false,title:''};
  new Function('document','window','localStorage','fetch','setInterval',source('dashboard.js'))(doc,{}, {getItem(){return null},setItem(){}},()=>Promise.resolve({ok:true,json:async()=>({schoolConfig:null})}),(fn,ms)=>{if(ms===1000)intervals.push(fn)});
  assert.ok(get('clockTime').textContent);
  layouts[1].handlers.click();
  assert.equal(get('quadrantCountdownCard').hidden,false);
  get('timerToggleBtn').handlers.click();
  get('timerInput').value='2:30';
  intervals[intervals.length-1]();
  assert.equal(get('timerInput').value,'2:30');
  get('timerStartBtn').handlers.click();
  assert.equal(get('timerRemaining').textContent,'2:30');
  get('timerCloseBtn').handlers.click();
  assert.equal(get('timerCard').hidden,true);
  assert.equal(get('timerSetup').hidden,false);
  get('timerToggleBtn').handlers.click();
  assert.equal(get('timerInput').value,'2:30');
});

test('native music random start, loop, mute, persistence and background playback', async () => {
  const map=new Map(), handlers={}, saved=new Map();
  const make=id=>({id,hidden:false,value:id==='timerInput'?'5:00':'',textContent:'',dataset:{},attrs:{},handlers:{},classList:{set:new Set(),toggle(k,on){if(on===undefined)on=!this.set.has(k);on?this.set.add(k):this.set.delete(k);return on},contains(k){return this.set.has(k)}},style:{setProperty(){}},setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]??null},addEventListener(k,v){this.handlers[k]=v},focus(){},select(){},contains(){return false}});
  const get=id=>{if(!map.has(id))map.set(id,make(id));return map.get(id)};
  for(const m of source('dashboard.html').matchAll(/id="([\w-]+)"([^>]*?)>/g))get(m[1]).hidden=/\bhidden\b/.test(m[2]);
  const audio=get('musicAudio');
  Object.assign(audio,{duration:NaN,currentTime:0,paused:true,volume:1,muted:false,loop:false,src:'',error:null,
    play(){this.paused=false;return Promise.resolve()},
    pause(){this.paused=true;this.handlers.pause()},
    removeAttribute(name){if(name==='src')this.src='';else delete this.attrs[name]},
    load(){this.duration=NaN;this.currentTime=0;this.error=null;}
  });
  const layouts=['classic','quadrant','notes'].map(k=>({...make(k),dataset:{dashboardLayout:k}}));
  const doc={querySelector:s=>get(s.startsWith('#')?s.slice(1):s),querySelectorAll:s=>s.includes('data-dashboard-layout')?layouts:[],addEventListener(k,fn){(handlers[k]||=[]).push(fn)},hidden:false,title:''};
  const storage={getItem(k){return saved.get(k)??null},setItem(k,v){saved.set(k,v)}};
  let random=.25;
  const math=Object.create(Math);math.random=()=>random;
  new Function('document','window','localStorage','fetch','setInterval','Math',source('dashboard.js'))(doc,{},storage,()=>Promise.resolve({ok:true,json:async()=>({schoolConfig:null})}),()=>{},math);
  assert.equal(audio.loop,true);
  assert.equal(audio.src,'');
  get('musicToggleBtn').handlers.click();
  assert.equal(audio.src,'/media/lofi');
  audio.duration=36000;
  audio.handlers.loadedmetadata();
  assert.equal(audio.currentTime,9000);
  audio.handlers.playing();
  assert.ok(get('musicToggleBtn').classList.contains('music-playing'));
  assert.equal(get('musicStatus').hidden,true);
  get('musicVolume').value='35';get('musicVolume').handlers.input();
  assert.equal(audio.volume,.35);
  get('musicVolume').value='0';get('musicVolume').handlers.input();
  assert.equal(audio.muted,true);
  get('musicMuteBtn').handlers.click();
  assert.equal(audio.muted,false);assert.equal(audio.volume,.35);
  assert.equal(saved.get('cal-dashboard-music-volume'),'35');
  doc.hidden=true;handlers.visibilitychange.forEach(fn=>fn());
  assert.equal(audio.paused,false);
  doc.hidden=false;handlers.visibilitychange.forEach(fn=>fn());
  assert.equal(audio.paused,false);
  audio.currentTime=0;audio.handlers.playing();
  assert.equal(audio.currentTime,0); // native loop never re-randomizes
  layouts[2].handlers.click();assert.equal(audio.paused,false);
  get('musicToggleBtn').handlers.click();
  assert.equal(audio.paused,true);assert.equal(audio.src,'');assert.equal(get('musicPanel').hidden,true);
  random=.75;get('musicToggleBtn').handlers.click();
  audio.duration=36000;audio.handlers.loadedmetadata();
  assert.equal(audio.currentTime,27000);
  audio.error={code:2};audio.handlers.error();
  assert.equal(audio.paused,true);assert.equal(get('musicPanel').hidden,false);
  assert.ok(get('musicStatus').textContent.includes('Music unavailable'));
  get('musicToggleBtn').handlers.click();assert.equal(audio.paused,false);
});

async function verifyPersonalization(js, html) {
  const photo = 'data:image/jpeg;base64,QUJD';
  const saved = new Map();
  const make = id => ({id,hidden:false,value:id==='timerInput'?'5:00':'',textContent:'',innerHTML:'',dataset:{},attrs:{},handlers:{},classList:{set:new Set(),toggle(k,on){if(on===undefined)on=!this.set.has(k);on?this.set.add(k):this.set.delete(k);return on},contains(k){return this.set.has(k)}},style:{setProperty(){}},setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]??null},addEventListener(k,v){this.handlers[k]=v},focus(){},select(){},click(){this.clicked=true},contains(){return false}});
  const storage = {getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)};
  function launch() {
    const map = new Map();
    const get = id=>{if(!map.has(id))map.set(id,make(id));return map.get(id)};
    for(const m of html.matchAll(/id="([\w-]+)"([^>]*?)>/g))get(m[1]).hidden=/\bhidden\b/.test(m[2]);
    const layouts=['classic','quadrant','notes'].map(k=>({...make(k),dataset:{dashboardLayout:k}}));
    const doc={querySelector:s=>get(s.startsWith('#')?s.slice(1):s),querySelectorAll:s=>s.includes('data-dashboard-layout')?layouts:[],addEventListener(){},hidden:false,title:'',createElement(tag){if(tag!=='canvas')throw new Error('Unexpected element');return {getContext:()=>({fillRect(){},drawImage(){}}),toDataURL:()=>photo}}};
    class Reader { readAsDataURL(){this.result=photo;this.onload()} }
    class Picture { constructor(){this.width=2400;this.height=1350} set src(value){this.onload()} }
    new Function('document','window','localStorage','fetch','setInterval','FileReader','Image','URL',js)(doc,{},storage,()=>Promise.resolve({ok:true,json:async()=>({schoolConfig:null})}),()=>{},Reader,Picture,URL);
    return {get,layouts};
  }
  let {get,layouts} = launch();
  const board=()=>get('.public-dashboard-board');
  assert.equal(board().classList.contains('photo-background'),false);
  get('backgroundBtn').handlers.click();
  assert.ok(get('backgroundFile').clicked);
  get('backgroundFile').files=[{type:'image/jpeg',size:1000}];
  await get('backgroundFile').handlers.change();
  assert.ok(board().classList.contains('photo-background'));
  assert.ok(board().style.backgroundImage.includes(photo));
  assert.equal(JSON.parse(saved.get('cal-dashboard-background-v1')).enabled,true);
  get('backgroundBtn').handlers.click();
  assert.equal(get('backgroundMenu').hidden,false);
  get('backgroundToggle').handlers.click();
  assert.equal(board().classList.contains('photo-background'),false);
  ({get,layouts}=launch());
  assert.equal(get('backgroundToggle').textContent,'Enable');
  get('backgroundToggle').handlers.click();
  assert.ok(board().classList.contains('photo-background'));
  get('backgroundRemove').handlers.click();
  assert.equal(JSON.parse(saved.get('cal-dashboard-background-v1')).image,'');
  assert.equal(board().classList.contains('photo-background'),false);
  get('agendaToggleBtn').handlers.click();
  assert.equal(get('dayCard').hidden,true);
  assert.equal(get('agendaCard').hidden,false);
  get('agendaPreview').handlers.click();
  assert.equal(get('agendaEditor').hidden,false);
  get('agendaInput').value='## Learning target\n**Practice** loops\n- Warm-up\n- <img src=x onerror=alert(1)>';
  get('agendaInput').handlers.input();
  get('agendaInput').handlers.blur();
  assert.equal(get('agendaEditor').hidden,true);
  assert.ok(get('agendaPreview').innerHTML.includes('<h2>Learning target</h2>'));
  assert.ok(get('agendaPreview').innerHTML.includes('<strong>Practice</strong>'));
  assert.ok(get('agendaPreview').innerHTML.includes('<ul>'));
  assert.ok(get('agendaPreview').innerHTML.includes('&lt;img'));
  assert.equal(get('agendaPreview').innerHTML.includes('<img'),false);
  get('timerToggleBtn').handlers.click();
  assert.equal(get('agendaCard').hidden,false); // Classic: timer and agenda can coexist.
  assert.equal(get('timerCard').hidden,false);
  layouts[1].handlers.click();
  assert.equal(get('agendaCard').hidden,true); // Four tiles: timer replaces the same tile.
  assert.equal(get('dayCard').hidden,true);
  assert.equal(get('timerToggleBtn').hidden,false);
  get('timerCloseBtn').handlers.click();
  assert.equal(get('agendaCard').hidden,false);
  get('agendaToggleBtn').handlers.click();
  assert.equal(get('dayCard').hidden,false);
  assert.equal(get('agendaCard').hidden,true);
  get('agendaToggleBtn').handlers.click();
  ({get,layouts}=launch());
  assert.equal(get('agendaCard').hidden,false);
  assert.ok(get('agendaPreview').innerHTML.includes('<h2>Learning target</h2>'));
  layouts[2].handlers.click();
  assert.equal(get('agendaCard').hidden,false);
  assert.equal(get('agendaToggleBtn').hidden,true);
  assert.equal(get('clockCard').hidden,false);
  assert.equal(get('dayCard').hidden,true);
  assert.equal(get('scheduleCard').hidden,true);
  assert.equal(get('quadrantCountdownCard').hidden,false);
  assert.equal(get('notesDayToggleBtn').hidden,false);
  get('notesDayToggleBtn').handlers.click();
  assert.equal(get('clockCard').hidden,true);
  assert.equal(get('dayCard').hidden,false);
  assert.equal(get('notesClockSymbol').hidden,false);
  get('timerToggleBtn').handlers.click();
  assert.equal(get('timerCard').hidden,false);
  assert.equal(get('agendaCard').hidden,false);
  assert.equal(get('quadrantCountdownCard').hidden,false);
  assert.equal(get('dayCard').hidden,true);
  get('timerCloseBtn').handlers.click();
  assert.equal(get('dayCard').hidden,false);
  get('notesDayToggleBtn').handlers.click();
  assert.equal(get('clockCard').hidden,false);
  get('agendaPreview').handlers.click();
  get('agendaInput').value='## Agenda\n- [Classroom](https://classroom.google.com)\n- [Query](https://example.com/?a=1&b=2)\n- [Bad](javascript:alert(1))\n- [Bad data](data:text/html,evil)\n- [User info](https://fake.example@real.example)\n- [Quoted](https://example.com/"onclick="alert(1))\n- \x60[Code](https://example.com)\x60\n- <script>alert(1)</script>';
  get('agendaInput').handlers.input();
  get('agendaInput').handlers.blur();
  const rendered=get('agendaPreview').innerHTML;
  assert.ok(rendered.includes('href="https://classroom.google.com/" target="_blank" rel="noopener noreferrer"'));
  assert.ok(rendered.includes('href="https://example.com/?a=1&amp;b=2"'));
  assert.equal(rendered.includes('href="javascript:'),false);
  assert.equal(rendered.includes('href="data:'),false);
  assert.equal(rendered.includes('href="https://fake.example@'),false);
  assert.equal(rendered.includes(' onclick='),false);
  assert.ok(rendered.includes('<code>[Code](https://example.com)</code>'));
  assert.equal(rendered.includes('<script>'),false);
  get('agendaPreview').handlers.click({target:{closest:()=>({})}});
  assert.equal(get('agendaEditor').hidden,true);
  get('agendaPreview').handlers.keydown({key:'Enter',target:{},preventDefault(){throw Error('Link keyboard navigation was intercepted')}});
  const dialog=get('agendaHelpDialog');
  dialog.showModal=()=>{dialog.open=true};
  dialog.close=()=>{dialog.open=false;dialog.handlers.close()};
  get('agendaHelpBtn').handlers.click();
  assert.equal(dialog.open,true);
  get('agendaHelpDone').handlers.click();
  assert.equal(dialog.open,false);
  get('notesDayToggleBtn').handlers.click();
  ({get,layouts}=launch());
  assert.equal(get('agendaCard').hidden,false);
  assert.equal(get('dayCard').hidden,false);
  assert.equal(get('clockCard').hidden,true);
  assert.ok(get('agendaPreview').innerHTML.includes('href="https://classroom.google.com/"'));
  layouts[0].handlers.click();
  assert.equal(get('clockCard').hidden,false);
  assert.equal(get('scheduleCard').hidden,false);
  assert.equal(get('notesDayToggleBtn').hidden,true);
  assert.equal(get('agendaToggleBtn').hidden,false);
}
test('dashboard local photo upload, disable/enable/remove, safe Markdown, writing help and all three layouts', async () => verifyPersonalization(source('dashboard.js'), source('dashboard.html')));

test('music endpoint selects MP3 or WebM with the correct MIME type', async () => {
  const server=source('../server.js');
  const body=server.slice(server.indexOf('async function resolveMusicFile()'),server.indexOf("app.get('/draw-chart'"));
  const files=new Map();
  const stat=async filename=>{
    if (!files.has(filename)) throw Object.assign(new Error('not found'),{code:'ENOENT'});
    return {size:files.get(filename),isFile:()=>true};
  };
  let route;
  const app={get(paths,handler){route=handler;}};
  new Function('stat','app',body)(stat,app);
  async function request() {
    const result={status:200};
    const res={type(type){result.type=type;return this;},status(code){result.status=code;return this;},json(data){result.data=data;return this;},sendFile(filename,options,cb){result.filename=filename;result.options=options;cb();}};
    await route({},res,error=>{throw error;});
    return result;
  }
  assert.equal((await request()).status,404);
  files.set('/app/music/lofi.webm',1234);
  let result=await request();
  assert.equal(result.filename,'/app/music/lofi.webm');
  assert.equal(result.type,'audio/webm');
  assert.equal(result.options.acceptRanges,true);
  files.set('/app/music/lofi.mp3',4321);
  result=await request();
  assert.equal(result.filename,'/app/music/lofi.mp3');
  assert.equal(result.type,'audio/mpeg');
  files.set('/app/music/lofi.mp3',0);
  assert.equal((await request()).filename,'/app/music/lofi.webm');
});
