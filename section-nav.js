/* section-nav.js — dropdown เลือกหน้าตัดเหล็กบนหัวเว็บ (แทนชื่อหน้า)
   ใส่ <script src="section-nav.js"></script> ท้าย body ของหน้าหน้าตัดทุกหน้า
   หน้า Main มีปุ่มเดียว เปิดหน้าตัดที่ใช้ล่าสุด (จำไว้ใน localStorage 'steelSection')
   เพิ่มหน้าตัดใหม่: เพิ่มบรรทัดใน LIST */
(function () {
  var LIST = [
    ['เหล็กรูปพรรณ', [['H-Section.html', 'H / I Section'], ['CELLULARBEAM.html', 'Cellular Beam'], ['C_Channel.html', 'C-Channel (รางน้ำ)'], ['L Angle.html', 'L-Angle (ฉาก)']]],
    ['ท่อ', [['Box section.html', 'Box (ท่อเหลี่ยม)'], ['PIPE SECTION ANALYSIS.html', 'Pipe (ท่อกลม)']]],
    ['เหล็กตัน', [['SOLIDROUND.html', 'Solid Round (กลมตัน)'], ['SOLIDRECTANGULAR.html', 'Solid Rectangular (สี่เหลี่ยมตัน)']]],
    ['ขึ้นรูปเย็น', [['CChannelwithLip.html', 'C with Lip'], ['ZSECTIONWITHLIP.html', 'Z with Lip']]]
  ];
  var KEY = 'steelSection', HOME = 'H-Section.html';
  var all = LIST.reduce(function (a, g) { return a.concat(g[1].map(function (p) { return p[0]; })); }, []);
  function match(name) { name = String(name || '').replace(/\.html$/i, '').toLowerCase(); return all.filter(function (f) { return f.slice(0, -5).toLowerCase() === name; })[0]; }
  function last() { try { return match(localStorage.getItem(KEY)) || HOME; } catch (e) { return HOME; } }

  // หน้า Main: ชี้ปุ่มไปหน้าตัดล่าสุด
  var btn = document.getElementById('steelSectionLink');
  if (btn) {
    var set = function () { btn.href = encodeURI(last()); };
    set(); window.addEventListener('pageshow', set);
    return;
  }

  var cur = match(decodeURIComponent(location.pathname.split('/').pop())), title = document.querySelector('.hdr .hdr-title');
  if (!cur || !title) return;
  try { localStorage.setItem(KEY, cur); } catch (e) {}
  var st = document.createElement('style');
  st.textContent =
    '@media screen{.hdr .hdr-title{display:none}}@media print{.sec-nav{display:none!important}}' +
    '.sec-nav{font:600 13px "IBM Plex Sans Thai","IBM Plex Sans",sans-serif;color:#fff;background:#16202e;border:1px solid #4a90d9;border-radius:5px;padding:6px 8px;min-width:0;max-width:260px;cursor:pointer}' +
    '.sec-nav optgroup{color:#9fb0c8;background:#16202e;font-style:normal}.sec-nav option{color:#fff;background:#16202e}' +
    '@media screen and (max-width:900px){.hdr .hdr-toggle button{padding:6px 6px!important;font-size:8.5px!important}.sec-nav{display:block;width:calc(100% - 16px);max-width:none;margin:8px;font-size:16px;padding:9px 10px}}';   // 16px กัน iPhone ซูม
  document.head.appendChild(st);
  var sel = document.createElement('select');
  sel.className = 'sec-nav'; sel.setAttribute('aria-label', 'เลือกหน้าตัดเหล็ก');
  sel.innerHTML = LIST.map(function (g) { return '<optgroup label="' + g[0] + '">' + g[1].map(function (p) { return '<option value="' + p[0] + '">' + p[1] + '</option>'; }).join('') + '</optgroup>'; }).join('');
  sel.value = cur;
  // จอกว้าง: แทนชื่อหน้าบนหัวเว็บ · มือถือ: เป็นแถวเต็มความกว้างใต้หัวเว็บ
  var mq = window.matchMedia('screen and (max-width:900px)'), hdr = title.closest('.hdr');
  function place() { (mq.matches ? hdr : title).insertAdjacentElement('afterend', sel); }
  place(); mq.addEventListener('change', place); document.addEventListener('DOMContentLoaded', place);   // อยู่เหนือแถบแท็บมือถือ
  sel.addEventListener('change', function () { location.href = encodeURI(sel.value); });
  window.addEventListener('pageshow', function () { sel.value = cur; });       // กด Back กลับมาแล้วต้องตรงกับหน้าที่เปิดอยู่
})();
