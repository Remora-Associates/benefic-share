// M24 library template: the line chart with the area under the line filling in behind the front (accent fading down).
// Same fields as chart-line: { "template": "chart-area", "title": "...", "params": { "max", "min", "values": "end", "labels" } }
// Items: "Jan 12" per point (or one item with several numbers). Use it for growth over time; chart-line for a trend.
MG.tpl('chart-area', (el, g, c) => MG.m24.lineChart(el, g, c, true));
