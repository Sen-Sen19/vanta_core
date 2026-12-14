// net.js - ONLINE 1v1 and 2v2 (up to 4 humans) over PeerJS (WebRTC, no game server of your own).
//
//  HOST-AUTHORITATIVE: one player HOSTS (gets a 4-letter room code) and runs the match exactly like the offline game.
//  The other players (1 for 1v1, up to 3 for 2v2) JOIN with the code. A guest runs NO simulation:
//     guest  -> host : its inputs (~30 Hz, plus every button press at once)
//     host   -> guests: ONE state snapshot (~20 Hz, only what changed) sent to every guest; each interpolates and draws it with the normal draw()
//  ROOM: 4 seats, seat 0 = the host. 1v1 uses seats 0-1 (one per team); 2v2 uses 0-3 (seats 0+1 = TEAM A, seats 2+3 = TEAM B). Fighter index in G.f = seat number.
//  So the two screens can never drift apart. Cost: the guest feels the round-trip delay on its own buttons.
//
//  Snapshots are generic: every fighter field / arena list is walked and sent as JSON, so a new hero or skill needs NO net code.
//  (fighter references -> {$f:idx}, character data that both sides already have -> {$s:path}, functions / canvases / fields starting with "_" are dropped.)
//
//  Uses PeerJS' free cloud broker (STUN only, no TURN relay): a few strict networks (some school / office / mobile ones) cannot connect.
//  If you have a TURN server put it in ICE below.
const Net = (() => {
  const PROTO = 2, PREFIX = 'vantacore-', CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  // ---- CONNECTION HELP (fill in ONE of these so players on strict networks can still connect) ----
  // A) Free TURN relay from metered.ca (sign up -> create an app -> copy its name and API key; free tier ~500 MB/month = many matches):
  const METERED = {app:'Sen0219', key:'195a31e104a72e971faf36020b76d5c2ebb4'};                       // e.g. {app:'vantacore', key:'abc123...'}   (app = the part before .metered.live)
  // B) Or any TURN server you have:
  const TURN = null;                                      // e.g. {urls:['turn:your.server:3478', 'turns:your.server:443?transport=tcp'], username:'u', credential:'p'}
  const STUN = [{urls:'stun:stun.l.google.com:19302'}, {urls:'stun:stun1.l.google.com:19302'}, {urls:'stun:global.stun.twilio.com:3478'}];
  async function getIce(){
    let servers = [...STUN];
    try{
      if(METERED.app && METERED.key){
     const r = await Promise.race([fetch('https://' + METERED.app + '.metered.live/api/v1/turn/credentials?apiKey=' + METERED.key), new Promise((_, no) => setTimeout(no, 5000))]);
        const j = await r.json(); if(Array.isArray(j)) servers = servers.concat(j);
      }
    }catch(e){ console.warn('TURN credentials not loaded', e); }
    if(TURN) servers.push(TURN);
    return {iceServers:servers};
  }
  const HAS_TURN = !!((METERED.app && METERED.key) || TURN);
  const SNAP_MS = 50, INPUT_MS = 33, INTERP_MS = 55;
  const SKIP_F = new Set(['c', 'K', 'cur', 'tgt', 'sh', 'skeletons']);             // fighter fields never sent (static data / recomputed on the guest / local-only / only the logic reads them: draw uses G.skeletons)
  const SKIP_KEY = new Set(['sm']);                                                // art.js builds these while drawing (Nethros' smoke): the guest makes its own
  const SKIP_G = new Set(['cfg', 'mode', 'stars', 'last', 'paused', 'infoPaused', 'me', 'net', 'f', 'parts', 'snapT']);   // parts: sent as events instead (see snapshot)

  let peer = null, conn = null, role = null, code = '';     // conn = (guest) the link to the host
  let seats = [], size = 1, mySeat = 0, roster = [];           // host: seats[i] = {c, pick, ready, occ}; guest: roster[i] = {o, p, r} (occupied, pick, ready)
  let myPick = null, myReady = false, joined = false, inMatch = false, pingMs = 0;
  const NSEAT = 4, need = () => size * 2;
  const ui = {};
  const $q = s => document.querySelector(s);
  const emptySeat = () => ({c:null, pick:null, ready:false, occ:false});

  // ------------------------------------------------------------------ lobby UI
  function status(msg, bad){ ui.status.textContent = msg; ui.status.style.color = bad ? '#ff6b6b' : ''; }
  function step(name){ ui.start.classList.toggle('hide', name !== 'start'); ui.room.classList.toggle('hide', name !== 'room'); }
  function charName(id){ const c = id && charById(id); return c ? c.name : '-'; }
  function viewOf(){
    if(role === 'host') return {you:0, seats:seats.slice(0, need()).map(s => ({o:s.occ ? 1 : 0, p:s.pick, r:s.ready ? 1 : 0}))};
    return {you:mySeat, seats:roster};
  }
  function refresh(){
    if(!ui.seats) return;
    const V = viewOf(), n = size;
    ui.seats.innerHTML = '';
    for(let team = 0; team < 2; team++){
      const col = document.createElement('div'); col.className = 'olteam t' + team;
      const h = document.createElement('div'); h.className = 'olth'; h.textContent = team ? 'TEAM B' : 'TEAM A'; col.appendChild(h);
      for(let k = 0; k < n; k++){
        const s = team * n + k, d = V.seats[s] || {o:0}, b = document.createElement('button');
        b.type = 'button'; b.className = 'olseat' + (d.o ? ' on' : '') + (s === V.you ? ' me' : '') + (d.o && d.r && s !== 0 ? ' rdy' : '');
        const who = s === 0 ? 'HOST' : 'PLAYER ' + (s + 1);
        const st = !d.o ? (role === 'guest' ? 'tap to sit here' : 'waiting...') : s === 0 ? 'host' : d.r ? 'READY' : 'not ready';
        b.innerHTML = '<small>' + who + (s === V.you ? ' (YOU)' : '') + '</small><b>' + (d.o ? charName(d.p) : 'EMPTY') + '</b><em>' + st + '</em>';
        b.disabled = !(role === 'guest' && !d.o && s !== 0);
        b.onclick = () => { if(role === 'guest') send({t:'move', seat:s}); };
        col.appendChild(b);
      }
      ui.seats.appendChild(col);
    }
    ui.grid.querySelectorAll('.tile[data-id]').forEach(t => t.classList.toggle('s1', t.dataset.id === myPick));
    ui.size.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.sz === size));
    if(role === 'host'){
      const all = V.seats.every(s => s.o && s.p), rdy = V.seats.every((s, i) => i === 0 || s.r);
      ui.go.textContent = 'START MATCH'; ui.go.disabled = !(all && rdy && !inMatch);
    }else{ ui.go.textContent = myReady ? 'READY - TAP TO CANCEL' : 'READY'; ui.go.disabled = !(joined && myPick); }
    ui.code.textContent = code;
  }
  function buildGrid(){
    ui.grid.innerHTML = '';
    CHARACTERS.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = 'tile'; b.dataset.id = c.id;
      b.innerHTML = `<span class="no">${i + 1}</span><div class="av"></div><b>${c.name}</b><small class="tt">${c.tag}</small><span class="tag a">YOU</span>`;
      const av = b.querySelector('.av');
      if(c.img) av.innerHTML = art(c); else Preview.mount(av, c);   // real model (preview.js)
      b.onclick = () => {
        myPick = c.id;
        if(role === 'host'){ seats[0].pick = c.id; seats.forEach((s, i) => { if(i) s.ready = false; }); pushRoster(); }
        else{ myReady = false; send({t:'pick', id:myPick}); refresh(); }
      };
      ui.grid.appendChild(b);
    });
    ui.mapwrap.classList.toggle('hide', role !== 'host');   // only the host picks the map (it is sent with the start message)
    ui.size.classList.toggle('hide', role !== 'host');      // ...and 1v1 / 2v2
    if(role === 'host') MapPicker.create($q('#olMaps'), {value:state.map, onChange: id => { state.map = id; }});
  }

  // ------------------------------------------------------------------ connection helpers
  function sendTo(c, m){ try{ if(c && c.open) c.send(m); }catch(e){} }
  function send(m){ sendTo(conn, m); }                                   // guest -> host
  function bcast(m){ for(let i = 1; i < seats.length; i++) if(seats[i].c) sendTo(seats[i].c, m); }   // host -> every guest
  const guestCount = () => seats.filter((s, i) => i && s.occ).length;
  function rosterMsg(i){ return {t:'roster', size, you:i, seats:seats.slice(0, need()).map(s => ({o:s.occ ? 1 : 0, p:s.pick, r:s.ready ? 1 : 0}))}; }
  function pushRoster(){   // host: tell every guest who sits where, then redraw
    for(let i = 1; i < seats.length; i++) if(seats[i].c) sendTo(seats[i].c, rosterMsg(i));
    if(!inMatch && role === 'host') status('share the code - ' + (guestCount() + 1) + ' / ' + need() + ' players in the room');
    refresh();
  }
  function peerOk(){ if(typeof Peer === 'undefined'){ status('PeerJS did not load (are you offline?)', true); return false; } return true; }
  function reset(){
    try{ if(conn) conn.close(); }catch(e){}
    seats.forEach(s => { try{ if(s.c) s.c.close(); }catch(e){} });
    try{ if(peer) peer.destroy(); }catch(e){}
    peer = conn = role = null; code = ''; seats = []; roster = []; size = 1; mySeat = 0; myPick = null; myReady = joined = inMatch = false; pingMs = 0;
  }
  function leave(){ if(!peer && !conn) return; reset(); ui.start && step('start'); ui.status && status('create a room or join one with a code'); }
  function fail(msg){ reset(); step('start'); status(msg, true); if(!$q('#online').classList.contains('active')) { showToast(msg); show('online'); } }

  function newCode(){ let s = ''; for(let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return s; }
  function host(){
    if(!peerOk()) return;
    reset(); role = 'host'; seats = [emptySeat(), emptySeat(), emptySeat(), emptySeat()]; seats[0].occ = true; status('creating a room...'); step('start');
    const tryOpen = async n => {
      code = newCode();
      const ice = await getIce(); if(role !== 'host') return;
      const p = peer = new Peer(PREFIX + code, {config:ice});
      p.on('open', () => { if(peer !== p) return; step('room'); buildGrid(); pushRoster(); });
      p.on('connection', c => hostConn(c));
      p.on('error', err => {
        if(peer !== p) return;
        if(err.type === 'unavailable-id' && n < 6){ try{ p.destroy(); }catch(e){} tryOpen(n + 1); return; }   // code already taken: roll another
        fail(netError(err));
      });
      p.on('disconnected', () => { try{ if(peer === p && !p.destroyed) p.reconnect(); }catch(e){} });          // lost the broker (not a player): the room code stays valid
    };
    tryOpen(0);
  }
  async function join(c0){
    const c = (c0 || '').toUpperCase().replace(/[^A-Z]/g, '');
    if(c.length !== 4){ status('enter the 4-letter room code', true); return; }
    if(!peerOk()) return;
    reset(); role = 'guest'; code = c; status('connecting to room ' + c + '...');
    const my = role, ice = await getIce(); if(role !== my) return;
    const p = peer = new Peer(undefined, {config:ice});
    p.on('open', () => {
      if(peer !== p) return;
      const cn = p.connect(PREFIX + c, {serialization:'json', reliable:true});
      setupConn(cn);
      setTimeout(() => { if(peer === p && conn === cn && !joined) fail('Could not connect to that room (' + (iceState || 'no answer') + '). ' + (HAS_TURN ? 'Check the code and that the host is still waiting.' : 'Your networks probably block direct connections - a TURN relay is needed (see net.js).')); }, 20000);
    });
    p.on('error', err => { if(peer === p) fail(netError(err)); });
  }
  function netError(err){
    const t = err && err.type;
    if(t === 'peer-unavailable') return 'Room not found - check the code';
    if(t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return "Can't reach the matchmaking server";
    if(t === 'browser-incompatible') return 'This browser does not support online play';
    return 'Connection problem' + (t ? ' (' + t + ')' : '');
  }
  let iceState = '';
  function watchIce(c){   // shows what the WebRTC link is doing (checking / failed...) so a failed join can be explained
    iceState = '';
    const hook = () => { const pc = c.peerConnection; if(!pc) return false; pc.addEventListener('iceconnectionstatechange', () => { iceState = 'ice ' + pc.iceConnectionState; if(conn === c && !joined) status('connecting... (' + iceState + ')'); }); return true; };
    if(!hook()){ const t = setInterval(() => { if(hook() || conn !== c) clearInterval(t); }, 100); }
  }

  // ---- GUEST side of the link
  function setupConn(c){
    conn = c; watchIce(c);
    c.on('open', () => { send({t:'hello', proto:PROTO, ver:APP_VERSION}); });
    c.on('data', guestMsg);
    c.on('close', () => { if(conn === c) onHostGone(); });
    c.on('error', () => { if(conn === c) onHostGone(); });
  }
  function onHostGone(){
    const was = inMatch; reset(); step('start');
    if(was){ showToast('HOST DISCONNECTED'); show('menu'); }
    else{ status('the host left the room'); if(!$q('#online').classList.contains('active')) show('online'); }
  }
  function guestMsg(m){
    if(!m || typeof m !== 'object') return;
    switch(m.t){
      case 'welcome': joined = true; step('room'); buildGrid(); status('connected - pick a fighter, then READY'); refresh(); break;
      case 'reject': fail(m.why || 'Rejected'); break;
      case 'roster':
        size = m.size === 2 ? 2 : 1; mySeat = m.you | 0; roster = m.seats || []; const me = roster[mySeat];
        myReady = !!(me && me.r); status('pick a fighter, then READY (tap an empty seat to switch team)'); refresh(); break;
      case 'start': {   // the host starts the match: same fighters in the same seats, my seat = my fighter
        const n = m.n === 2 ? 2 : 1, P = i => charById(m.picks[i]);
        inMatch = true;
        startMatch({mode:'pvp', size:n, net:'guest', me:m.me | 0, map:m.map, flip:!!m.flip, scene:m.scene, player:P(0), allies:n === 2 ? [P(1)] : [], enemy:P(n), foes:n === 2 ? [P(n + 1)] : []});   // the host's map id + world side: everyone loads the SAME map from MAPS
        break;
      }
      case 'lobby': inMatch = false; myReady = false; show('online'); step('room'); status('back in the lobby'); refresh(); break;
      case 'snap': onSnap(m); break;
      case 'pong': pingMs = Math.round(performance.now() - m.n); break;
    }
  }

  // ---- HOST side of the link (one entry per guest)
  function hostConn(c){
    c.on('data', m => hostMsg(c, m));
    c.on('close', () => hostLeft(c));
    c.on('error', () => hostLeft(c));
  }
  function seatIdx(c){ return c._seat > 0 && seats[c._seat] && seats[c._seat].c === c ? c._seat : -1; }
  function reject(c, why){ sendTo(c, {t:'reject', why}); setTimeout(() => { try{ c.close(); }catch(e){} }, 300); }
  function freeSeat(){ for(let i = 1; i < need(); i++) if(!seats[i].occ) return i; return -1; }
  function moveSeat(a, b){
    const A = seats[a]; seats[b] = {c:A.c, pick:A.pick, ready:false, occ:true}; if(A.c) A.c._seat = b; seats[a] = emptySeat();
  }
  function hostMsg(c, m){
    if(role !== 'host' || !m || typeof m !== 'object') return;
    if(m.t === 'hello'){
      if(m.proto !== PROTO || m.ver !== APP_VERSION){ reject(c, 'Different game version (host ' + APP_VERSION + ', you ' + m.ver + ') - hit REFRESH on everyone'); return; }
      if(inMatch){ reject(c, 'A match is already running'); return; }
      if(seatIdx(c) > 0) return;
      const i = freeSeat(); if(i < 0){ reject(c, 'Room is full'); return; }
      seats[i] = {c, pick:null, ready:false, occ:true}; c._seat = i;
      sendTo(c, {t:'welcome', ver:APP_VERSION}); pushRoster(); return;
    }
    const i = seatIdx(c); if(i < 0) return;
    switch(m.t){
      case 'pick': if(!inMatch && charById(m.id)){ seats[i].pick = m.id; seats[i].ready = false; pushRoster(); } break;
      case 'ready': if(!inMatch){ seats[i].ready = !!m.r && !!seats[i].pick; pushRoster(); } break;
      case 'move': { const t = m.seat | 0; if(!inMatch && t >= 1 && t < need() && !seats[t].occ){ moveSeat(i, t); pushRoster(); } break; }
      case 'in': onInput(i, m); break;
      case 'ping': sendTo(c, {t:'pong', n:m.n}); break;
    }
  }
  function hostLeft(c){
    const i = seatIdx(c); if(i < 0 || role !== 'host') return;
    seats[i] = emptySeat();
    if(inMatch){
      const f = G && G.f && G.f[i];
      if(f){ f.remote = false; f.bot = true; f.pl = false; }       // a bot takes over the fighter of whoever left
      delete remoteIn[i]; showToast('PLAYER ' + (i + 1) + ' LEFT - A BOT TOOK OVER');
    }else pushRoster();
  }
  function setSize(n){
    if(role !== 'host' || inMatch || n === size) return;
    if(n === 1){   // 1v1 only has seats 0 and 1: a guest from seat 2 / 3 slides into seat 1 if it is free
      const out = [2, 3].filter(i => seats[i].occ);
      if(out.length > 1 || (out.length === 1 && seats[1].occ)){ status('Too many players in the room for 1 v 1', true); return; }
      if(out.length === 1) moveSeat(out[0], 1);
    }
    size = n; seats.forEach((s, i) => { if(i) s.ready = false; }); pushRoster();
  }

  // ------------------------------------------------------------------ messages (see guestMsg / hostMsg above)
  // ------------------------------------------------------------------ static data both sides already have (K = skills, C = hero info): sent as a path, not as data
  let smap = null, spath = null;
  function buildStatic(){
    smap = new Map(); spath = {};
    const walk = (o, p, d) => {
      if(!o || typeof o !== 'object' || smap.has(o) || d > 9) return;
      smap.set(o, p); spath[p] = o;
      for(const k in o){ const v = o[k]; if(v && typeof v === 'object') walk(v, p + '/' + k, d + 1); }
    };
    G.f.forEach((f, i) => { walk(f.K, 'K' + i, 0); walk(f.c, 'C' + i, 0); });
  }
  const R2 = v => Math.abs(v) >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100;   // fewer digits = smaller packets
  function enc(v, anc, fm){
    if(v === null) return null;
    const t = typeof v;
    if(t === 'number') return isFinite(v) ? R2(v) : 0;
    if(t === 'string' || t === 'boolean') return v;
    if(t !== 'object') return undefined;                                   // functions, symbols
    const fi = fm.get(v); if(fi !== undefined) return {$f:fi};
    const sp = smap.get(v); if(sp !== undefined) return {$s:sp};
    if(anc.has(v)) return undefined;                                       // cycle
    const pr = Object.getPrototypeOf(v);
    if(Array.isArray(v)){
      anc.add(v); const out = v.map(x => { const e = enc(x, anc, fm); return e === undefined ? null : e; }); anc.delete(v); return out;
    }
    if(pr !== Object.prototype && pr !== null) return undefined;           // canvas, typed arrays, Maps...
    anc.add(v); const out = {};
    for(const k in v){ if(k.charCodeAt(0) === 95 || SKIP_KEY.has(k)) continue; const e = enc(v[k], anc, fm); if(e !== undefined) out[k] = e; }
    anc.delete(v); return out;
  }
  function merge(old, v){   // {$m:{...}, $n} = only the changed fields of an object ($n: it is a new object)
    const o = (!v.$n && old && typeof old === 'object' && !Array.isArray(old)) ? old : {};
    for(const k in v.$m) o[k] = dec(v.$m[k]);
    return o;
  }
  function dec(v){
    if(v === null || typeof v !== 'object') return v;
    if(Array.isArray(v)) return v.map(dec);
    if(v.$m !== undefined) return merge(undefined, v);
    if(v.$f !== undefined) return G.f[v.$f];
    if(v.$s !== undefined) return spath[v.$s];
    if(v.$u) return undefined;
    const o = {}; for(const k in v) o[k] = dec(v[k]); return o;
  }

  // ------------------------------------------------------------------ HOST: run the match, send snapshots, read every guest's inputs
  let sentCache = {}, sentObj = {}, snapAcc = 0, snapN = 0, remoteIn = {}, sentParts = new WeakSet();
  function dropSub(key){ const p = key + '.'; for(const k in sentCache) if(k.startsWith(p)) delete sentCache[k]; }
  function resetRemote(i){ remoteIn[i] = {l:0, r:0, held:false, aim:null, bAim:null, dragB:false, skAim:null, ay:0, jq:false, dq:false, aq:false, skq:null}; }
  function hostStart(g){
    inMatch = true; sentCache = {}; sentObj = {}; sentParts = new WeakSet(); snapAcc = 0; snapN = 0; remoteIn = {}; buildStatic();
    const picks = g.f.map(f => f.c.id), n = g.cfg.size || 1;
    g.f.forEach(f => {   // every seat with a live guest is driven by the network; an empty seat (a guest left before a rematch) is a bot
      if(f.idx === 0) return;
      const s = seats[f.idx], live = !!(s && s.c && s.c.open);
      f.remote = live; f.bot = !live; f.pl = live; if(live) resetRemote(f.idx);
    });
    for(let i = 1; i < g.f.length; i++){ const s = seats[i]; if(s && s.c) sendTo(s.c, {t:'start', n, picks, map:g.mapId, flip:g.flip, scene:g.scene, me:i}); }   // map id (not the platform list): the guests build the same hand-made map
  }
  function onInput(i, m){
    const R = remoteIn[i]; if(!R) return;
    R.l = m.l ? 1 : 0; R.r = m.r ? 1 : 0; R.held = !!m.held; R.aim = m.aim || null; R.bAim = m.bAim || null; R.dragB = !!m.dragB; R.skAim = m.skAim || null; R.ay = +m.ay || 0;
    if(m.jq) R.jq = true; if(m.dq) R.dq = true; if(m.aq) R.aq = true;
    if(m.sk && m.sk.length){ const s = m.sk[m.sk.length - 1]; R.skq = {i:s.i, ax:s.ax, ay:s.ay, drag:!!s.drag, m:s.m}; }
  }
  function take(i){   // the arena calls this once per tick for every remote fighter: held state stays, one-shot presses are consumed
    if(!remoteIn[i]) resetRemote(i);
    const R = remoteIn[i], o = {...R}; R.jq = R.dq = R.aq = false; R.skq = null; return o;
  }
  function snapshot(){
    const fm = new Map(); G.f.forEach((f, i) => fm.set(f, i));
    const out = {}, anc = new Set();
    const put = (key, val, dst, k) => {                  // send val only if it changed since the last snapshot
      let e = enc(val, anc, fm); if(e === undefined) e = {$u:1};
      const s = JSON.stringify(e);
      if(sentCache[key] !== s){ sentCache[key] = s; dst[k] = e; return true; }
      return false;
    };
    const putD = (key, val, dst, k) => {                 // same, but a plain object is diffed one level deeper (a big object with one moving field costs only that field)
      const plain = val && typeof val === 'object' && !Array.isArray(val) && !fm.has(val) && !smap.has(val) && Object.getPrototypeOf(val) === Object.prototype;
      const was = sentObj[key];
      if(!plain){ if(was !== undefined){ delete sentObj[key]; dropSub(key); } return put(key, val, dst, k); }
      const fresh = was !== val;                         // a NEW object (e.g. a skill just started): the guest must build it from scratch
      if(fresh){ sentObj[key] = val; dropSub(key); delete sentCache[key]; }
      const sub = {}; let any = false;
      for(const sk in val){ if(sk.charCodeAt(0) === 95 || SKIP_KEY.has(sk)) continue; if(put(key + '.' + sk, val[sk], sub, sk)) any = true; }
      if(any || fresh) dst[k] = {$m:sub, $n:fresh ? 1 : 0};
    };
    out.f = G.f.map((f, i) => { const d = {}; for(const k in f){ if(SKIP_F.has(k) || k.charCodeAt(0) === 95) continue; putD(i + '.' + k, f[k], d, k); } return d; });
    for(const k in G){
      if(SKIP_G.has(k) || k.charCodeAt(0) === 95) continue;
      putD('G.' + k, G[k], out, k);
    }
    // PARTICLES are cosmetic and the biggest thing by far: send each NEW one once (the guest ages it locally with the same stepFx), and only
    // the long-lived ones (vomit sludge...) as a list. Both lists are encoded without the diff cache.
    const pn = [], pl = [];
    for(const q of G.parts){ if(q.life > 1.2) pl.push(q); else if(!sentParts.has(q)){ sentParts.add(q); if(pn.length < 60) pn.push(q); } }
    if(pn.length) out.pn = enc(pn, anc, fm);
    put('G.pl', pl, out, 'pl');
    return out;
  }
  function hostTick(dt){
    if(!seats.some((s, i) => i && s.c && s.c.open)) return;
    snapAcc += dt * 1000;
    if(snapAcc >= SNAP_MS){ snapAcc = snapAcc % SNAP_MS; bcast({t:'snap', n:++snapN, d:snapshot()}); }   // ONE delta snapshot for everybody (every guest gets every snapshot, in order)
  }

  let pend = null, lastIn = 0, lastInStr = '', lastPing = 0;
  function guestStart(g){
    inMatch = true; pend = {jq:false, dq:false, aq:false, sk:[]}; lastIn = 0; lastInStr = ''; lastPing = 0; buildStatic(); G._ps = []; G.partsL = [];
    G.f.forEach(f => { f._tx = f.x; f._ty = f.y; f._px = f.x; f._py = f.y; f._pt = 0; });
  }
  function onSnap(m){
    if(!G || G.net !== 'guest' || !m.d) return;
    const d = m.d, now = performance.now();
    if(d.f) d.f.forEach((fd, i) => {
      const f = G.f[i]; if(!f) return;
      let moved = false;
      for(const k in fd){
        const v = fd[k] && fd[k].$m !== undefined ? merge(f[k], fd[k]) : dec(fd[k]);
        if(k === 'x' || k === 'y'){
          // x and y share ONE timer (_pt), so when either arrives BOTH axes must restart from where they are drawn right now.
          // (Before: a snapshot with only x reset the timer but left _py stale -> y snapped back toward an old value = bounce.)
          if(!moved){ f._px = f.x; f._py = f.y; f._pt = now; moved = true; }
          f['_t' + k] = v;
        }
        else f[k] = v;
      }
    });
    for(const k in d){
      if(k === 'f') continue;
      if(k === 'pn') G._ps.push(...dec(d.pn));                // new particles join the local ones
      else if(k === 'pl') G.partsL = dec(d.pl);              // long-lived ones are replaced
      else G[k] = d[k] && d[k].$m !== undefined ? merge(G[k], d[k]) : dec(d[k]);
    }
    G.snapT = now;
  }
  function guestFrame(dt){
    const now = performance.now();
    // 1) inputs out
    if(typeof mouseAimTick === 'function') mouseAimTick();
    if(typeof ctlAimSync === 'function') ctlAimSync();   // aimed basic attack: which hero I am + Ctl.bAim for this frame
    const I = worldIn();   // MIRRORED VIEW: left / right and horizontal aim are turned back into WORLD directions here, so the host just gets plain inputs
    if(Ctl.jump){ pend.jq = true; Ctl.jump = false; }
    if(Ctl.drop){ pend.dq = true; Ctl.drop = false; }
    if(Ctl.atk){ pend.aq = true; Ctl.atk = false; }
    [0, 1, 2].forEach(i => { if(I.sk[i]){ pend.sk.push({i, ax:I.sk[i].ax, ay:I.sk[i].ay, drag:I.sk[i].drag, m:I.sk[i].m}); Ctl.sk[i] = null; } });
    const aim = I.atkV || (Math.hypot(I.sx, I.sy) > .4 ? {x:I.sx, y:I.sy} : null);
    const skAim = I.aim && I.aim.drag && !I.aim.cancel ? I.aim : null;
    const bAim = I.bAim, st = {l:I.l, r:I.r, held:Ctl.held, ay:Ctl.dn - Ctl.up, aim:aim ? {x:R2(aim.x), y:R2(aim.y)} : null, bAim:bAim ? {x:R2(bAim.x), y:R2(bAim.y)} : null, dragB:!!Ctl.dragBeforeHold,   // aimed basic attack (ranged heroes): the aim + the 'dragged before the held-key time' flag
       skAim:skAim ? {i:skAim.i, x:R2(skAim.ax), y:R2(skAim.ay)} : null};
    const ss = JSON.stringify(st), flags = pend.jq || pend.dq || pend.aq || pend.sk.length;
    if(flags || (now - lastIn >= INPUT_MS && (ss !== lastInStr || now - lastIn >= 150))){
      send({t:'in', ...st, jq:pend.jq, dq:pend.dq, aq:pend.aq, sk:pend.sk});
      pend = {jq:false, dq:false, aq:false, sk:[]}; lastIn = now; lastInStr = ss;
    }
    if(now - lastPing > 2000){ lastPing = now; send({t:'ping', n:now}); }
    // 2) local clock + cosmetics + smoothing between snapshots
    if(!(G.hs > 0)) G.t += dt;
    if(G.cd > 0) G.cd = Math.max(0, G.cd - dt);   // 3-2-1 runs locally between the host's snapshots
    if(G.cine) G.cine.t += dt;                      // ultimate cutscene clock between snapshots
    G.parts = G._ps; stepFx(dt); G._ps = G.parts; G.parts = G._ps.concat(G.partsL);   // short particles are simulated here, long-lived ones come from the host
    G.shake = Math.max(0, (G.shake || 0) - dt);
    (G.sh || []).forEach(s => { s.x += (s.vx || 0) * dt; s.y += (s.vy || 0) * dt; if(s.g) s.vy += s.g * dt; });   // projectiles keep flying until the next snapshot corrects them
    G.f.forEach(f => {
      const k = f._pt ? Math.min(1, (now - f._pt) / INTERP_MS) : 1;
      if(Math.abs(f._tx - f._px) > 220 || Math.abs(f._ty - f._py) > 220){ f.x = f._tx; f.y = f._ty; }   // teleport / respawn: no sliding
      else{ f.x = f._px + (f._tx - f._px) * k; f.y = f._py + (f._ty - f._py) * k; }
    });
    G.f.forEach(f => { if(!f.dead) f.cur = foeOf(f); });
  }

  // ------------------------------------------------------------------ lobby wiring
  function lobby(){   // after a match: back to the fighter pick (the host tells the guests to come along)
    if(role === 'host'){ seats.forEach((s, i) => { if(i) s.ready = false; }); bcast({t:'lobby'}); }
    inMatch = false; myReady = false; show('online'); step('room');
    if(role === 'host') pushRoster(); else{ status('pick a fighter, then READY'); refresh(); }
  }
  function init(){
    ['status', 'start', 'room', 'seats', 'size', 'grid', 'go', 'code', 'mapWrap'].forEach(k => ui[k.replace('mapWrap', 'mapwrap')] = $q('#ol' + k[0].toUpperCase() + k.slice(1)));
    ui.join = $q('#olJoinCode');
    $q('#btnMulti').classList.remove('locked'); $q('#btnMulti').disabled = false; $q('#btnMulti').removeAttribute('aria-disabled');
    $q('#btnMulti').innerHTML = '&#127760; MULTIPLAYER';
    $q('#btnMulti').onclick = () => { reset(); step('start'); status('create a room or join one with a code'); show('online'); };
    $q('#olHost').onclick = host;
    $q('#olJoinBtn').onclick = () => join(ui.join.value);
    ui.join.addEventListener('keydown', e => { if(e.key === 'Enter') join(ui.join.value); });
    ui.join.addEventListener('input', () => { ui.join.value = ui.join.value.toUpperCase().replace(/[^A-Z]/g, ''); });
    ui.size.querySelectorAll('button').forEach(b => b.onclick = () => setSize(+b.dataset.sz));
    $q('#olBack').onclick = () => show('menu');
    $q('#olLeave').onclick = () => show('menu');
    ui.go.onclick = () => {
      if(role === 'host'){
        const n = size, ok = seats.slice(0, need()).every((s, i) => s.occ && s.pick && (i === 0 || s.ready));
        if(!ok || inMatch) return;
        const P = i => charById(seats[i].pick);
        startMatch({mode:'pvp', size:n, net:'host', me:0, map:state.map || 'random', flip:Math.random() < .5, player:P(0), allies:n === 2 ? [P(1)] : [], enemy:P(n), foes:n === 2 ? [P(n + 1)] : []});   // the host picks the map; a coin flip decides which team spawns on which world side
      }else{ myReady = !myReady; send({t:'ready', r:myReady}); refresh(); }
    };
  }
  init();

  return {
    hostStart, hostTick, take, guestStart, guestFrame, lobby, leave,
    label: () => 'ONLINE' + (size === 1 ? ' 1v1' : '') + (role === 'guest' && pingMs ? '  -  ' + pingMs + ' ms' : '') + (role === 'host' ? '  -  HOST' : ''),
    _dbg: {snapshot, enc, dec, buildStatic, get sentCache(){ return sentCache; }}
  };
})();