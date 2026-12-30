// Tests the dashboard's actual script against a DOM and Supabase RPC mock.
// For real rendering, run dashboard-browser-smoke.py with Chromium installed.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../../js/admin.js", import.meta.url), "utf8");
const html = await readFile(new URL("../../admin/dashboard.html", import.meta.url), "utf8");
class Element {
  constructor(tag = "div", dataset = {}) {
    this.tag = tag;
    this.dataset = dataset;
    this.children = [];
    this.attrs = new Map();
    this.listeners = {};
    this.classes = new Set();
    this.disabled = false;
    this.hidden = false;
    this.value = "";
    this._text = "";
    this.classList = { add: c => this.classes.add(c), remove: c => this.classes.delete(c), contains: c => this.classes.has(c) };
  }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map(c => typeof c === "string" ? c : c.textContent).join(""); }
  setAttribute(k,v) { this.attrs.set(k,String(v)); }
  getAttribute(k) { return this.attrs.get(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  addEventListener(k, fn) { this.listeners[k] = fn; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this._text=""; this.children=nodes; }
  fire(event) { return this.listeners[event]?.({ preventDefault(){} }); }
}
const flush = async () => { for (let i=0;i<20;i++) await Promise.resolve(); };
const setup = async ({ authorized = true } = {}) => {
  const selectors = [
    "ranking-rows", "summary-status", "ranking-status", "traffic-status", "traffic-chart", "ranking-period",
    "analytics-refresh", "traffic-data", "traffic-rows", "traffic-from", "traffic-to", "traffic-apply"
  ];
  const elements = new Map(selectors.map(name => {
    assert.ok(html.includes("data-"+name), "Missing dashboard element "+name);
    return ["[data-"+name+"]", new Element()];
  }));
  const el = name => elements.get("[data-"+name+"]");
  el("ranking-period").value = "30_days";
  const stats = ["total-views","today-views","total-vehicles","traffic-growth"].map(statValue => new Element("strong",{statValue}));
  const trafficStats = ["total","today","yesterday","average","growth"].map(trafficStat => new Element("strong",{trafficStat}));
  const range = [7,30,90].map(trafficDays => new Element("button",{trafficDays:String(trafficDays)}));
  const calls = [], logs = [];
  let mode = "normal";
  const document = {
    body: { dataset: { adminPage: "dashboard" }},
    querySelector: s => elements.get(s) || null,
    querySelectorAll: s => s === "[data-stat-value]" ? stats : s === "[data-traffic-stat]" ? trafficStats : s === "[data-traffic-days]" ? range : [],
    createElement: tag => new Element(tag),
    createElementNS: (_,tag) => new Element(tag),
    createTextNode: value => Object.assign(new Element("#text"),{textContent:value}),
    addEventListener(){}
  };
  const window = { JSToprecon: {
    adminAuthReady: Promise.resolve({authorized}),
    supabaseClient: { async rpc(name,params) {
      calls.push({name,params});
      if (mode === "error") return {data:null,error:{message:"mock failure"}};
      const zero = mode === "zero";
      if (name === "get_admin_dashboard_summary") return {data:{total_website_views:mode === "invalid" ? null : zero?0:100,today_views:zero?0:8,total_vehicles:12,traffic_growth_percent:0},error:null};
      if (name === "get_admin_traffic_analytics") {
        const daily_views = [];
        for (let d=Date.parse(params.p_from+"T00:00:00Z");d<=Date.parse(params.p_to+"T00:00:00Z");d+=86400000) daily_views.push({date:new Date(d).toISOString().slice(0,10),views:zero?0:1});
        return {data:{daily_views,total_views:zero?0:daily_views.length,today_views:zero?0:8,yesterday_views:zero?0:5,average_daily_views:zero?0:1,growth_percent:0},error:null};
      }
      if (name === "get_admin_vehicle_rankings") return {data:zero?[]:[{vehicle_id:" CHASSIS 01 ",brand:"Toyota",model:"Alphard",vehicle_year:2023,image_path:null,total_views:3,percentage_of_total:100}],error:null};
      throw Error("Unexpected RPC");
    }}
  }};
  await vm.runInNewContext(source,{window,document,console:{error:(...v)=>logs.push(v)},Intl,Date,Map,Set,Number,Math,URL,encodeURIComponent});
  await flush();
  return {el,stats,trafficStats,range,calls,logs,mode:v=>{mode=v;}};
};

test("authorized dashboard loads correct cards, 30-day chart and vehicle rankings",async()=>{
  const x=await setup();
  assert.equal(x.calls.length,3);
  assert.equal(x.stats[0].textContent,"100");
  assert.equal(x.el("traffic-rows").children.length,30);
  assert.equal(x.el("traffic-chart").children[0].tag,"svg");
  const rank=x.el("ranking-rows").children[0];
  assert.match(rank.textContent,/Toyota Alphard/);
  assert.equal(rank.children[4].children[0].href,"../car-details.html?vehicle=%20CHASSIS%2001%20");
});

test("presets, custom date range, one-day plot and ranking period work",async()=>{
  const x=await setup();
  x.range[0].fire("click");
  await flush();
  assert.equal(x.el("traffic-rows").children.length,7);
  x.el("traffic-from").value=x.el("traffic-to").value;
  x.el("traffic-apply").fire("click");
  await flush();
  assert.equal(x.el("traffic-rows").children.length,1);
  assert.ok(x.el("traffic-chart").children[0].children.some(n=>n.tag==="circle"));
  x.el("ranking-period").value="today";
  x.el("ranking-period").fire("change");
  await flush();
  assert.equal(x.calls.at(-1).params.p_period,"today");
  const n=x.calls.length;
  x.el("traffic-from").value="2000-01-01";
  x.el("traffic-apply").fire("click");
  assert.equal(x.calls.length,n);
  assert.match(x.el("traffic-status").textContent,/366 days/);
});

test("refresh handles empty data, invalid values, errors and recovery",async()=>{
  const x=await setup();
  x.mode("zero");
  x.el("analytics-refresh").fire("click"); await flush();
  assert.equal(x.stats[0].textContent,"0");
  assert.equal(x.el("ranking-rows").children.length,0);
  assert.match(x.el("traffic-status").textContent,/No recorded page views/);
  x.mode("invalid");
  x.el("analytics-refresh").fire("click"); await flush();
  assert.equal(x.stats[0].textContent,"—");
  assert.match(x.el("summary-status").textContent,/could not be loaded/);
  x.mode("error");
  x.el("analytics-refresh").fire("click"); await flush();
  for (const name of ["summary-status","traffic-status","ranking-status"]) assert.match(x.el(name).textContent,/could not be loaded/);
  assert.equal(x.el("traffic-data").hidden,true);
  x.mode("normal");
  x.el("analytics-refresh").fire("click"); await flush();
  assert.equal(x.stats[0].textContent,"100");
  assert.equal(x.el("analytics-refresh").disabled,false);
});

test("dashboard makes no RPC calls if authorization fails",async()=>{
  const x=await setup({authorized:false});
  assert.equal(x.calls.length,0);
});
