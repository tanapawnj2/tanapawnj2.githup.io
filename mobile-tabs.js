/* mobile-tabs.js
   บนจอแคบ (มือถือ) แสดงทีละส่วนผ่านแถบแท็บด้านบน บนคอมไม่มีผลอะไร
   ใช้:  initMobileTabs({ after: '.hdr', top: 52, tabs: [ {label:'ข้อมูล', el:'.sidebar'}, ... ] })
     el     = selector หรือ element หรือ array ของสองอย่างนี้
     after  = แถบแท็บวางต่อจาก element นี้
     top    = ระยะจากขอบบน (px) ที่แถบแท็บติดอยู่ (ความสูงหัวเว็บที่ติดจอ)
     bp     = ความกว้างจอสูงสุดที่ใช้แท็บ (ค่าเริ่มต้น 900)        */
(function () {
  window.initMobileTabs = function (cfg) {
    const bp = cfg.bp || 900, top = cfg.top || 0;
    const mq = window.matchMedia('screen and (max-width:' + bp + 'px)');
    const pick = s => typeof s === 'string' ? Array.from(document.querySelectorAll(s)) : [s];
    const tabs = cfg.tabs.map(t => ({ label: t.label, els: [].concat(t.el).flatMap(pick).filter(Boolean) }))
                         .filter(t => t.els.length);
    if (!tabs.length) return;

    const st = document.createElement('style');
    st.textContent =
      '.mtabs{display:none}' +
      '@media screen and (max-width:' + bp + 'px){' +
        '.mtabs{display:flex;gap:4px;overflow-x:auto;position:sticky;top:' + top + 'px;z-index:90;' +
          'padding:6px 8px;background:var(--mt-bg,var(--bg2,#161b25));border-bottom:1px solid var(--mt-bdr,var(--border,#2a3650));' +
          'scrollbar-width:none;-webkit-overflow-scrolling:touch}' +
        '.mtabs::-webkit-scrollbar{display:none}' +
        '.mtabs button{flex:0 0 auto;font:600 13px var(--sans,sans-serif);padding:9px 14px;border-radius:6px;' +
          'border:1px solid var(--mt-bdr,var(--border,#2a3650));background:transparent;color:var(--mt-txt,inherit);opacity:.7;cursor:pointer;white-space:nowrap}' +
        '.mtabs button.on{opacity:1;background:var(--mt-on,var(--blue2,#2563a8));border-color:var(--mt-on,var(--blue,#4a90d9));color:var(--mt-on-txt,#fff)}' +
        '.mt-hide{display:none!important}' +
      '}' +
      '@media print{.mtabs{display:none!important}}';
    document.head.appendChild(st);

    const nav = document.createElement('nav');
    nav.className = 'mtabs';
    tabs.forEach((t, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t.label;
      b.addEventListener('click', () => show(i, true));
      nav.appendChild(b);
      t.btn = b;
    });
    const anchor = cfg.after ? document.querySelector(cfg.after) : null;
    if (anchor) anchor.insertAdjacentElement('afterend', nav);
    else document.body.insertBefore(nav, document.body.firstChild);

    const key = 'mtab:' + location.pathname;
    let cur = parseInt(sessionStorage.getItem(key), 10) || 0;
    if (cur >= tabs.length) cur = 0;

    function show(i, byUser) {
      cur = i;
      try { sessionStorage.setItem(key, i); } catch (e) {}
      tabs.forEach((t, j) => {
        t.btn.classList.toggle('on', j === i);
        t.els.forEach(e => e.classList.toggle('mt-hide', j !== i));
      });
      if (byUser) {
        nav.scrollTo({ left: tabs[i].btn.offsetLeft - nav.clientWidth / 2 + tabs[i].btn.offsetWidth / 2, behavior: 'smooth' });
        window.scrollTo(0, 0);
      }
      // ส่วนที่เพิ่งแสดงอาจมี canvas ที่ต้องวาดใหม่ตามขนาดจริง
      if (mq.matches) window.dispatchEvent(new Event('resize'));
    }
    show(cur, false);
    const onChange = () => window.dispatchEvent(new Event('resize'));
    if (mq.addEventListener) mq.addEventListener('change', onChange); else mq.addListener(onChange);
  };
})();
