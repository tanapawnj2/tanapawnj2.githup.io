/* ตัวเลือกขนาดหน้าตัดจากตารางมาตรฐาน (ใช้คู่กับ steel-sections.js)
   initSectionPicker({
     families: ['H','I'],                       // กลุ่มหน้าตัดที่แอพนี้ใช้
     before:   'inp_d',                         // วาง dropdown ไว้เหนือแถวของช่องนี้
     fields:   {d:'inp_d', bf:'inp_bf', ...},   // ค่าจากตาราง -> id ช่องกรอก
     after:    function(v, fam){},              // (ถ้ามี) ปรับค่าอื่นหลังเลือกขนาด
     recalc:   function(){}                     // คำนวณใหม่
   })
   เลือก "กำหนดเอง" = กรอกขนาดเองตามเดิม และถ้าแก้ตัวเลขเองจะกลับเป็น "กำหนดเอง" ให้อัตโนมัติ */
(function () {
  var KEYS = { H: ['d','bf','tw','tf'], I: ['d','bf','tw','tf'], C: ['d','bf','tw','tf'], L: ['a','b','t'],
               LipC: ['H','B','C','t'], LipZ: ['H','B','C','t'], CHS: ['D','t'], RHS: ['H','B','t'] };
  var STD = [['TIS','มอก. (ไทย)'], ['JIS','JIS (ญี่ปุ่น)'], ['AISC','AISC (อเมริกา)'], ['EN','EN (ยุโรป)']];
  var FAM = { H:'H-beam', I:'I-beam', C:'รางน้ำ', L:'ฉาก', LipC:'C มีขอบพับ', LipZ:'Z มีขอบพับ', CHS:'ท่อกลม', RHS:'ท่อเหลี่ยม' };

  function css() {
    if (document.getElementById('sp-css')) return;
    var s = document.createElement('style'); s.id = 'sp-css';
    s.textContent =
      '.sp-wrap{margin:0 0 10px;padding:8px;border:1px solid var(--border,#2a3a52);border-radius:6px;background:rgba(37,99,168,.08)}' +
      '.sp-row{display:flex;align-items:center;gap:8px;margin:3px 0}' +
      '.sp-lbl{flex:0 0 64px;font-size:12px;color:var(--muted,#9fb0c8)}' +
      '.sp-sel{flex:1;min-width:0;background:var(--bg3,#16202e);border:1px solid var(--border,#2a3a52);color:#fff;font-size:12px;padding:5px 6px;border-radius:4px}' +
      '.sp-sel optgroup{color:#9fb0c8;font-style:normal}.sp-sel option{color:#fff}' +
      '@media screen and (max-width:900px){.sp-sel{font-size:16px}}' +
      '@media print{.sp-wrap{display:none!important}}';
    document.head.appendChild(s);
  }
  function num(id) { var e = document.getElementById(id); return e ? parseFloat(String(e.value).replace(/,/g, '')) : NaN; }

  window.initSectionPicker = function (o) {
    var db = window.STEEL_DB; if (!db) return;
    var anchor = document.getElementById(o.before); if (!anchor) return;
    var row = anchor.closest('.inp-row') || anchor.parentElement;
    css();
    var stds = STD.filter(function (s) { return o.families.some(function (f) { return db[s[0]][f]; }); });
    var wrap = document.createElement('div'); wrap.className = 'sp-wrap';
    wrap.innerHTML = '<div class="sp-row"><span class="sp-lbl">มาตรฐาน</span><select class="sp-sel"></select></div>' +
                     '<div class="sp-row"><span class="sp-lbl">ขนาด</span><select class="sp-sel"></select></div>';
    row.parentNode.insertBefore(wrap, row);
    var selStd = wrap.querySelectorAll('select')[0], selSize = wrap.querySelectorAll('select')[1];
    selStd.innerHTML = stds.map(function (s) { return '<option value="' + s[0] + '">' + s[1] + '</option>'; }).join('');
    var saved = null; try { saved = localStorage.getItem('steelStd'); } catch (e) {}
    selStd.value = stds.some(function (s) { return s[0] === saved; }) ? saved : stds[0][0];

    var items = [];   // [fam, row]
    function vals(fam, r) { var v = {}; KEYS[fam].forEach(function (k, i) { v[k] = r[i + 1]; }); return v; }
    function fill() {
      var std = selStd.value, h = '<option value="">กำหนดเอง (กรอกขนาดเอง)</option>';
      items = [];
      o.families.forEach(function (fam) {
        (db[std][fam] || []).forEach(function (g) {
          h += '<optgroup label="' + (o.families.length > 1 ? FAM[fam] + ' · ' : '') + g[0] + '">';
          g[1].forEach(function (r) {
            var w = r[r.length - 1];
            h += '<option value="' + items.length + '">' + r[0] + (w ? ' — ' + w + ' kg/m' : '') + '</option>';
            items.push([fam, r]);
          });
          h += '</optgroup>';
        });
      });
      selSize.innerHTML = h;
      match();
    }
    // ถ้าขนาดที่กรอกอยู่ตรงกับขนาดในตาราง ให้เลือกขนาดนั้นไว้
    function match() {
      selSize.value = '';
      for (var i = 0; i < items.length; i++) {
        var v = vals(items[i][0], items[i][1]), ok = true;
        for (var k in o.fields) if (k in v && Math.abs(num(o.fields[k]) - v[k]) > 1e-6) { ok = false; break; }
        if (ok) { selSize.value = String(i); return; }
      }
    }
    selStd.addEventListener('change', function () {
      try { localStorage.setItem('steelStd', selStd.value); } catch (e) {}
      fill();
    });
    selSize.addEventListener('change', function (e) {
      e.stopImmediatePropagation();
      if (selSize.value === '') return;
      var it = items[+selSize.value], v = vals(it[0], it[1]);
      for (var k in o.fields) if (k in v) document.getElementById(o.fields[k]).value = v[k];
      if (o.after) o.after(v, it[0]);
      if (o.recalc) o.recalc();
    });
    Object.keys(o.fields).forEach(function (k) {
      var el = document.getElementById(o.fields[k]);
      if (el) el.addEventListener('input', function () { selSize.value = ''; });
    });
    fill();
  };
})();
