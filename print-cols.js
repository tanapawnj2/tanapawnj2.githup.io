/* พิมพ์รายการคำนวณ 2 คอลัมน์บน iPhone / iPad / Safari
   Safari (WebKit) ไม่จัด CSS column-count ตอนพิมพ์ เนื้อหาจึงออกมาคอลัมน์เดียว
   สคริปต์นี้จึงจัด .rp-bd เป็น 2 คอลัมน์เองตอนกดพิมพ์ (เฉพาะ WebKit) แล้วคืนค่าเดิมหลังพิมพ์
   Chrome / Edge / Android ใช้ CSS column-count ตามเดิม ไม่ถูกแตะ */
(function () {
  var ua = navigator.userAgent;
  var isWebKit = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
                 (/AppleWebKit/.test(ua) && !/Chrome\/|Chromium|Edg\/|OPR\//.test(ua));
  if (!isWebKit && !window.__printColsForce) return;

  var MM = 96 / 25.4;
  var PAGE_W = 186 * MM;          // A4 กว้าง 210 มม. หักขอบกระดาษ
  var COL_MAX = 228 * MM;         // ความสูงคอลัมน์สูงสุดต่อช่วง (A4 สูง 297 มม. เผื่อขอบและหัวกระดาษ)
  var SEL = '.rp-bd,.rp-c2,.rep-grid';   // กล่องที่ใช้ column-count:2 ตอนพิมพ์
  var done = [];
  var watch = null;               // เฝ้าดูว่าแอพสร้างรายการคำนวณใหม่ทับระหว่างรอพิมพ์หรือไม่

  // Safari ตัดบรรทัดสูตร (grid) ครึ่งบรรทัดตรงรอยต่อหน้า: ทำให้แต่ละสูตรเป็นกล่องแบบ inline
  // ซึ่ง WebKit ไม่ตัดกลางกล่องเวลาขึ้นหน้าใหม่ (ไม่เปลี่ยนหน้าตาสูตร)
  var st = document.createElement('style');
  st.textContent = '@media print{.rp-eq{display:inline-grid!important;width:100%;vertical-align:top}' +
                   '.rp-ck,.rp-nt,.rp-sub,.rp-fig,.rp-tb tr{break-inside:avoid;page-break-inside:avoid}}';
  (document.head || document.documentElement).appendChild(st);

  // วัดความสูงของแต่ละบล็อกด้วยสไตล์ตอนพิมพ์ ใน iframe ที่กว้างเท่ากระดาษ
  function measure(tops) {
    var fr = document.createElement('iframe');
    // display:block!important กันกฎตอนพิมพ์ของหน้า (เช่น body>*:not(#calcBook){display:none!important}) ซ่อน iframe จนวัดไม่ได้
    fr.style.cssText = 'display:block!important;position:absolute;left:-10000px;top:0;width:' + Math.round(PAGE_W) + 'px;height:1000px;border:0;visibility:hidden';
    document.body.appendChild(fr);
    var d = fr.contentDocument, css = '';
    // ใช้กฎตอนพิมพ์ และปิดกฎที่ใช้เฉพาะหน้าจอ (เช่น แท็บมือถือ)
    document.querySelectorAll('style').forEach(function (s) {
      css += s.textContent.replace(/@media\s+screen/g, '@media not all').replace(/@media\s+print/g, '@media all') + '\n';
    });
    var links = '';
    document.querySelectorAll('link[rel="stylesheet"]').forEach(function (l) { links += '<link rel="stylesheet" href="' + l.href + '">'; });
    d.open();
    d.write('<!DOCTYPE html><html><head><meta charset="utf-8">' + links + '<style>' + css +
            '</style></head><body style="margin:0;width:' + Math.round(PAGE_W) + 'px"></body></html>');
    d.close();
    d.documentElement.className = document.documentElement.className;
    d.body.className = document.body.className;
    var res = [];
    tops.forEach(function (t) {
      var c = t.cloneNode(true);
      d.body.appendChild(c);
      c.querySelectorAll(SEL).forEach(function (bd) {
        var cs = fr.contentWindow.getComputedStyle(bd);
        // ข้ามกล่องที่ไม่ได้พิมพ์ หรือไม่ได้เป็น 2 คอลัมน์ตอนพิมพ์
        if (cs.columnCount !== '2' || !bd.offsetHeight) { res.push(null); return; }
        var gap = parseFloat(cs.columnGap) || 7 * MM;
        var colW = (bd.clientWidth - gap) / 2;
        bd.style.columnCount = '1'; bd.style.width = colW + 'px';
        res.push({ gap: gap, h: [].map.call(bd.children, function (k) {
          var s = fr.contentWindow.getComputedStyle(k);
          return k.getBoundingClientRect().height + (parseFloat(s.marginTop) || 0) + (parseFloat(s.marginBottom) || 0);
        }) });
      });
      d.body.removeChild(c);
    });
    fr.remove();
    return res;
  }

  // แบ่งบล็อกเป็นช่วงๆ แต่ละช่วงเป็นแถว 2 คอลัมน์ที่สูงไม่เกินหนึ่งหน้า เรียงอ่านซ้ายก่อนขวา
  function chunks(h) {
    var out = [], i = 0, n = h.length;
    while (i < n) {
      var j = i, sum = 0;
      while (j < n && (j === i || sum + h[j] <= 2 * COL_MAX)) { sum += h[j]; j++; }
      var best = j, bestV = Infinity, left = 0;
      for (var k = i; k <= j; k++) {
        var v = Math.max(left, sum - left);
        if (v < bestV) { bestV = v; best = k; }
        if (k < j) left += h[k];
      }
      out.push([i, best, j, bestV <= COL_MAX]);
      i = j;
    }
    return out;
  }

  function apply() {
    restore();
    var bds = [].slice.call(document.querySelectorAll(SEL)).filter(function (b) { return b.children.length > 1; });
    if (!bds.length) return;
    var tops = [];
    bds.forEach(function (b) {
      var t = b; while (t.parentElement && t.parentElement !== document.body) t = t.parentElement;
      if (tops.indexOf(t) < 0) tops.push(t);
    });
    var m = measure(tops), all = [];
    tops.forEach(function (t) { t.querySelectorAll(SEL).forEach(function (b) { all.push(b); }); });
    all.forEach(function (bd, idx) {
      var info = m[idx];
      if (!info || bd.children.length < 2 || info.h.length !== bd.children.length) return;
      var kids = [].slice.call(bd.children);
      var half = info.gap / 2;
      bd.style.setProperty('column-count', '1', 'important');
      bd.style.setProperty('column-rule', 'none', 'important');
      chunks(info.h).forEach(function (c) {
        var row = document.createElement('div'); row.className = 'pc-row';
        row.style.cssText = 'display:flex;align-items:flex-start' + (c[3] ? ';break-inside:avoid;page-break-inside:avoid' : '');
        var L = document.createElement('div'), R = document.createElement('div');
        L.style.cssText = 'flex:1 1 0;min-width:0;padding-right:' + half + 'px';
        R.style.cssText = 'flex:1 1 0;min-width:0;padding-left:' + half + 'px;border-left:.5px solid #e5e7eb';
        kids.slice(c[0], c[1]).forEach(function (k) { L.appendChild(k); });
        kids.slice(c[1], c[2]).forEach(function (k) { R.appendChild(k); });
        row.appendChild(L); row.appendChild(R); bd.appendChild(row);
      });
      done.push([bd, kids]);
    });
    // ตอน Safari เปลี่ยนเป็นโหมดพิมพ์ หลายหน้าได้ event resize แล้วคำนวณ + สร้างรายการคำนวณใหม่ (innerHTML)
    // ทำให้แถว 2 คอลัมน์ที่จัดไว้หายไป: ถ้ากล่องที่จัดไว้หลุดจากหน้าเว็บ ให้จัดใหม่ทันที
    if (done.length && window.MutationObserver) {
      watch = new MutationObserver(function () {
        if (done.some(function (x) { return !document.documentElement.contains(x[0]); })) {
          try { apply(); } catch (e) {}
        }
      });
      watch.observe(document.body, { childList: true, subtree: true });
    }
  }

  function restore() {
    if (watch) { watch.disconnect(); watch = null; }
    done.forEach(function (x) {
      var bd = x[0];
      x[1].forEach(function (k) { bd.appendChild(k); });
      bd.querySelectorAll(':scope > .pc-row').forEach(function (r) { r.remove(); });
      bd.style.removeProperty('column-count');
      bd.style.removeProperty('column-rule');
    });
    done = [];
  }

  // ปุ่ม PRINT ของแอพสร้างรายการคำนวณก่อนเรียก window.print() จึงจัดคอลัมน์ตรงนี้
  // และจัดซ้ำตอน beforeprint เผื่อแอพสร้างรายการคำนวณใหม่ในจังหวะนั้น
  var nativePrint = window.print;
  window.print = function () { try { apply(); } catch (e) {} return nativePrint.apply(window, arguments); };
  window.addEventListener('beforeprint', function () { try { apply(); } catch (e) {} });
  // iPhone/iPad: afterprint มาทันทีที่หน้าต่างพิมพ์เปิด (ก่อน Safari สร้างตัวอย่างพิมพ์)
  // ถ้าคืนค่าตอนนั้น งานพิมพ์จะกลับเป็นคอลัมน์เดียว จึงคืนค่าเมื่อผู้ใช้กลับมาแตะหน้าเว็บแทน
  // (การกดพิมพ์ครั้งถัดไปจะจัดใหม่ทุกครั้งอยู่แล้ว)
  window.addEventListener('afterprint', function () {
    function back() {
      document.removeEventListener('pointerdown', back, true);
      document.removeEventListener('keydown', back, true);
      restore();
    }
    setTimeout(function () {
      document.addEventListener('pointerdown', back, true);
      document.addEventListener('keydown', back, true);
    }, 1000);
  });
  window.__printColsApply = apply; window.__printColsRestore = restore;
})();
