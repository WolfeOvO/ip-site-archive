/* ip.example.com — ECharts 交互图表层。
   所有图表用本文件统一创建：统一取主题色、统一 tooltip、统一主题切换重绘、统一 resize。 */
(function () {
  'use strict';
  if (!window.echarts) return;

  var charts = [];
  var state = { chart: null };

  function css(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return (v && v.trim()) || fallback;
  }
  function theme() {
    return {
      ink: css('--ink', '#12161b'), ink2: css('--ink-2', '#4c5663'), ink3: css('--ink-3', '#7b8794'),
      line: css('--line', '#e1e6ec'), line2: css('--line-2', '#eef1f5'),
      surface: css('--surface', '#fff'), surface2: css('--surface-2', '#f8f9fb'),
      accent: css('--accent', '#1b5fd0'), good: css('--good', '#137a45'),
      warn: css('--warn', '#8f5500'), bad: css('--bad', '#b42318'),
      neutral: css('--neutral-soft', '#eef1f5'),
      sans: css('--sans', 'system-ui, sans-serif'), mono: css('--mono', 'ui-monospace, monospace')
    };
  }
  function tipStyle(t) {
    return {
      backgroundColor: t.surface, borderColor: t.line, borderWidth: 1,
      textStyle: { color: t.ink, fontSize: 12, fontFamily: t.sans },
      extraCssText: 'box-shadow:0 10px 30px rgba(0,0,0,.16);border-radius:10px;padding:8px 10px;max-width:320px;white-space:normal;'
    };
  }
  function axisStyle(t) {
    return {
      axisLine: { lineStyle: { color: t.line } },
      axisTick: { show: false },
      axisLabel: { color: t.ink3, fontSize: 10.5, fontFamily: t.mono },
      splitLine: { lineStyle: { color: t.line2 } }
    };
  }

  /* ---------- 各图表 option 构造 ---------- */
  var builders = {
    /* 风险维度雷达：每个维度满分 = 该维度 check 数，数值 = 命中数 */
    radar: function (data, t) {
      var cats = data.categories || [];
      var indicators = cats.map(function (c) {
        return { name: c.label || c.key, max: Math.max((c.checks || []).length, 1) };
      });
      var values = cats.map(function (c) { return c.hits || 0; });
      return {
        backgroundColor: 'transparent',
        animationDuration: 450,
        tooltip: Object.assign(tipStyle(t), {
          trigger: 'item',
          formatter: function () {
            var html = '<b>风险维度命中</b>';
            cats.forEach(function (c, i) {
              var checks = c.checks || [];
              html += '<div style="margin-top:4px"><b>' + (c.label || '') + '</b> ' + (c.hits || 0) + '/' + checks.length + '</div>';
              checks.forEach(function (ch) {
                var mark = ch.hit === true ? '✗' : (ch.hit === null || ch.hit === undefined ? '?' : '✓');
                var color = ch.hit === true ? t.bad : (ch.hit === null || ch.hit === undefined ? t.ink3 : t.good);
                html += '<div style="color:' + color + ';font-size:11px">' + mark + ' ' + ch.label + '</div>';
              });
            });
            return html;
          }
        }),
        radar: {
          indicator: indicators,
          radius: '66%',
          center: ['50%', '54%'],
          splitNumber: 4,
          axisName: { color: t.ink2, fontSize: 12, fontFamily: t.sans },
          axisLine: { lineStyle: { color: t.line2 } },
          splitLine: { lineStyle: { color: t.line2 } },
          splitArea: { areaStyle: { color: [t.surface, t.surface2] } }
        },
        series: [{
          type: 'radar',
          data: [{
            value: values,
            name: '命中项',
            symbol: 'circle',
            symbolSize: 6,
            lineStyle: { color: t.accent, width: 2 },
            itemStyle: { color: t.accent, borderColor: t.surface, borderWidth: 1.5 },
            areaStyle: { color: t.accent, opacity: 0.22 }
          }]
        }]
      };
    },

    /* 人类流量仪表 */
    gauge: function (data, t) {
      return {
        backgroundColor: 'transparent',
        animationDuration: 600,
        tooltip: Object.assign(tipStyle(t), {
          formatter: function () {
            return '<b>所在 ASN 人类流量</b><div style="margin-top:4px">' + data.pct + '%' +
              (data.date ? '<br><span style="color:' + t.ink3 + '">Cloudflare Radar · ' + data.date + '</span>' : '') + '</div>';
          }
        }),
        series: [{
          type: 'gauge', startAngle: 205, endAngle: -25, min: 0, max: 100,
          radius: '96%', center: ['50%', '58%'],
          progress: { show: true, width: 9, itemStyle: { color: t.accent } },
          axisLine: { lineStyle: { width: 9, color: [[1, t.neutral]] } },
          pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false },
          title: { show: false },
          detail: {
            valueAnimation: true, formatter: '{value}%', color: t.ink,
            fontSize: 20, fontWeight: 600, fontFamily: t.mono, offsetCenter: [0, '10%']
          },
          data: [{ value: Math.round(data.pct * 10) / 10 }]
        }]
      };
    },

    /* DNSBL 环形：干净 / 命中 / 查询失败 */
    donut: function (data, t) {
      var list = data.list || [];
      var clean = list.filter(function (x) { return x.status === 'clean'; }).length;
      var listed = list.filter(function (x) { return x.status === 'listed'; }).length;
      var error = list.length - clean - listed;
      return {
        backgroundColor: 'transparent',
        animationDuration: 450,
        tooltip: Object.assign(tipStyle(t), {
          trigger: 'item',
          formatter: function (p) {
            var names = list.filter(function (x) {
              return p.name === '干净' ? x.status === 'clean' : (p.name === '命中' ? x.status === 'listed' : (x.status !== 'clean' && x.status !== 'listed'));
            }).map(function (x) { return x.name; });
            return '<b>' + p.name + '</b> ' + p.value + ' / ' + list.length +
              (names.length ? '<div style="margin-top:4px;color:' + t.ink3 + ';font-size:11px">' + names.join('、') + '</div>' : '');
          }
        }),
        legend: {
          bottom: 0, icon: 'circle', itemWidth: 8, itemHeight: 8, itemGap: 14,
          textStyle: { color: t.ink2, fontSize: 11.5, fontFamily: t.sans }
        },
        series: [{
          type: 'pie', radius: ['58%', '80%'], center: ['50%', '45%'],
          avoidLabelOverlap: true, label: { show: false }, labelLine: { show: false },
          itemStyle: { borderColor: t.surface, borderWidth: 2, borderRadius: 3 },
          emphasis: { scale: true, scaleSize: 4 },
          data: [
            { name: '干净', value: clean, itemStyle: { color: t.good, opacity: 0.65 } },
            { name: '命中', value: listed, itemStyle: { color: t.bad } },
            { name: '查询失败', value: error, itemStyle: { color: t.neutral } }
          ].filter(function (x) { return x.value > 0; })
        }]
      };
    },

    /* 路由历史：自定义系列画甘特条 */
    timeline: function (data, t) {
      var rows = (data.history || []).filter(function (r) { return r && r.first; });
      if (rows.length < 2) return null;
      rows = rows.slice(-18);
      var cats = rows.map(function (r, i) { return 'AS' + (r.asn || ('#' + i)); });
      var values = rows.map(function (r, i) {
        var a = Date.parse(r.first), b = Date.parse(r.last || r.first);
        if (isNaN(a)) a = 0;
        if (isNaN(b) || b < a) b = a + 86400000;
        return { value: [i, a, b], asn: r.asn, first: r.first, last: r.last || r.first };
      });
      return {
        backgroundColor: 'transparent',
        animationDuration: 450,
        grid: { left: 62, right: 14, top: 10, bottom: 26 },
        tooltip: Object.assign(tipStyle(t), {
          trigger: 'item',
          formatter: function (p) {
            return '<b>AS' + p.data.asn + '</b><div style="margin-top:4px">' + p.data.first + ' → ' + p.data.last + '</div>';
          }
        }),
        xAxis: Object.assign({ type: 'time' }, axisStyle(t), {
          axisLabel: { color: t.ink3, fontSize: 10.5, fontFamily: t.mono, hideOverlap: true }
        }),
        yAxis: {
          type: 'category', data: cats, inverse: true,
          axisLine: { show: false }, axisTick: { show: false },
          axisLabel: { color: t.ink2, fontSize: 10.5, fontFamily: t.mono }
        },
        series: [{
          type: 'custom',
          encode: { x: [1, 2], y: 0 },
          data: values,
          renderItem: function (params, api) {
            var idx = api.value(0);
            var start = api.coord([api.value(1), idx]);
            var end = api.coord([api.value(2), idx]);
            var height = Math.max(api.size([0, 1])[1] * 0.5, 5);
            return {
              type: 'rect',
              shape: { x: start[0], y: start[1] - height / 2, width: Math.max(end[0] - start[0], 3), height: height, r: 2 },
              style: api.style({ fill: t.accent, opacity: 0.72 }),
              emphasis: { style: { fill: t.accent, opacity: 1 } }
            };
          }
        }]
      };
    },

    /* ASN 上游关系图 */
    asngraph: function (data, t) {
      var up = (data.upstreams || []).slice(0, 8);
      var nodes = [{ name: 'AS' + data.asn, x: 0, y: 0, symbolSize: 34, itemStyle: { color: t.accent } }];
      up.forEach(function (a, i) {
        var ang = (i / Math.max(up.length, 1)) * Math.PI * 2 - Math.PI / 2;
        nodes.push({
          name: 'AS' + a, x: Math.cos(ang) * 120, y: Math.sin(ang) * 90,
          symbolSize: 16, itemStyle: { color: t.ink3, opacity: 0.8 }
        });
      });
      var links = up.map(function (a) {
        return { source: 'AS' + a, target: 'AS' + data.asn, lineStyle: { color: t.line, width: 1.2, curveness: 0.12 } };
      });
      return {
        backgroundColor: 'transparent',
        animationDuration: 500,
        tooltip: Object.assign(tipStyle(t), {
          trigger: 'item',
          formatter: function (p) {
            if (p.dataType === 'edge') return '上游 → AS' + data.asn;
            return '<b>' + p.name + '</b>' + (p.name === 'AS' + data.asn ? '<div style="margin-top:4px">' + (data.holder || '') + '</div>' : '');
          }
        }),
        series: [{
          type: 'graph', layout: 'none', roam: true, draggable: true,
          data: nodes, links: links,
          label: { show: true, position: 'bottom', color: t.ink2, fontSize: 10, fontFamily: t.mono },
          lineStyle: { color: t.line, width: 1.2 },
          emphasis: { focus: 'adjacency', lineStyle: { width: 2 } }
        }]
      };
    }
  };

  function render(el, kind, data) {
    var build = builders[kind];
    if (!build) return null;
    var c = echarts.getInstanceByDom(el) || echarts.init(el, null, { renderer: 'canvas' });
    var opt = build(data, theme());
    if (!opt) return null;
    c.setOption(opt, true);
    el.__ipqChart = { kind: kind, data: data };
    if (!charts.some(function (x) { return x.el === el; })) {
      charts.push({ el: el });
      if (window.ResizeObserver) {
        var ro = new ResizeObserver(function () { var inst = echarts.getInstanceByDom(el); if (inst) inst.resize(); });
        ro.observe(el);
      }
    }
    return c;
  }

  function refresh() {
    charts.forEach(function (x) {
      var meta = x.el.__ipqChart;
      if (meta) render(x.el, meta.kind, meta.data);
    });
  }

  window.IPQ = { render: render, refresh: refresh, has: !!window.echarts };
})();
