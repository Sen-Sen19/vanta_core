// heroselect.js - the hero select UI (big FACE portrait + roster + info + skills) and the map picker. Styles: select.css.
// Both pieces only READ existing data: Characters.list (info.js), Characters.skillsOf (skills.js names / descriptions), the real model via Preview.mountFace (preview.js). No character is defined or edited here.
//   const hs = HeroSelect.create(hostEl, {value, onPick(id), random:true, actions:[buttons...]})
//     hs.set(id, instant)  focus a hero (portrait / info / skills update)      hs.get() -> id      hs.el
//   const mp = MapPicker.create(hostEl, {value, onChange(id)})                  hs/mp.set(id)       mp.get() -> 'classic' | ... | 'random'
// Used by the fighter select screen (main.js) and by the online lobby (net.js), so both look and behave the same.
const HeroSelect = (() => {
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if(cls) e.className = cls; if(txt != null) e.textContent = txt; return e; };
  const MAXV = {hp:340, arm:12, spd:6.5};   // roster maxima: the stat bars are relative to these
  const firstSentence = (t, n = 150) => { t = String(t || '').replace(/\s+/g, ' ').trim(); const m = t.match(/^.*?[.!?](\s|$)/); const s = m ? m[0].trim() : t; return s.length > n ? s.slice(0, n - 1).trim() + '\u2026' : s; };
  const hexRgb = h => { const n = parseInt(/^#[0-9a-f]{6}$/i.test(h) ? h.slice(1) : '8899aa', 16); return (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255); };

  function kit(c){   // the passive / abilities / ultimate of a hero, from its existing skills.js (name + description)
    const K = Characters.skillsOf(c.id), out = [];
    if(K.passive && K.passive.name) out.push({tag:'PAS', name:K.passive.name, desc:K.passive.desc});
    const B = K.basic || {};
    if(B.unleash && B.unleash.name) out.push({tag:'HOLD', name:B.unleash.name, desc:B.unleash.desc});
    else if(B.burst && B.burst.name) out.push({tag:'HOLD', name:B.burst.name, desc:B.burst.desc});
    else if(K.hold && K.hold.name) out.push({tag:'HOLD', name:K.hold.name, desc:K.hold.desc});
    (K.skills || []).forEach((d, i) => { if(d && d.name) out.push({tag:i ? 'II' : 'I', name:d.name, desc:d.desc}); });
    if(K.ultimate && K.ultimate.name) out.push({tag:'ULT', name:K.ultimate.name, desc:K.ultimate.desc});
    else if(c.ult && c.ult !== 'TBD') out.push({tag:'ULT', name:c.ult, desc:''});
    return out;
  }
  function blurb(c, ks){   // a short description built from the hero's own data: the first sentence of the passive (else of a skill)
    const src = ks.find(k => k.tag === 'PAS' && k.desc) || ks.find(k => k.desc);
    return src ? firstSentence(src.desc) : `${c.role} with ${c.hp} HP. ${c.tag}.`;
  }

  function create(host, o = {}){
    host.textContent = '';
    const root = mk('div', 'hs'); host.appendChild(root);
    root.innerHTML = `
      <div class="hs-stage">
        <div class="hs-portrait" aria-live="polite">
          <div class="hs-face"></div>
          <i class="hs-c tl"></i><i class="hs-c tr"></i><i class="hs-c bl"></i><i class="hs-c br"></i>
          <div class="hs-plate"><span class="hs-role"></span><h2 class="hs-name"></h2><p class="hs-tag"></p></div>
        </div>
        <div class="hs-info">
          <p class="hs-desc"></p>
          <div class="hs-stats"></div>
          <div class="hs-skills"></div>
          <div class="hs-skbox"><b></b><p></p></div>
        </div>
      </div>
      <div class="hs-side">
        <div class="hs-grid" role="listbox" aria-label="Heroes"></div>
        <div class="hs-actions"></div>
      </div>`;
    const $r = s => root.querySelector(s), grid = $r('.hs-grid'), actions = $r('.hs-actions');
    let cur = null, shuffling = false;

    // roster: one card per hero (face crop, drawn once)
    const cards = {};
    Characters.list.forEach((c, i) => {
      const b = mk('button', 'hs-card'); b.type = 'button'; b.dataset.id = c.id; b.setAttribute('role', 'option'); b.style.setProperty('--acc-rgb', hexRgb(c.color)); b.style.setProperty('--i', i);
      const th = mk('div', 'hs-th'); b.append(th, mk('b', '', c.name), mk('i', 'hs-pin'));
      if(c.img) th.innerHTML = `<img src="${c.img}" alt="">`; else Preview.mountFace(th, c);
      b.onclick = () => { set(c.id); if(o.onPick) o.onPick(c.id); };
      grid.appendChild(b); cards[c.id] = b;
    });
    if(o.random !== false){
      const r = mk('button', 'hs-btn hs-rand', '\u2684 RANDOM'); r.type = 'button';
      r.onclick = () => {   // spin through a few heroes, land on one
        if(shuffling) return; shuffling = true;
        const fin = Characters.list[Math.floor(Math.random() * Characters.list.length)].id; let n = 0;
        const t = setInterval(() => {
          n++;
          if(n >= 9){ clearInterval(t); shuffling = false; set(fin); if(o.onPick) o.onPick(fin); }
          else set(Characters.list[Math.floor(Math.random() * Characters.list.length)].id, true);
        }, 70);
      };
      actions.appendChild(r);
    }
    (o.actions || []).forEach(a => actions.appendChild(a));

    function showSkill(k){ const box = $r('.hs-skbox'); box.querySelector('b').textContent = k ? k.name : ''; box.querySelector('p').textContent = k ? (k.desc || 'No description yet.') : 'Tap a skill to read it.'; }
    function set(id, instant){
      const c = Characters.get(id); if(!c){ return; }
      if(cur === id) return;
      cur = id;
      root.style.setProperty('--acc', c.color); root.style.setProperty('--acc-rgb', hexRgb(c.color));
      Object.values(cards).forEach(b => { const on = b.dataset.id === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
      Preview.mountFace($r('.hs-face'), c, {live:true, label:`${c.name}, ${c.tag}`});
      $r('.hs-role').textContent = c.role; $r('.hs-name').textContent = c.name; $r('.hs-tag').textContent = c.tag;
      const ks = kit(c);
      $r('.hs-desc').textContent = blurb(c, ks);
      $r('.hs-stats').innerHTML = [['HP', c.hp, MAXV.hp], ['ARM', c.arm, MAXV.arm], ['SPD', c.spd, MAXV.spd]].map(([n, v, m]) => `<div><span>${n}</span><em><u style="width:${Math.max(6, Math.min(100, v / m * 100))}%"></u></em><b>${v}</b></div>`).join('');
      const sk = $r('.hs-skills'); sk.textContent = '';
      ks.forEach((k, i) => { const b = mk('button', 'hs-sk t-' + k.tag.toLowerCase()); b.type = 'button'; b.append(mk('span', '', k.tag), mk('b', '', k.name)); b.onclick = () => { sk.querySelectorAll('.hs-sk').forEach(x => x.classList.toggle('on', x === b)); showSkill(k); }; sk.appendChild(b); });
      showSkill(null);
      if(!instant){ ['.hs-portrait', '.hs-info'].forEach(s => { const e = $r(s); e.classList.remove('swap'); void e.offsetWidth; e.classList.add('swap'); }); }
      if(cards[id] && cards[id].scrollIntoView && !instant) try{ cards[id].scrollIntoView({block:'nearest', inline:'nearest'}); }catch(e){}
    }
    root.addEventListener('keydown', e => {   // arrow keys move through the roster
      const k = e.key; if(k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'ArrowUp' && k !== 'ArrowDown') return;
      const L = Characters.list, i = Math.max(0, L.findIndex(c => c.id === cur)), n = (i + (k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 1) + L.length) % L.length;
      set(L[n].id); if(o.onPick) o.onPick(L[n].id); e.preventDefault();
    });
    function blank(){   // nothing picked yet for this slot
      cur = null; Object.values(cards).forEach(b => { b.classList.remove('on'); b.setAttribute('aria-selected', false); });
      root.style.setProperty('--acc', '#f5c542'); root.style.setProperty('--acc-rgb', '245,197,66');
      $r('.hs-face').innerHTML = '<span class="hs-q">?</span>'; delete $r('.hs-face')._pv;
      $r('.hs-role').textContent = 'CHOOSE'; $r('.hs-name').textContent = '?'; $r('.hs-tag').textContent = 'pick a hero from the roster';
      $r('.hs-desc').textContent = 'Select a fighter to see the portrait, stats and skills.'; $r('.hs-stats').textContent = ''; $r('.hs-skills').textContent = ''; showSkill(null);
    }
    if(o.value) set(o.value, true); else blank();
    return {el:root, set:(id, instant) => { if(!id) blank(); else set(id, instant); }, get:() => cur};
  }
  return {create};
})();

const MapPicker = (() => {
  function create(host, o = {}){
    host.textContent = ''; host.classList.add('mp');
    let cur = o.value || 'random';
    const ids = [...MAP_IDS, 'random'], btns = {};
    ids.forEach(id => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'mp-card'; b.dataset.id = id;
      const cv = document.createElement('canvas'); cv.className = 'mp-th'; mapThumb(cv, id);
      const m = MAPS.find(q => q.id === id), name = document.createElement('b'); name.textContent = m ? m.name : 'RANDOM';
      const d = document.createElement('small'); d.textContent = m ? m.desc : 'one of the four, picked for you';
      b.append(cv, name, d);
      b.onclick = () => { set(id); if(o.onChange) o.onChange(id); };
      host.appendChild(b); btns[id] = b;
    });
    function set(id){ cur = id; ids.forEach(k => { btns[k].classList.toggle('on', k === id); btns[k].setAttribute('aria-pressed', k === id); }); }
    set(cur);
    return {set, get:() => cur};
  }
  return {create};
})();
