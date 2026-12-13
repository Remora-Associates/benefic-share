// M24 library template: a line chart that draws itself as each value is said; a dot rides the front with the value counting
// along and the last value lands in a pill. Drawn by MG.m24.lineChart (engine/gfx/templates.js), tokens only.
// gfx.json: { "template": "chart-line", "title": "monthly sales", "params": { "max": 100, "min": 0, "values": "end", "labels": [...] } }
// Items: one point per item, "Jan 12" (label + the item's last number), reached on the item's word; or ONE item with several
// numbers ("12, 18 and 40"). Every number shown must be said in the beat (check-page). Best on a fullscreen/split beat.
MG.tpl('chart-line', (el, g, c) => MG.m24.lineChart(el, g, c, false));
