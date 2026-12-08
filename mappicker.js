// mappicker.js - the MAP picker (4 hand-made maps + RANDOM, each with a small layout preview). Used by the fighter select screen (main.js) and the online lobby (net.js, host only).
//   const mp = MapPicker.create(hostEl, {value, onChange(id)})   mp.set(id)   mp.get() -> 'classic' | 'towers' | 'bridge' | 'arena' | 'random'
// MAPS / MAP_IDS / mapThumb come from arena.js, so create() must run after every script loaded (main.js builds it on DOMContentLoaded).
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