/* ip.example.com — 前端逻辑。数据来自 ipx.al 公开 API，全部在浏览器内完成。 */
(function () {
  'use strict';

  var API = 'https://ipx.al';
  var TIMEOUT_MS = 45000;
  var RECENT_KEY = 'ipq-recent';
  var THEME_KEY = 'ipq-theme';

  var input = document.getElementById('q');
  var form = document.getElementById('search');
  var statusEl = document.getElementById('status');
  var resultEl = document.getElementById('result');
  var examplesEl = document.getElementById('examples');
  var selfBtn = document.getElementById('self');
  var themeBtn = document.getElementById('theme');

  var state = { ctrl: null, token: 0, last: '' };

  /* ---------------- DOM helpers ---------------- */
  function h(tag, opts) {
    var e = document.createElement(tag);
    opts = opts || {};
    if (opts.class) e.className = opts.class;
    if (opts.text != null) e.textContent = String(opts.text);
    if (opts.title) e.title = opts.title;
    if (opts.style) e.setAttribute('style', opts.style);
    if (opts.attrs) {
      for (var k in opts.attrs) {
        if (Object.prototype.hasOwnProperty.call(opts.attrs, k)) e.setAttribute(k, opts.attrs[k]);
      }
    }
    if (opts.on) {
      for (var ev in opts.on) {
        if (Object.prototype.hasOwnProperty.call(opts.on, ev)) e.addEventListener(ev, opts.on[ev]);
      }
    }
    for (var i = 2; i < arguments.length; i++) append(e, arguments[i]);
    return e;
  }

  function append(parent, kid) {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { append(parent, k); }); return; }
    var node = kid instanceof Node ? kid : document.createTextNode(String(kid));
    if (Array.isArray(parent)) parent.push(node);
    else parent.appendChild(node);
  }

  /* Lucide 图标（/assets/icons/sprite.svg 内联雪碧图） */
  function icon(name, size, cls) {
    var u = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(u, 'svg');
    svg.setAttribute('class', 'ic' + (cls ? ' ' + cls : ''));
    svg.setAttribute('width', String(size || 16));
    svg.setAttribute('height', String(size || 16));
    svg.setAttribute('aria-hidden', 'true');
    var use = document.createElementNS(u, 'use');
    use.setAttributeNS('http://www.w3.org/1999/xlink', 'href', '/assets/icons/sprite.svg#i-' + name);
    use.setAttribute('href', '/assets/icons/sprite.svg#i-' + name);
    svg.appendChild(use);
    return svg;
  }

  /* 自托管 SVG 国旗（/assets/flags/<cc>.svg，来自 flag-icons，MIT）。
     不用 emoji：Windows Chrome 不渲染旗帜 emoji。 */
  function flagImg(cc, alt) {
    if (!cc || !/^[A-Za-z]{2}$/.test(cc)) return null;
    var img = h('img', {
      class: 'flag',
      attrs: {
        src: '/assets/flags/' + encodeURIComponent(cc.toLowerCase()) + '.svg',
        alt: alt || cc.toUpperCase(),
        width: '21', height: '15', loading: 'lazy', decoding: 'async'
      }
    });
    img.addEventListener('error', function () { img.remove(); }, { once: true });
    return img;
  }

  /* 单例浮层 tooltip：跟鼠标，可键盘打开，延迟隐藏 */
  var tipEl = null, tipHideTimer = null;
  function tip() {
    if (!tipEl) {
      tipEl = h('div', { class: 'tip', attrs: { role: 'tooltip' } });
      document.body.appendChild(tipEl);
      document.addEventListener('scroll', hideTipNow, { passive: true, capture: true });
    }
    return tipEl;
  }
  function hideTipNow() { if (tipEl) tipEl.classList.remove('show'); }
  function bindTip(el, getContent) {
    var show = function (ev) {
      var t = tip();
      var content = getContent();
      if (!content) return;
      t.replaceChildren();
      append(t, content);
      t.classList.add('show');
      var r = el.getBoundingClientRect();
      var tw = t.offsetWidth, th = t.offsetHeight;
      var x = r.left + r.width / 2 - tw / 2;
      var y = r.top - th - 8;
      x = Math.max(8, Math.min(x, window.innerWidth - tw - 8));
      if (y < 8) y = r.bottom + 8;
      t.style.left = x + 'px';
      t.style.top = y + 'px';
    };
    el.addEventListener('mouseenter', function () { clearTimeout(tipHideTimer); show(); });
    el.addEventListener('mouseleave', function () { clearTimeout(tipHideTimer); tipHideTimer = setTimeout(hideTipNow, 180); });
    el.addEventListener('focus', function () { clearTimeout(tipHideTimer); show(); });
    el.addEventListener('blur', function () { clearTimeout(tipHideTimer); tipHideTimer = setTimeout(hideTipNow, 180); });
    el.addEventListener('click', function () { show(); });
  }
  function tipContent(rows) {
    var box = h('div', { class: 'tip-body' });
    rows.forEach(function (r) {
      append(box, h('div', { class: 'tip-row' },
        h('span', { class: 'tip-k', text: r[0] }),
        h('span', { class: 'tip-v' + (r[2] ? ' mono' : ''), text: r[1] })
      ));
    });
    return box;
  }

  /* ECharts 图表容器：先占位，插入 DOM 后再 init（echarts 需要容器有尺寸） */
  function chartBox(kind, data, height, label) {
    var el = h('div', { class: 'chart', attrs: { role: 'img', 'aria-label': label || ('图表：' + kind), 'data-kind': kind } });
    el.style.height = (height || 220) + 'px';
    el.__chart = { kind: kind, data: data };
    return el;
  }
  var SECTION_ICON = {
    '概览': 'map', '健康分构成': 'gauge', '风险维度': 'shield', '上游关系': 'network',
    '多源定位': 'globe', '注册与路由': 'route', '风险源明细': 'list',
    '黑名单与暴露面': 'shield-check', '原始数据（JSON）': 'code-2'
  };
  function decorateIcons(root) {
    root.querySelectorAll('.card > h2').forEach(function (h2) {
      if (h2.dataset.iconDone) return;
      var name = SECTION_ICON[h2.textContent.trim()];
      if (!name) return;
      h2.dataset.iconDone = '1';
      h2.classList.add('with-ic');
      h2.insertBefore(icon(name, 14), h2.firstChild);
    });
    root.querySelectorAll('details > summary').forEach(function (sm) {
      if (sm.dataset.iconDone) return;
      var labelEl = sm.querySelector('.sm-label');
      var label = labelEl ? labelEl.textContent.trim() : '';
      var name = label.indexOf('多源') === 0 ? 'globe' : label.indexOf('注册') === 0 ? 'route'
        : label.indexOf('风险源') === 0 ? 'list' : label.indexOf('黑名单') === 0 ? 'shield-check'
        : label.indexOf('原始') === 0 ? 'code-2' : '';
      if (!name || !labelEl) return;
      sm.dataset.iconDone = '1';
      sm.classList.add('with-ic');
      labelEl.insertBefore(icon(name, 14), labelEl.firstChild);
    });
  }
  function mountCharts(root) {
    decorateIcons(root);
    if (!window.IPQ || !window.IPQ.has) return;
    root.querySelectorAll('.chart').forEach(function (el) {
      if (el.__chart && !el.__mounted) {
        el.__mounted = true;
        try { window.IPQ.render(el, el.__chart.kind, el.__chart.data); } catch (e) { /* 图表失败不影响文字结果 */ }
      }
    });
  }

  function chip(label, cls) {
    return h('span', { class: 'chip' + (cls ? ' ' + cls : '') }, label);
  }

  function chipBtn(label, cls, onClick) {
    return h('button', {
      class: 'chip' + (cls ? ' ' + cls : ''),
      attrs: { type: 'button' },
      on: { click: onClick }
    }, label);
  }

  function copyBtn(value, label) {
    var b = h('button', {
      class: 'copy',
      attrs: { type: 'button', 'aria-label': '复制 ' + (label || value), title: '复制' }
    });
    b.appendChild(icon('copy', 16));
    b.addEventListener('click', function () { copyText(String(value), b); });
    return b;
  }

  function copyText(text, btn) {
    var done = function () {
      if (!btn) return;
      btn.classList.add('done');
      setTimeout(function () { btn.classList.remove('done'); }, 1200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text); done(); });
    } else {
      legacyCopy(text);
      done();
    }
  }

  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  /* ---------------- 文案映射 ---------------- */
  var TYPE_LABEL = {
    hosting: '机房 / 云',
    isp: '家宽 / 住宅',
    residential: '家宽 / 住宅',
    mobile: '移动网络',
    edu: '教育网',
    education: '教育网',
    business: '企业',
    corp: '企业',
    unknown: '类型未明',
    none: '未判定'
  };
  var NATIVE_LABEL = { native: '原生 IP', broadcast: '广播 IP', unknown: '原生性未知' };
  var RPKI_LABEL = { valid: '有效', invalid: '无效', unknown: '未知' };
  var RISK_NAMES = {
    proxycheck: 'proxycheck.io', ipapi: 'IP-API', scamalytics: 'Scamalytics',
    ipquery: 'IPQuery', iplocate: 'IPLocate', ipapicom: 'ipapi.com',
    abuseipdb: 'AbuseIPDB', iplogs: 'iplogs'
  };
  var RISK_FLAGS = [
    ['proxy', '代理'], ['vpn', 'VPN'], ['tor', 'Tor'], ['abuser', '滥用'],
    ['anonymous', '匿名'], ['relay', '中继'],
    ['is_proxy', '代理'], ['is_vpn', 'VPN'], ['is_tor', 'Tor'], ['is_relay', '中继'],
    ['is_hosting', '机房'], ['is_crawler', '爬虫']
  ];

  function flagNode(cc) { return flagImg(cc, cc ? cc.toUpperCase() : ''); }

  function typeLabel(t) { return TYPE_LABEL[t] || t || '—'; }
  function nativeLabel(v) { return NATIVE_LABEL[v] || v || '—'; }
  function rpkiLabel(v) { return RPKI_LABEL[v] || v || '—'; }

  var regionNames = null;
  try { regionNames = new Intl.DisplayNames(['zh-CN'], { type: 'region' }); } catch (e) { regionNames = null; }
  function countryName(code) {
    if (!code) return '—';
    if (regionNames) {
      try { var n = regionNames.of(String(code).toUpperCase()); if (n && n !== code) return n + '（' + code + '）'; } catch (e) { /* ignore */ }
    }
    return String(code);
  }

  function fmtNum(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '—';
    return n.toLocaleString('zh-CN');
  }

  function beijing(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    try {
      var parts = new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      }).formatToParts(d);
      var g = function (t) { var p = parts.find(function (x) { return x.type === t; }); return p ? p.value : ''; };
      return g('year') + '-' + g('month') + '-' + g('day') + ' ' + g('hour') + ':' + g('minute') + ':' + g('second');
    } catch (e) {
      return d.toISOString();
    }
  }

  function gradeClass(score) {
    if (typeof score !== 'number') return 'mute';
    if (score >= 70) return 'good';
    if (score >= 50) return 'warn';
    return 'bad';
  }

  /* ---------------- 查询参数解析 ---------------- */
  var ASN_RE = /^(?:as\s*)?(\d{1,7})$/i;

  function normalize(raw) {
    var q = String(raw == null ? '' : raw).replace(/[\u200b-\u200d\ufeff]/g, '').trim();
    if (!q || q.length > 300) return null;
    var m = ASN_RE.exec(q);
    if (m) {
      var n = Number(m[1]);
      if (n >= 1) return { kind: 'asn', asn: n, q: 'AS' + n };
    }
    if (/\s/.test(q)) return null;
    return { kind: 'report', target: q, q: q };
  }

  /* ---------------- 状态与渲染入口 ---------------- */
  function setLoading(text) {
    statusEl.className = 'status';
    statusEl.replaceChildren(
      h('span', { class: 'spin', attrs: { 'aria-hidden': 'true' } }),
      h('span', { text: text })
    );
  }

  function showError(title, message, retryValue) {
    statusEl.className = 'status err';
    var box = h('div', { class: 'errbox' },
      h('strong', { class: 'errtitle', text: title }),
      h('p', { class: 'errmsg', text: message })
    );
    if (retryValue) {
      append(box, h('div', { class: 'erraction' },
        h('button', {
          class: 'linkbtn',
          attrs: { type: 'button' },
          on: { click: function () { run(retryValue); } }
        }, '重新查询')
      ));
    }
    statusEl.replaceChildren(box);
  }

  function clearStatus() {
    statusEl.className = 'status';
    statusEl.replaceChildren();
  }

  async function run(raw, opts) {
    opts = opts || {};
    var norm = normalize(raw);
    if (!norm) {
      clearStatus();
      resultEl.replaceChildren();
      showError('输入有误', '请输入 IPv4 / IPv6 地址、域名或 ASN（例如 1.1.1.1、example.com、AS13335）。');
      input.focus();
      return;
    }

    var token = ++state.token;
    if (state.ctrl) state.ctrl.abort();
    var ctrl = new AbortController();
    state.ctrl = ctrl;
    var timedOut = false;
    var timer = setTimeout(function () { timedOut = true; ctrl.abort(); }, TIMEOUT_MS);

    state.last = norm.q;
    var url = norm.kind === 'asn'
      ? API + '/api/asn/' + encodeURIComponent(String(norm.asn))
      : API + '/api/report/' + encodeURIComponent(norm.target);

    setLoading(norm.kind === 'asn'
      ? '正在查询 ' + norm.q + ' 的网络信息…'
      : '正在查询 ' + norm.q + ' … 通常需要 3–6 秒');
    resultEl.replaceChildren();

    if (!opts.fromUrl) {
      try { history.replaceState(null, '', '?q=' + encodeURIComponent(norm.q)); } catch (e) { /* ignore */ }
    }

    try {
      var res = await fetch(url, {
        signal: ctrl.signal,
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store'
      });
      var body = await res.text();
      if (token !== state.token) return;

      var data = null;
      try { data = JSON.parse(body); } catch (e) { data = null; }

      if (!res.ok) {
        var msg = (data && data.error) ? String(data.error) : ('接口返回 HTTP ' + res.status);
        showError('没有查到结果', msg, norm.q);
        return;
      }
      if (!data || typeof data !== 'object') {
        showError('返回数据异常', '接口返回的内容无法解析，请稍后再试。', norm.q);
        return;
      }

      clearStatus();
      if (norm.kind === 'asn') {
        resultEl.replaceChildren(renderASN(data));
        mountCharts(resultEl);
        document.title = norm.q + ' · IP 查询';
      } else {
        resultEl.replaceChildren(renderReport(data, { kind: norm.kind, self: norm.target === 'self' }));
        mountCharts(resultEl);
        document.title = (data.ip || norm.q) + ' · IP 查询';
        loadNeighbors(data, token);
      }
      saveRecent(norm.q);
    } catch (err) {
      if (token !== state.token) return;
      if (err && err.name === 'AbortError' && !timedOut) return;
      if (timedOut) {
        showError('查询超时', '45 秒内没有收到 ipx.al 的响应，可以稍后重试。', norm.q);
      } else {
        showError('请求失败', '无法连接 ipx.al（可能是网络或跨域限制）。' + (err && err.message ? ' ' + err.message : ''), norm.q);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------------- 通用渲染块 ---------------- */
  function fact(label, value, mono) {
    return h('div', { class: 'fact' },
      h('dt', { text: label }),
      h('dd', { class: mono ? 'mono' : '' }, value == null || value === '' ? '—' : value)
    );
  }

  function factsGrid(items) {
    var dl = h('dl', { class: 'facts' });
    items.forEach(function (it) { if (it) append(dl, it); });
    return dl;
  }

  function table(cols, rows) {
    var wrap = h('div', { class: 'tablewrap' });
    var thead = h('thead', null, h('tr', null, cols.map(function (c) {
      return h('th', { class: c.mono ? 'mono' : '', text: c.label });
    })));
    var tbody = h('tbody');
    rows.forEach(function (r) {
      tbody.appendChild(h('tr', null, cols.map(function (c) {
        var v = c.render ? c.render(r) : r[c.key];
        var td = h('td', {
          class: (c.mono ? 'mono ' : '') + (c.wrap ? 'wrapcell' : ''),
          attrs: { 'data-label': c.label || '' }
        });
        append(td, (v == null || v === '') ? '—' : v);
        return td;
      })));
    });
    append(wrap, h('table', null, thead, tbody));
    return wrap;
  }

  function detailsBlock(title, countText, buildBody) {
    var d = h('details');
    var s = h('summary', null, h('span', { class: 'sm-label', text: title }));
    if (countText) append(s, h('span', { class: 'count', text: countText }));
    append(d, s);
    var body = h('div', { class: 'body' });
    append(body, buildBody());
    append(d, body);
    return d;
  }

  function kvList(rows) {
    var dl = h('dl', { class: 'kv' });
    rows.forEach(function (r) {
      if (!r) return;
      append(dl, h('dt', { text: r[0] }));
      var dd = h('dd', { class: r[2] ? 'mono' : '' });
      append(dd, (r[1] == null || r[1] === '') ? '—' : r[1]);
      append(dl, dd);
    });
    return dl;
  }

  function subBlock(title, content) {
    return h('div', { class: 'sub' }, h('h3', { text: title }), content);
  }

  function emptyLine(text) {
    return h('p', { class: 'empty', text: text || '暂无数据' });
  }

  /* ---------------- 可视化组件（纯 SVG/DOM，无第三方库） ---------------- */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    var e = document.createElementNS(SVGNS, tag);
    if (attrs) for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k) && attrs[k] != null) e.setAttribute(k, String(attrs[k]));
    return e;
  }
  function svgText(x, y, text, cls, anchor) {
    var t = svgEl('text', { x: x, y: y, class: cls || '', 'text-anchor': anchor || 'start' });
    t.textContent = text;
    return t;
  }

  /* 扣分瀑布：从类型上限走到最终健康分（HTML/CSS 实现，窄屏文字不缩放） */
  function scoreWaterfall(health) {
    var items = Array.isArray(health.items) ? health.items : [];
    var score = (typeof health.score === 'number') ? health.score : 0;
    var ceiling = (typeof health.ceiling === 'number') ? health.ceiling : null;
    var neg = items.filter(function (it) { return typeof it.pts === 'number' && it.pts < 0; })
      .map(function (it) { return { label: it.label || '', pts: it.pts, src: it.src || '' }; });
    var base = (ceiling != null) ? ceiling : score - neg.reduce(function (a, b) { return a + b.pts; }, 0);
    var steps = [{ label: '类型上限', pts: 0, val: base, kind: 'base' }];
    var cur = base;
    neg.forEach(function (n) { cur += n.pts; steps.push({ label: n.label, pts: n.pts, val: cur, kind: 'neg' }); });
    if (steps.length === 1 && score !== base) steps.push({ label: '最终健康分', pts: score - base, val: score, kind: 'end' });
    steps.push({ label: '健康分', pts: 0, val: score, kind: 'end' });

    var maxV = Math.max.apply(null, steps.map(function (x) { return x.val; }).concat([100])) || 100;
    var raw = base + neg.reduce(function (a, b) { return a + b.pts; }, 0);
    var clampNote = raw < 0 ? '（扣分合计超过上限，最低按 0 计）' : '';
    var wrap = h('div', { class: 'wf' });
    var head = h('div', { class: 'wf-head' },
      h('span', { text: '类型上限 ' + base }),
      h('span', { text: neg.length ? (neg.length + ' 项扣分，共 ' + neg.reduce(function (a, b) { return a + b.pts; }, 0)) : '无扣分' }),
      h('span', { text: '健康分 ' + score + clampNote })
    );
    append(wrap, head);
    var axis = h('div', { class: 'wf-axisrow' });
    [0, 25, 50, 75, 100].forEach(function (g) {
      if (g > maxV) return;
      append(axis, h('span', { style: 'left:' + (g / maxV * 100) + '%', text: g }));
    });
    append(wrap, h('div', { class: 'wf-plot' }, axis));

    steps.forEach(function (s, i) {
      var row = h('div', {
        class: 'wf-row ' + s.kind,
        attrs: { role: 'row', 'data-pts': s.pts, 'data-label': s.label, tabindex: s.kind === 'neg' ? '0' : '-1' }
      });
      var name = h('span', { class: 'wf-name', text: s.label, title: s.label });
      var track = h('span', { class: 'wf-track' });
      var fill = h('span', { class: 'wf-fill' });
      fill.style.width = (s.val / maxV * 100) + '%';
      if (s.kind === 'neg') {
        var prev = steps[i - 1].val;
        fill.style.left = (s.val / maxV * 100) + '%';
        fill.style.width = Math.max((prev - s.val) / maxV * 100, 0.8) + '%';
        fill.classList.add('neg');
      }
      append(track, fill);
      var num = h('span', { class: 'wf-num mono', text: s.kind === 'neg' ? String(s.pts) : String(s.val) });
      append(row, name);
      append(row, track);
      append(row, num);
      append(wrap, row);
    });
    return wrap;
  }

  /* 瀑布行悬停时，高亮逐项明细里对应的那一行（按分值与标题匹配） */
  function markItem(pts, label, on, scope) {
    if (!pts || Number(pts) >= 0) return;
    var root = scope || resultEl;
    var rows = root.querySelectorAll('.item');
    rows.forEach(function (r) {
      var p = r.querySelector('.pts');
      var t = r.querySelector('p');
      if (!p || !t) return;
      var same = p.textContent.trim() === String(pts) && t.textContent.indexOf(String(label).slice(0, 8)) === 0;
      r.classList.toggle('wf-mark', on && same);
    });
  }

  /* 点击点阵图后，把对应维度卡片高亮并滚动到可见位置 */
  function highlightCat(key) {
    if (!key) return;
    var cards = resultEl.querySelectorAll('.cat');
    cards.forEach(function (c) {
      c.classList.toggle('picked', c.dataset.cat === key);
    });
    var target = resultEl.querySelector('.cat.picked');
    if (target) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /* 风险画像：把 5 个维度的命中率画成环形点阵（每个 check 一个点） */
  function riskDotMatrix(categories) {
    var wrap = h('div', { class: 'dots-wrap' });
    categories.forEach(function (cat) {
      var checks = cat.checks || [];
      var box = h('div', { class: 'dots-cat' });
      var ring = svgEl('svg', { viewBox: '0 0 76 76', class: 'dots-svg', role: 'img', 'aria-label': (cat.label || '') + '：' + (cat.hits || 0) + ' / ' + checks.length + ' 项命中' });
      ring.appendChild(svgEl('circle', { cx: 38, cy: 38, r: 32, class: 'dots-ring' }));
      var n = Math.max(checks.length, 1);
      var r = 32;
      checks.forEach(function (c, i) {
        var ang = (-90 + i * 360 / n) * Math.PI / 180;
        var cx = 38 + r * Math.cos(ang), cy = 38 + r * Math.sin(ang);
        ring.appendChild(svgEl('circle', {
          cx: cx.toFixed(2), cy: cy.toFixed(2), r: 5.2,
          class: 'dot ' + (c.hit === true ? 'hit' : (c.hit === null || c.hit === undefined ? 'unk' : 'ok'))
        }));
      });
      box.appendChild(ring);
      box.appendChild(h('p', { class: 'dots-label', text: cat.label || cat.key || '' }));
      box.appendChild(h('p', { class: 'dots-count', text: (cat.hits || 0) + '/' + checks.length }));
      var title = checks.map(function (c) { return c.label + (c.hit === true ? ' ✓' : (c.hit === null || c.hit === undefined ? ' ?' : ' –')); }).join('\n');
      box.title = title;
      box.setAttribute('role', 'button');
      box.setAttribute('tabindex', '0');
      box.dataset.cat = cat.key || '';
      var activate = function () { highlightCat(cat.key); };
      box.addEventListener('click', activate);
      box.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); activate(); } });
      wrap.appendChild(box);
    });
    return wrap;
  }

  /* DNSBL 命中矩阵：13 个格子，命中红、干净绿、失败灰 */
  function dnsblGrid(list) {
    var wrap = h('div', { class: 'dnsbl' });
    list.forEach(function (x) {
      var st = x.status === 'listed' ? 'listed' : (x.status === 'clean' ? 'clean' : 'error');
      var cell = h('div', { class: 'dnsbl-cell ' + st, title: x.name + ' · ' + x.zone + ' · ' + (st === 'listed' ? '命中 ' + (x.code || '') : (st === 'clean' ? '未命中' : '查询失败')) });
      cell.appendChild(h('span', { class: 'dnsbl-name', text: x.name }));
      cell.appendChild(h('span', { class: 'dnsbl-state', text: st === 'listed' ? '命中' : (st === 'clean' ? '干净' : '失败') }));
      wrap.appendChild(cell);
    });
    return wrap;
  }

  /* 路由历史时间线：按真实起止日期映射到一条时间轴（最新在上） */
  function routeTimeline(history) {
    var rows = history.filter(function (r) { return r && r.first; });
    if (rows.length < 2) return null;
    var toT = function (v) { var t = Date.parse(v); return isNaN(t) ? null : t; };
    var min = Infinity, max = -Infinity;
    rows.forEach(function (r) {
      var a = toT(r.first), b = toT(r.last || r.first);
      if (a != null) { min = Math.min(min, a); max = Math.max(max, a); }
      if (b != null) max = Math.max(max, b);
    });
    if (!isFinite(min) || !isFinite(max) || max <= min) return null;

    var ordered = rows.slice().reverse();          // 最新一条在最上
    var shown = ordered.slice(0, 18);              // 最多画 18 条，避免时间线过长
    var rowH = 17, top = 20, bottom = 22, left = 64, right = 14;
    var W = 640, plotW = W - left - right;
    var H = top + shown.length * rowH + bottom;
    var x = function (t) { return left + (t - min) / (max - min) * plotW; };
    var y0 = new Date(min).getUTCFullYear(), y1 = new Date(max).getUTCFullYear();
    var svg = svgEl('svg', {
      viewBox: '0 0 ' + W + ' ' + H, class: 'tl', role: 'img',
      'aria-label': '路由历史时间线：共 ' + rows.length + ' 段，' + new Date(min).toISOString().slice(0, 10) + ' 至 ' + new Date(max).toISOString().slice(0, 10) + (rows.length > shown.length ? '，仅显示最近 ' + shown.length + ' 段' : '')
    });

    var step = Math.max(1, Math.ceil((y1 - y0) / 6));
    for (var yr = y0; yr <= y1; yr += step) {
      var tx = x(Date.UTC(yr, 0, 1));
      if (tx < left - 1 || tx > W - right + 1) continue;
      svg.appendChild(svgEl('line', { x1: tx, x2: tx, y1: top - 8, y2: H - bottom + 4, class: 'tl-grid' }));
      svg.appendChild(svgText(tx, H - 4, String(yr), 'tl-axis', 'middle'));
    }

    shown.forEach(function (r, i) {
      var a = toT(r.first), b = toT(r.last || r.first);
      if (a == null) return;
      if (b == null || b < a) b = a + 86400000;
      var y = top + i * rowH;
      var xa = x(a), xb = x(b);
      var g = svgEl('g', { class: 'tl-row' });
      var tip = svgEl('title');
      tip.textContent = (r.asn ? 'AS' + r.asn : '—') + '：' + (r.first || '') + (r.last ? ' → ' + r.last : '');
      g.appendChild(tip);
      g.appendChild(svgEl('rect', { x: 0, y: y - 1, width: W, height: rowH, class: 'tl-hit' }));
      g.appendChild(svgText(left - 8, y + rowH / 2 + 3, r.asn ? 'AS' + r.asn : '—', 'tl-label', 'end'));
      g.appendChild(svgEl('rect', { x: xa, y: y + 2, width: Math.max(xb - xa, 4), height: rowH - 8, rx: 2, class: 'tl-bar' }));
      svg.appendChild(g);
    });
    return svg;
  }

  /* 端口面板：常见端口高亮，其余折叠成文字 */
  var WELL_KNOWN = { 21: 'FTP', 22: 'SSH', 23: 'Telnet', 25: 'SMTP', 53: 'DNS', 80: 'HTTP', 110: 'POP3', 143: 'IMAP', 443: 'HTTPS', 445: 'SMB', 465: 'SMTPS', 587: 'SMTP', 993: 'IMAPS', 995: 'POP3S', 1433: 'MSSQL', 1521: 'Oracle', 2049: 'NFS', 3306: 'MySQL', 3389: 'RDP', 5432: 'PostgreSQL', 5900: 'VNC', 6379: 'Redis', 8080: 'HTTP-alt', 8443: 'HTTPS-alt', 27017: 'MongoDB' };
  function portPanel(ports) {
    if (!Array.isArray(ports) || !ports.length) return h('p', { class: 'empty', text: '未发现开放端口' });
    var wrap = h('div', { class: 'ports' });
    ports.forEach(function (p) {
      var known = WELL_KNOWN[p];
      var cell = h('div', { class: 'port' + (known ? ' known' : '') },
        h('span', { class: 'port-num mono', text: String(p) }),
        h('span', { class: 'port-svc', text: known || '未知服务' })
      );
      wrap.appendChild(cell);
    });
    return wrap;
  }

  /* 多源定位一致性：每个来源一个国家码，一致的显示 ✓ */
  function geoConsensus(sources, native) {
    var withCountry = sources.filter(function (s) { return s && s.country; });
    if (withCountry.length < 2) return null;
    var ref = (native && native.useCountry) || withCountry[0].country;
    var wrap = h('div', { class: 'geo' });
    var ok = 0;
    withCountry.forEach(function (s) {
      var same = s.country === ref;
      if (same) ok++;
      var chipEl = h('span', { class: 'geo-src ' + (same ? 'same' : 'diff') },
        h('span', { class: 'geo-name', text: s.name }),
        h('span', { class: 'geo-cc mono', text: s.country }),
        same ? h('span', { class: 'geo-mark', text: '✓' }) : h('span', { class: 'geo-mark', text: '≠' })
      );
      chipEl.title = s.name + '：' + (s.country || '') + (s.city ? ' · ' + s.city : '');
      wrap.appendChild(chipEl);
    });
    return h('div', { class: 'geo-wrap' },
      h('p', { class: 'geo-head', text: ok + ' / ' + withCountry.length + ' 个来源与使用国 ' + ref + ' 一致' }),
      wrap
    );
  }

  /* 人类流量占比：一条带刻度的量尺 */
  function humanMeter(pct, date) {
    if (typeof pct !== 'number') return null;
    var v = Math.max(0, Math.min(100, pct));
    var W = 640, H = 58;
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'hm', role: 'img', 'aria-label': '所在 ASN 人类流量 ' + v + '%' });
    svg.appendChild(svgEl('rect', { x: 0, y: 22, width: W, height: 10, rx: 5, class: 'hm-track' }));
    svg.appendChild(svgEl('rect', { x: 0, y: 22, width: Math.max(W * v / 100, 3), height: 10, rx: 5, class: 'hm-fill' }));
    [0, 25, 50, 75, 100].forEach(function (g) {
      svg.appendChild(svgEl('line', { x1: W * g / 100, x2: W * g / 100, y1: 36, y2: 42, class: 'hm-tick' }));
      svg.appendChild(svgText(W * g / 100, 54, g + '%', 'hm-axis', g === 0 ? 'start' : (g === 100 ? 'end' : 'middle')));
    });
    svg.appendChild(svgText(W * v / 100, 16, v + '%', 'hm-val', v < 8 ? 'start' : (v > 92 ? 'end' : 'middle')));
    return svg;
  }

  /* 同 /24 邻居点阵：每个采样地址一个点，有 PTR 或类型判定的上色 */
  function neighborMatrix(rows, block) {
    var wrap = h('div', { class: 'nb-wrap' });
    var grid = h('div', { class: 'nb-grid' });
    rows.forEach(function (r) {
      var kind = r.kind || '';
      var cell = h('div', { class: 'nb-cell' + (r.ptr ? ' ptr' : '') + (kind ? ' kind' : '') });
      cell.title = r.ip + (r.ptr ? ' · ' + r.ptr : '') + (kind ? ' · ' + typeLabel(kind) : '');
      cell.appendChild(h('span', { class: 'nb-ip mono', text: r.ip.split('.').pop() }));
      grid.appendChild(cell);
    });
    wrap.appendChild(h('p', { class: 'nb-block mono', text: block || '' }));
    wrap.appendChild(grid);
    return wrap;
  }

  /* ---------------- 健康分圆环 ---------------- */
  function ringSvg(score) {
    var NS = 'http://www.w3.org/2000/svg';
    var R = 52;
    var C = 2 * Math.PI * R;
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 124 124');
    svg.setAttribute('aria-hidden', 'true');

    var track = document.createElementNS(NS, 'circle');
    track.setAttribute('class', 'track');
    track.setAttribute('cx', '62');
    track.setAttribute('cy', '62');
    track.setAttribute('r', String(R));

    var val = document.createElementNS(NS, 'circle');
    val.setAttribute('class', 'val');
    val.setAttribute('cx', '62');
    val.setAttribute('cy', '62');
    val.setAttribute('r', String(R));
    val.setAttribute('stroke-dasharray', C.toFixed(2));
    val.setAttribute('stroke-dashoffset', C.toFixed(2));

    append(svg, track);
    append(svg, val);

    var pct = Math.max(0, Math.min(100, Number(score) || 0)) / 100;
    requestAnimationFrame(function () {
      val.setAttribute('stroke-dashoffset', (C * (1 - pct)).toFixed(2));
    });
    return svg;
  }

  /* ---------------- 报告渲染 ---------------- */
  function asnButton(asn) {
    return chipBtn('AS' + asn, 'mono', function () { run('AS' + asn); });
  }

  function riskCell(name, val) {
    if (val == null) return null;
    var box = h('div', { class: 'lines' });
    if (typeof val !== 'object') {
      append(box, h('span', { class: 'mono', text: String(val) }));
      return box;
    }
    var flags = h('div', { class: 'examples' });
    var anyFlag = false;
    var sawBool = false;
    RISK_FLAGS.forEach(function (f) {
      if (typeof val[f[0]] === 'boolean') sawBool = true;
      if (val[f[0]] === true) {
        anyFlag = true;
        append(flags, chip(f[1], 'bad'));
      }
    });
    if (anyFlag) append(box, flags);

    var bits = [];
    if (typeof val.risk === 'number') bits.push('风险值 ' + val.risk);
    if (typeof val.score === 'number') bits.push('评分 ' + val.score);
    if (val.verdict) bits.push('判定 ' + val.verdict);
    if (val.reputation) bits.push('信誉 ' + val.reputation);
    if (val.vpn_provider) bits.push('来源 ' + val.vpn_provider);
    if (val.proxy_type) bits.push('类型 ' + val.proxy_type);
    if (Array.isArray(val.signals) && val.signals.length) bits.push('信号 ' + val.signals.join('、'));
    if (bits.length) append(box, h('span', { text: bits.join(' · ') }));

    if (!anyFlag && !bits.length) {
      // 来源返回了字段但全是 false，说明明确没发现标记；字段全空才是“未给出”。
      append(box, h('span', { class: 'mute', text: sawBool ? '未发现代理 / VPN / Tor 等标记' : '该来源未给出结果' }));
    }
    return box;
  }

  /* 同 /24 邻居（仅 IPv4，ipx.al 采样反解）。异步加载，不阻塞主报告。 */
  async function loadNeighbors(d, token) {
    if (!d || d.version !== 4 || !d.ip) return;
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(d.ip)) return;
    var slot = h('section', { class: 'card neighbors' },
      h('h2', { text: '同网段邻居（采样）' }),
      h('p', { class: 'empty', text: '正在读取同 /24 的反向解析样本…' })
    );
    var tail = resultEl.lastElementChild;
    if (tail && tail.classList && tail.classList.contains('meta')) resultEl.insertBefore(slot, tail);
    else append(resultEl, slot);
    try {
      var res = await fetch(API + '/api/neighbors/' + encodeURIComponent(d.ip), {
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store'
      });
      if (token !== state.token) return;
      if (!res.ok) { slot.remove(); return; }
      var nb = await res.json();
      if (token !== state.token) return;
      if (!nb || nb.supported === false || !Array.isArray(nb.rows) || !nb.rows.length) { slot.remove(); return; }
      var rows = nb.rows.filter(function (r) { return r.ptr || r.kind; }).map(function (r) {
        return {
          ip: r.ip,
          ptr: r.ptr || '',
          kind: r.kind ? typeLabel(r.kind) : '—'
        };
      });
      if (!rows.length) { slot.remove(); return; }
      var body = [
        h('p', { class: 'meta', text: (nb.block || '') + ' · 采样 ' + (nb.sampled || rows.length) + ' 个地址，只列出有反向解析或类型判定的条目' }),
        h('div', { class: 'viz' }, neighborMatrix(nb.rows, nb.block)),
        table([
          { label: '地址', key: 'ip', mono: true },
          { label: '反向解析', key: 'ptr', wrap: true, mono: true },
          { label: '类型', key: 'kind' }
        ], rows)
      ];
      slot.replaceChildren.apply(slot, [h('h2', { text: '同网段邻居（采样）' })].concat(body));
    } catch (e) {
      slot.remove();
    }
  }

  /* KPI 磁贴：大数字 + 标签 */
  function kpi(label, value, sub, tone) {
    var tile = h('div', { class: 'kpi' + (tone ? ' kpi-' + tone : '') },
      h('span', { class: 'kpi-label', text: label }),
      h('strong', { class: 'kpi-val mono', text: value }),
      sub ? h('span', { class: 'kpi-sub', text: sub }) : null
    );
    return tile;
  }

  function renderReport(d, ctx) {
    var frag = document.createDocumentFragment();
    var loc = d.location || {};
    var health = d.health || {};
    var native = d.native || {};
    var type = d.type || {};
    var routing = d.routing || {};
    var rdap = d.rdap || {};
    var exposure = d.exposure || {};
    var network = d.network || {};
    var ipdb = d.ipdb || {};
    var query = d.query;

    /* --- 身份卡 --- */
    var eyebrow = h('div', { class: 'eyebrow' });
    if (health.ipType) append(eyebrow, chip(typeLabel(health.ipType), 'mute'));
    if (type.pseudoResi) append(eyebrow, chip('疑似伪家宽', 'warn'));
    if (native.verdict) {
      append(eyebrow, chip(nativeLabel(native.verdict), native.verdict === 'native' ? 'good' : (native.verdict === 'broadcast' ? 'warn' : 'mute')));
    }
    if (routing.rpki && routing.rpki !== 'unknown') {
      append(eyebrow, chip('RPKI ' + rpkiLabel(routing.rpki), routing.rpki === 'valid' ? 'good' : 'warn'));
    }

    var ipRow = h('div', { class: 'iprow' },
      h('span', { class: 'ip mono', text: d.ip || '—' }),
      copyBtn(d.ip || '', d.ip || '')
    );

    var metaBits = [];
    if (loc.country) {
      var flag = flagNode(loc.country);
      if (flag) metaBits.push(flag);
      metaBits.push(countryName(loc.country));
    }
    if (loc.city) metaBits.push(loc.city);
    if (d.asn) metaBits.push('AS' + d.asn);
    if (d.hostname) metaBits.push(d.hostname);
    var idMeta = h('p', { class: 'idmeta' });
    metaBits.forEach(function (b, i) {
      if (i > 0) append(idMeta, h('span', { class: 'sep', text: '·' }));
      append(idMeta, b);
    });

    var idMain = h('div', { class: 'idmain' }, eyebrow, ipRow, idMeta);
    if (d.org) append(idMain, h('p', { class: 'idorg', text: d.org }));
    if (query && query.type === 'domain' && Array.isArray(query.ips) && query.ips.length) {
      append(idMain, h('p', { class: 'idmeta' },
        '域名 ' + (query.name || '') + ' 解析到 ' + query.ips.length + ' 个地址，以下展示 ' + (d.ip || '')
      ));
    }
    if (ctx && ctx.self) {
      append(idMain, h('p', { class: 'idorg', text: '这是你当前访问本站时使用的出口 IP。' }));
    }

    var score = (typeof health.score === 'number') ? health.score : null;
    var gcls = gradeClass(score);
    document.documentElement.dataset.grade = gcls;
    var scoreBox = h('div', { class: 'score' });
    if (score != null) {
      var ring = h('div', { class: 'ring ' + gradeClass(score) });
      append(ring, ringSvg(score));
      append(ring, h('b', null, h('span', { text: score }), h('small', { text: '/100' })));
      append(scoreBox, ring);
      if (health.grade) append(scoreBox, h('div', { class: 'grade', text: health.grade }));
      if (health.ceiling != null) append(scoreBox, h('div', { class: 'cap', text: '类型上限 ' + health.ceiling }));
    } else {
      append(scoreBox, h('div', { class: 'cap', text: '未给出健康分' }));
    }

    /* 顶部吸附条：滚动时始终能看到当前 IP 与分数 */
    var sumline = h('div', { class: 'sumline' },
      h('span', { class: 'sum-dot ' + gcls }),
      h('span', { class: 'sum-ip mono', text: d.ip || '—' }),
      chip(typeLabel(health.ipType) || '未判定', 'mute'),
      native.verdict ? chip(nativeLabel(native.verdict), native.verdict === 'native' ? 'good' : 'warn') : null,
      h('span', { class: 'sum-spacer' }),
      score != null ? h('span', { class: 'sum-score mono', text: String(score) }) : null,
      score != null ? h('span', { class: 'sum-grade', text: health.grade || '' }) : null
    );
    append(frag, sumline);

    /* KPI 磁贴 */
    var dnsblListNow = Array.isArray((d.dnsbl || {}).list) ? d.dnsbl.list : [];
    var listedNow = dnsblListNow.filter(function (x) { return x.status === 'listed'; }).length;
    var kpis = h('div', { class: 'kpis' },
      kpi('健康分', score != null ? String(score) : '—', health.grade ? (health.grade + (health.ceiling != null ? ' · 上限 ' + health.ceiling : '')) : '', gcls),
      kpi('网络类型', typeLabel(health.ipType), type.pseudoResi ? '疑似伪家宽' : (native.verdict ? nativeLabel(native.verdict) : '')),
      kpi('原生性', nativeLabel(native.verdict), native.regCountry ? '注册 ' + native.regCountry : ''),
      kpi('开放端口', Array.isArray(exposure.ports) ? String(exposure.ports.length) : '—', Array.isArray(exposure.ports) && exposure.ports.length ? exposure.ports.slice(0, 4).join(' / ') + (exposure.ports.length > 4 ? ' …' : '') : '未扫描', typeof exposure.ports === 'object' && exposure.ports.length ? 'good' : ''),
      kpi('DNSBL', dnsblListNow.length ? listedNow + ' / ' + dnsblListNow.length : '—', listedNow ? '命中 ' + listedNow + ' 项' : '未命中', listedNow ? 'bad' : (dnsblListNow.length ? 'good' : '')),
      kpi('人类流量', typeof network.humanPct === 'number' ? network.humanPct + '%' : '—', network.radarDate ? 'Radar · ' + network.radarDate : '无数据', '')
    );

    append(frag, h('section', { class: 'card idcard' }, idMain, scoreBox, kpis));

    /* --- 概览 --- */
    var facts = [];
    facts.push(fact('国家 / 地区', countryName(loc.country)));
    facts.push(fact('城市', loc.city || '—'));
    facts.push(fact('时区', loc.timezone || '—', true));
    facts.push(fact('自治系统', d.asn ? asnButton(d.asn) : '—'));
    facts.push(fact('运营者', d.org || '—'));
    facts.push(fact('路由前缀', routing.prefix || '—', true));
    facts.push(fact('RPKI', rpkiLabel(routing.rpki)));
    facts.push(fact('人类流量', typeof network.humanPct === 'number' ? network.humanPct + '%' + (network.radarDate ? '（' + network.radarDate + '）' : '') : '—'));
    facts.push(fact('开放端口', Array.isArray(exposure.ports) && exposure.ports.length ? exposure.ports.join('、') : '—', true));
    facts.push(fact('注册日期', rdap.registered || ipdb.rir_date || '—', true));
    facts.push(fact('反向解析', d.hostname || '—', true));
    facts.push(fact('查询目标', query && query.type === 'domain' ? query.name : (d.ip || '—')));

    var overviewCard = h('section', { class: 'card' }, h('h2', { text: '概览' }), factsGrid(facts));
    var geo = geoConsensus(Array.isArray(d.sources) ? d.sources : [], native);
    if (geo) append(overviewCard, geo);
    if (typeof network.humanPct === 'number') {
      append(overviewCard, h('div', { class: 'meter-block' },
        h('p', { class: 'meter-title' }, icon('activity', 14), ' 所在 ASN 的人类流量占比' + (network.radarDate ? ' · Cloudflare Radar ' + network.radarDate : '')),
        chartBox('gauge', { pct: network.humanPct, date: network.radarDate }, 150, '人类流量 ' + network.humanPct + '%')
      ));
    }
    append(frag, overviewCard);

    /* --- 健康分构成 --- */
    var items = Array.isArray(health.items) ? health.items : [];
    if (items.length) {
      var hcard = h('section', { class: 'card' }, h('h2', { text: '健康分构成' }));
      var wfSvg = scoreWaterfall(health);
      append(hcard, h('div', { class: 'viz' }, wfSvg));
      append(hcard, h('h3', { class: 'subhead', text: '逐项明细' }));
      var list = h('div', { class: 'items' });
      items.forEach(function (it) {
        var pts = (typeof it.pts === 'number') ? it.pts : 0;
        var ptsTxt = pts === 0 ? '0' : (pts > 0 ? '+' + pts : String(pts));
        var p = h('p', null, it.label || '');
        if (it.src) append(p, h('span', { class: 'src', text: it.src }));
        if (it.tag) append(p, h('span', { class: 'tag', text: it.tag }));
        var body = h('div', null, p);
        if (it.note && it.note !== 'pass') append(body, h('p', { class: 'note', text: it.note }));
        var itemRow = h('div', { class: 'item' },
          h('div', { class: 'pts' + (pts < 0 ? ' neg' : ''), text: ptsTxt }),
          body
        );
        itemRow.dataset.code = it.code || '';
        list.appendChild(itemRow);
      });
      append(hcard, list);

      var cov = health.coverage || {};
      var covBits = [];
      if (typeof cov.intel === 'number' && typeof cov.intelTotal === 'number') covBits.push('情报源 ' + cov.intel + '/' + cov.intelTotal + ' 返回结果');
      if (cov.low) covBits.push('覆盖偏低');
      if (health.model) covBits.push('评分模型 ' + health.model);
      if (covBits.length) append(hcard, h('p', { class: 'meta', text: covBits.join(' · ') }));

      /* 瀑布行 → 高亮对应明细行 */
      var wfRows = wfSvg.querySelectorAll('.wf-row');
      wfRows.forEach(function (row) {
        row.addEventListener('mouseenter', function () { markItem(row.dataset.pts, row.dataset.label, true, hcard); });
        row.addEventListener('mouseleave', function () { markItem(row.dataset.pts, row.dataset.label, false, hcard); });
        row.addEventListener('focus', function () { markItem(row.dataset.pts, row.dataset.label, true, hcard); });
        row.addEventListener('blur', function () { markItem(row.dataset.pts, row.dataset.label, false, hcard); });
        row.addEventListener('click', function () {
          var hit = hcard.querySelector('.item.wf-mark');
          if (hit) hit.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
      });
      append(frag, hcard);
    }

    /* --- 风险维度 --- */
    var categories = Array.isArray(d.categories) ? d.categories : [];
    if (categories.length) {
      var ccard = h('section', { class: 'card' }, h('h2', { text: '风险维度' }));
      append(ccard, chartBox('radar', { categories: categories }, 360, '风险维度雷达图'));
      var cats = h('div', { class: 'cats' });
      categories.forEach(function (cat) {
        var box = h('div', { class: 'cat' + (cat.hits > 0 ? ' hit' : '') });
        box.dataset.cat = cat.key || '';
        append(box, h('div', { class: 'cat-head' },
          h('strong', { text: cat.label || cat.key || '—' }),
          h('span', { text: cat.hits > 0 ? (cat.hits + ' 项命中') : '未见命中' })
        ));
        var ul = h('ul');
        (cat.checks || []).forEach(function (c) {
          var unknown = (c.hit === null || c.hit === undefined);
          var cl = chip(c.label + (unknown ? ' ?' : ''), c.hit === true ? 'bad' : 'mute');
          if (unknown) cl.title = '未检测到结果';
          append(ul, h('li', null, cl));
        });
        append(box, ul);
        append(cats, box);
      });
      append(ccard, cats);
      append(frag, ccard);
    }

    /* --- 多源定位 --- */
    var sources = Array.isArray(d.sources) ? d.sources : [];
    var cn = Array.isArray(d.cn) ? d.cn : [];
    if (sources.length || cn.length) {
      append(frag, detailsBlock('多源定位', sources.length + ' 个来源', function () {
        var out = [];
        if (sources.length) {
          append(out, table([
            { label: '来源', key: 'name' },
            { label: '国家', key: 'country' },
            { label: '城市', key: 'city', wrap: true },
            { label: 'ASN', key: 'asn', mono: true },
            { label: '运营者', key: 'org', wrap: true },
            { label: '类型', render: function (r) { return r.type ? typeLabel(r.type) : ''; } },
            { label: '更新', key: 'date' }
          ], sources));
        }
        if (cn.length) {
          append(out, subBlock('中文库', table([
            { label: '来源', key: 'name' },
            { label: '结果', key: 'text', wrap: true }
          ], cn)));
        }
        var ipdbRows = [];
        if (ipdb.datacenter && (ipdb.datacenter.provider || ipdb.datacenter.src)) {
          ipdbRows.push(['机房判定', (ipdb.datacenter.provider || '') + (ipdb.datacenter.src ? '（' + ipdb.datacenter.src + ' 票）' : '') + (ipdb.datacenter.built ? ' · ' + ipdb.datacenter.built : '')]);
        }
        if (ipdb.vpn) ipdbRows.push(['VPN 标记', typeof ipdb.vpn === 'object' ? JSON.stringify(ipdb.vpn) : String(ipdb.vpn)]);
        if (ipdb.tor_relay) ipdbRows.push(['Tor 中继', typeof ipdb.tor_relay === 'object' ? JSON.stringify(ipdb.tor_relay) : String(ipdb.tor_relay)]);
        if (ipdb.crawler) ipdbRows.push(['爬虫', typeof ipdb.crawler === 'object' ? JSON.stringify(ipdb.crawler) : String(ipdb.crawler)]);
        if (ipdb.scanner) ipdbRows.push(['扫描器', typeof ipdb.scanner === 'object' ? JSON.stringify(ipdb.scanner) : String(ipdb.scanner)]);
        if (ipdb.corp_proxy) ipdbRows.push(['企业代理', typeof ipdb.corp_proxy === 'object' ? JSON.stringify(ipdb.corp_proxy) : String(ipdb.corp_proxy)]);
        if (ipdb.honeypot) ipdbRows.push(['蜜罐', typeof ipdb.honeypot === 'object' ? JSON.stringify(ipdb.honeypot) : String(ipdb.honeypot)]);
        if (ipdb.lease) ipdbRows.push(['租赁段', typeof ipdb.lease === 'object' ? JSON.stringify(ipdb.lease) : String(ipdb.lease)]);
        if (ipdb.geofeed) ipdbRows.push(['geofeed', typeof ipdb.geofeed === 'object' ? JSON.stringify(ipdb.geofeed) : String(ipdb.geofeed)]);
        if (ipdbRows.length) append(out, subBlock('ipx 自有库', kvList(ipdbRows)));
        return out.length ? out : emptyLine();
      }));
    }

    /* --- 注册与路由 --- */
    if (rdap && Object.keys(rdap).length) {
      append(frag, detailsBlock('注册与路由', rdap.cidr || '', function () {
        var out = [];
        append(out, kvList([
          ['注册名称', rdap.name],
          ['段名 / handle', rdap.handle, true],
          ['地址范围', rdap.start && rdap.end ? rdap.start + ' – ' + rdap.end : '', true],
          ['CIDR', rdap.cidr, true],
          ['分配类型', rdap.type],
          ['注册国家', rdap.country],
          ['注册时间', rdap.registered, true],
          ['最近变更', rdap.changed, true],
          ['注册组织', rdap.org],
          ['滥用联系', rdap.abuse, true],
          ['whois', rdap.port, true],
          ['当前前缀', routing.prefix, true],
          ['是否宣告', routing.announced === true ? '是' : (routing.announced === false ? '否' : '—')],
          ['宣告 ASN', routing.originAsn ? 'AS' + routing.originAsn : ''],
          ['前缀持有者', routing.holder],
          ['RPKI', rpkiLabel(routing.rpki)],
          ['原生判定', nativeLabel(native.verdict) + (native.regSrc ? '（注册来源 ' + native.regSrc + '）' : '')],
          ['定位一致度', native.geoTotal ? native.geoAgree + '/' + native.geoTotal + ' 个来源一致' : '']
        ]));
        if (Array.isArray(routing.originHistory) && routing.originHistory.length) {
          var timeline = routeTimeline(routing.originHistory);
          if (timeline) {
            append(out, subBlock('路由历史时间线' + (routing.originHistory.length > 18 ? '（最近 18 / 共 ' + routing.originHistory.length + ' 段）' : ''),
              h('div', null, chartBox('timeline', { history: routing.originHistory }, 260, '路由历史时间线'), h('div', { class: 'viz' }, timeline))));
          }
          var hist = routing.originHistory.slice(-12).reverse();
          append(out, subBlock('路由历史' + (routing.originHistory.length > 12 ? '（最近 12 条 / 共 ' + routing.originHistory.length + ' 条）' : ''), table([
            { label: 'ASN', render: function (r) { return typeof r === 'object' ? (r.asn ? 'AS' + r.asn : JSON.stringify(r)) : String(r); }, mono: true },
            { label: '起', wrap: true, mono: true, render: function (r) { return typeof r === 'object' ? (r.first || r.since || r.date || '') : ''; } },
            { label: '止', wrap: true, mono: true, render: function (r) { return typeof r === 'object' ? (r.last || r.until || '') : ''; } }
          ], hist)));
        }
        if (Array.isArray(type.votes) && type.votes.length) {
          append(out, subBlock('类型投票', table([
            { label: '来源', key: 'src' },
            { label: '判定', render: function (r) { return typeLabel(r.v); } },
            { label: '备注', key: 'note', wrap: true }
          ], type.votes)));
        }
        return out;
      }));
    }

    /* --- 风险源明细 --- */
    var risk = d.risk || {};
    var riskRows = [];
    Object.keys(risk).forEach(function (k) {
      if (risk[k] == null) return;
      riskRows.push([k, risk[k]]);
    });
    if (riskRows.length) {
      append(frag, detailsBlock('风险源明细', riskRows.length + ' 个来源', function () {
        return table([
          { label: '来源', render: function (r) { return RISK_NAMES[r.key] || r.key; } },
          { label: '标记', wrap: true, render: function (r) { return riskCell(r.key, r.value) || '—'; } }
        ], riskRows.map(function (r) { return { key: r[0], value: r[1] }; }));
      }));
    }

    /* --- 黑名单、暴露面、网络 --- */
    var dnsbl = d.dnsbl || {};
    var dnsblList = Array.isArray(dnsbl.list) ? dnsbl.list : [];
    if (dnsblList.length || exposure.ports || exposure.hostnames) {
      append(frag, detailsBlock('黑名单与暴露面', dnsblList.length ? ('DNSBL ' + dnsblList.length + ' 项') : '', function () {
        var out = [];
        if (dnsblList.length) {
          var listed = dnsblList.filter(function (x) { return x.status === 'listed'; }).length;
          var errored = dnsblList.filter(function (x) { return x.status === 'error'; }).length;
          append(out, h('p', { class: 'meta', text: '命中 ' + listed + ' / ' + dnsblList.length + (errored ? '，另有 ' + errored + ' 项查询失败' : '') }));
          append(out, subBlock('邮件黑名单（DNSBL）', h('div', null,
            chartBox('donut', { list: dnsblList }, 200, 'DNSBL 命中情况'),
            h('div', { class: 'viz' }, dnsblGrid(dnsblList)),
            table([
            { label: '名称', key: 'name' },
            { label: '区域', key: 'zone', mono: true },
            { label: '状态', render: function (r) {
              var cls = r.status === 'listed' ? 'bad' : (r.status === 'clean' ? 'good' : 'mute');
              var label = r.status === 'listed' ? '命中' : (r.status === 'clean' ? '未命中' : (r.status || '—'));
              return chip(label, cls);
            } },
            { label: '返回码', key: 'code', mono: true }
          ], dnsblList))));
        }
        var expRows = [];
        if (Array.isArray(exposure.ports) && exposure.ports.length) {
          append(out, subBlock('开放端口（' + exposure.ports.length + ' 个）', portPanel(exposure.ports)));
        }
        if (typeof exposure.vulns === 'number') expRows.push(['已知漏洞', exposure.vulns === 0 ? '未发现' : String(exposure.vulns)]);
        if (Array.isArray(exposure.tags) && exposure.tags.length) expRows.push(['标签', exposure.tags.join('、')]);
        if (Array.isArray(exposure.hostnames) && exposure.hostnames.length) expRows.push(['关联主机名', exposure.hostnames.join('、'), true]);
        if (Array.isArray(exposure.cpes) && exposure.cpes.length) expRows.push(['CPE', exposure.cpes.join('、'), true]);
        if (expRows.length) append(out, subBlock('暴露面（Shodan InternetDB）', kvList(expRows)));
        var netRows = [];
        if (typeof network.humanPct === 'number') netRows.push(['人类流量占比', network.humanPct + '%' + (network.radarDate ? '（' + network.radarDate + '）' : '')]);
        if (network.company) netRows.push(['所属公司', network.company]);
        if (network.companyDomain) netRows.push(['公司域名', network.companyDomain, true]);
        if (network.abuseEmail) netRows.push(['滥用邮箱', network.abuseEmail, true]);
        if (netRows.length) append(out, subBlock('网络信息', kvList(netRows)));
        return out.length ? out : emptyLine();
      }));
    }

    /* --- 原始数据 --- */
    var rawText = JSON.stringify(d, null, 2);
    append(frag, detailsBlock('原始数据（JSON）', '', function () {
      return [
        h('div', { class: 'jsonbar' },
          h('button', {
            class: 'linkbtn',
            attrs: { type: 'button' },
            on: { click: function (ev) { copyText(rawText, ev.currentTarget); } }
          }, '复制 JSON')
        ),
        h('pre', { class: 'json', text: rawText })
      ];
    }));

    /* --- 元信息 --- */
    var meta = h('p', { class: 'meta' },
      '生成于 ' + beijing(d.generatedAt) + '（北京时间）'
    );
    if (typeof d.tookMs === 'number') append(meta, h('span', { text: '· 耗时 ' + (d.tookMs / 1000).toFixed(1) + ' 秒' }));
    if (health.model) append(meta, h('span', { text: '· 模型 ' + health.model }));

    append(frag, meta);

    return frag;
  }

  /* ---------------- ASN 渲染 ---------------- */
  function renderASN(d) {
    var frag = document.createDocumentFragment();
    var asn = d.asn;
    var holder = d.holder || '—';
    var pref = d.prefixes || {};

    var eyebrow = h('div', { class: 'eyebrow' });
    if (d.announced === false) append(eyebrow, chip('未宣告', 'mute'));
    else if (d.announced === true) append(eyebrow, chip('已宣告', 'mute'));
    append(eyebrow, chip(d.hosting ? '机房 / 云' : '网络类型未知', d.hosting ? 'mute' : 'mute'));
    if (d.pseudo) append(eyebrow, chip('疑似伪家宽', 'warn'));

    var ipRow = h('div', { class: 'iprow' },
      h('span', { class: 'ip mono', text: 'AS' + asn }),
      copyBtn('AS' + asn, 'AS' + asn)
    );
    var idMeta = h('p', { class: 'idmeta' });
    if (d.country) append(idMeta, countryName(d.country));
    if (d.block && d.block.range) {
      if (d.country) append(idMeta, h('span', { class: 'sep', text: '·' }));
      append(idMeta, '注册区间 ' + d.block.range);
    }
    var idMain = h('div', { class: 'idmain' }, eyebrow, ipRow, idMeta, h('p', { class: 'idorg', text: holder }));

    var scoreBox = h('div', { class: 'score' });
    if (typeof d.humanPct === 'number') {
      append(scoreBox, h('div', { class: 'cap', text: '人类流量' }));
      append(scoreBox, h('div', { class: 'grade', text: d.humanPct + '%' }));
      if (d.radarDate) append(scoreBox, h('div', { class: 'cap', text: 'Cloudflare Radar · ' + d.radarDate }));
    } else {
      append(scoreBox, h('div', { class: 'cap', text: '无人类流量数据' }));
    }
    /* 顶部吸附条：滚动时始终能看到当前 IP 与分数 */
    var sumline = h('div', { class: 'sumline' },
      h('span', { class: 'sum-dot ' + gcls }),
      h('span', { class: 'sum-ip mono', text: d.ip || '—' }),
      chip(typeLabel(health.ipType) || '未判定', 'mute'),
      native.verdict ? chip(nativeLabel(native.verdict), native.verdict === 'native' ? 'good' : 'warn') : null,
      h('span', { class: 'sum-spacer' }),
      score != null ? h('span', { class: 'sum-score mono', text: String(score) }) : null,
      score != null ? h('span', { class: 'sum-grade', text: health.grade || '' }) : null
    );
    append(frag, sumline);

    /* KPI 磁贴 */
    var dnsblListNow = Array.isArray((d.dnsbl || {}).list) ? d.dnsbl.list : [];
    var listedNow = dnsblListNow.filter(function (x) { return x.status === 'listed'; }).length;
    var kpis = h('div', { class: 'kpis' },
      kpi('健康分', score != null ? String(score) : '—', health.grade ? (health.grade + (health.ceiling != null ? ' · 上限 ' + health.ceiling : '')) : '', gcls),
      kpi('网络类型', typeLabel(health.ipType), type.pseudoResi ? '疑似伪家宽' : (native.verdict ? nativeLabel(native.verdict) : '')),
      kpi('原生性', nativeLabel(native.verdict), native.regCountry ? '注册 ' + native.regCountry : ''),
      kpi('开放端口', Array.isArray(exposure.ports) ? String(exposure.ports.length) : '—', Array.isArray(exposure.ports) && exposure.ports.length ? exposure.ports.slice(0, 4).join(' / ') + (exposure.ports.length > 4 ? ' …' : '') : '未扫描', typeof exposure.ports === 'object' && exposure.ports.length ? 'good' : ''),
      kpi('DNSBL', dnsblListNow.length ? listedNow + ' / ' + dnsblListNow.length : '—', listedNow ? '命中 ' + listedNow + ' 项' : '未命中', listedNow ? 'bad' : (dnsblListNow.length ? 'good' : '')),
      kpi('人类流量', typeof network.humanPct === 'number' ? network.humanPct + '%' : '—', network.radarDate ? 'Radar · ' + network.radarDate : '无数据', '')
    );

    append(frag, h('section', { class: 'card idcard' }, idMain, scoreBox, kpis));

    var facts = [];
    facts.push(fact('运营者', holder));
    facts.push(fact('国家 / 地区', countryName(d.country)));
    facts.push(fact('宣告状态', d.announced === true ? '已宣告' : (d.announced === false ? '未宣告' : '—')));
    facts.push(fact('网络类型', d.hosting ? '机房 / 云' : '未判定'));
    facts.push(fact('人类流量', typeof d.humanPct === 'number' ? d.humanPct + '%' + (d.radarDate ? '（' + d.radarDate + '）' : '') : '—'));
    facts.push(fact('IPv4 前缀', typeof pref.v4 === 'number' ? fmtNum(pref.v4) + ' 个' : '—'));
    facts.push(fact('IPv6 前缀', typeof pref.v6 === 'number' ? fmtNum(pref.v6) + ' 个' : '—'));
    facts.push(fact('IPv4 地址', typeof pref.v4Addresses === 'number' ? '约 ' + fmtNum(pref.v4Addresses) + ' 个' : '—'));
    if (Array.isArray(d.upstreams) && d.upstreams.length) {
      var ups = h('span', { class: 'examples' });
      d.upstreams.forEach(function (u) { append(ups, asnButton(u)); });
      facts.push(fact('上游', ups));
    }
    if (typeof d.downstreams === 'number') facts.push(fact('下游 ASN', fmtNum(d.downstreams) + ' 个'));
    if (typeof d.peers === 'number') facts.push(fact('对等 ASN', fmtNum(d.peers) + ' 个'));
    if (d.block && d.block.range) facts.push(fact('注册区间', d.block.range + (d.block.desc ? '（' + d.block.desc + '）' : ''), true));
    if (d.risk && typeof d.risk.hit === 'number') {
      facts.push(fact('风险库命中', fmtNum(d.risk.hit) + ' / ' + fmtNum(d.risk.total) + (typeof d.risk.pct === 'number' ? '（' + d.risk.pct + '%）' : '') + (typeof d.risk.ranges === 'number' ? ' · ' + fmtNum(d.risk.ranges) + ' 个网段' : '')));
    }

    append(frag, h('section', { class: 'card' }, h('h2', { text: '概览' }), factsGrid(facts)));

    if (Array.isArray(d.upstreams) && d.upstreams.length) {
      append(frag, h('section', { class: 'card' }, h('h2', { text: '上游关系' }),
        chartBox('asngraph', d, 280, 'AS' + asn + ' 上游关系图')));
    }

    if (Array.isArray(pref.sample) && pref.sample.length) {
      var out = [table([
        { label: '前缀', key: '', mono: true, render: function (r) { return r; } }
      ], pref.sample)];
      if (Array.isArray(pref.top4) && pref.top4.length) {
        append(out, subBlock('最大的前缀', table([
          { label: '前缀', key: '', mono: true, render: function (r) { return r; } }
        ], pref.top4)));
      }
      append(frag, detailsBlock('前缀示例', pref.sample.length + ' 个', function () { return out; }));
    }

    var rawText = JSON.stringify(d, null, 2);
    append(frag, detailsBlock('原始数据（JSON）', '', function () {
      return [
        h('div', { class: 'jsonbar' },
          h('button', {
            class: 'linkbtn',
            attrs: { type: 'button' },
            on: { click: function (ev) { copyText(rawText, ev.currentTarget); } }
          }, '复制 JSON')
        ),
        h('pre', { class: 'json', text: rawText })
      ];
    }));

    return frag;
  }

  /* ---------------- 示例与最近查询 ---------------- */
  var EXAMPLES = ['1.1.1.1', 'example.com', 'AS13335', '2001:4860:4860::8888'];

  function loadRecent() {
    try {
      var a = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (!Array.isArray(a)) return [];
      return a.filter(function (x) { return typeof x === 'string' && x.length <= 300; }).slice(0, 5);
    } catch (e) { return []; }
  }

  function saveRecent(q) {
    var a = loadRecent().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
    a.unshift(q);
    a = a.slice(0, 5);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(a)); } catch (e) { /* ignore */ }
    renderExamples();
  }

  function renderExamples() {
    var frag = document.createDocumentFragment();
    EXAMPLES.forEach(function (q) {
      append(frag, chipBtn(q, 'mono', function () { pick(q); }));
    });
    var recent = loadRecent().filter(function (q) {
      return !EXAMPLES.some(function (e) { return e.toLowerCase() === q.toLowerCase(); });
    });
    if (recent.length) {
      append(frag, h('span', { class: 'hint', text: '最近：' }));
      recent.forEach(function (q) {
        append(frag, chipBtn(q, 'mono', function () { pick(q); }));
      });
    }
    examplesEl.replaceChildren(frag);
  }

  function pick(q) {
    input.value = q;
    input.focus();
    run(q);
  }

  /* ---------------- 事件绑定 ---------------- */
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    run(input.value);
  });

  selfBtn.addEventListener('click', function () {
    input.value = '';
    run('self');
  });

  function currentTheme() {
    var t = document.documentElement.dataset.theme;
    if (t === 'dark' || t === 'light') return t;
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }

  function paintThemeButton() {
    themeBtn.replaceChildren();
    themeBtn.appendChild(icon(currentTheme() === 'dark' ? 'sun' : 'moon', 18));
  }
  themeBtn.addEventListener('click', function () {
    var next = currentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
    paintThemeButton();
    if (window.IPQ && window.IPQ.refresh) window.IPQ.refresh();
  });
  paintThemeButton();

  renderExamples();
  (function paintChrome() {
    var slot = document.querySelector('.search-ic');
    if (slot) slot.appendChild(icon('search', 18));
    if (selfBtn && !selfBtn.querySelector('svg')) selfBtn.insertBefore(icon('zap', 14), selfBtn.firstChild);
    var brandEl = document.querySelector('.brand');
    if (brandEl && !brandEl.querySelector('svg')) brandEl.insertBefore(icon('radar', 17), brandEl.firstChild);
  })();

  (function boot() {
    var params = new URLSearchParams(location.search);
    var q = params.get('q');
    if (q) {
      input.value = q;
      run(q, { fromUrl: true });
    }
  })();
})();
