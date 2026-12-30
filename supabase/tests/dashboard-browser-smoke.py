"""Offline browser smoke test. Requires Python Playwright and Chromium.
Serves the real project and mocks the Supabase SDK at the CDN boundary.
No request may leave localhost; no mock is included in the production HTML.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import threading
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[2]
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

mock = """
window.__analyticsCalls = [];
window.__analyticsMode = 'normal';
window.supabase = { createClient() {
  const user = { id: 'mock-admin' };
  let signedIn = window.__testAuthorized !== false;
  return {
    auth: {
      async getSession(){ return { data: { session: signedIn ? { user } : null }, error: null }; },
      async getUser(){ return { data: { user }, error: null }; },
      async signInWithPassword(){ return { data: { user }, error: null }; },
      async signOut(){ signedIn = false; return { error: null }; },
      onAuthStateChange(){ return { data: { subscription: { unsubscribe(){} } } }; }
    },
    from(table){
      if(table !== 'admin_users') throw Error('Unexpected direct table query: '+table);
      return { select(){return this;}, eq(){return this;}, async maybeSingle(){return {data: window.__testAuthorized === 'nonadmin' ? null : {user_id:user.id}, error:null};} };
    },
    storage: {from(){ return {getPublicUrl(){return {data:{publicUrl:'https://mock.invalid/image.jpg'}};}};}},
    async rpc(name, params){
      window.__analyticsCalls.push({name,params});
      if(window.__analyticsMode === 'error') return {data:null,error:{message:'mock RPC unavailable'}};
      let empty = window.__analyticsMode === 'empty';
      if(name === 'get_admin_dashboard_summary') return {data:{total_website_views:empty?0:1234, today_views:empty?0:12, total_vehicles:42, traffic_growth_percent:empty?0:25},error:null};
      if(name === 'get_admin_traffic_analytics'){
        const daily_views=[];
        for(let time=Date.parse(params.p_from+'T00:00:00Z');time<=Date.parse(params.p_to+'T00:00:00Z');time+=86400000){
          daily_views.push({date:new Date(time).toISOString().slice(0,10),views:empty?0:daily_views.length%5+1});
        }
        const total_views=daily_views.reduce((sum,row)=>sum+row.views,0);
        return {data:{daily_views,total_views,today_views:empty?0:12,yesterday_views:empty?0:8,average_daily_views:total_views/daily_views.length,growth_percent:empty?0:25},error:null};
      }
      if(name === 'get_admin_vehicle_rankings') return {data:empty?[]:[
        {vehicle_id:' VEH-01 ',brand:'Toyota',model:'Alphard',vehicle_year:2023,image_path:null,total_views:25,percentage_of_total:62.5},
        {vehicle_id:'VEH-02',brand:'Lexus',model:'RX 350',vehicle_year:2022,image_path:null,total_views:15,percentage_of_total:37.5}
      ],error:null};
      throw Error('Unexpected RPC: '+name);
    }
  };
}};
"""
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"

def open_page(browser, viewport, authorized=True):
    page = browser.new_page(viewport=viewport)
    page.add_init_script(f"window.__testAuthorized = {('true' if authorized is True else 'false' if authorized is False else repr(authorized))};")
    def route_handler(route):
        url = route.request.url
        if url.startswith(base+"/"):
            route.continue_()
        elif "cdn.jsdelivr.net/npm/@supabase/supabase-js" in url:
            route.fulfill(status=200, content_type="application/javascript", body=mock)
        else:
            route.abort()
    page.route("**/*", route_handler)
    page.goto(base+"/admin/dashboard.html", wait_until="domcontentloaded")
    return page

try:
    with sync_playwright() as p:
        chromium = os.getenv("CHROMIUM_PATH")
        browser = p.chromium.launch(executable_path=chromium, headless=True, args=["--no-sandbox"])
        page = open_page(browser, {"width":1440,"height":1000})
        expect(page.locator('[data-stat-value="total-views"]')).to_have_text("1,234")
        expect(page.locator('[data-ranking-rows] tr')).to_have_count(2)
        expect(page.locator('[data-traffic-rows] tr')).to_have_count(30)
        expect(page.locator('[data-traffic-chart] svg')).to_have_count(1)
        expect(page.locator('[data-ranking-rows] a').first).to_have_attribute("href","../car-details.html?vehicle=%20VEH-01%20")
        page.locator('[data-traffic-days="7"]').click()
        expect(page.locator('[data-traffic-rows] tr')).to_have_count(7)
        page.locator('[data-ranking-period]').select_option("today")
        page.wait_for_function("window.__analyticsCalls.some(c => c.name==='get_admin_vehicle_rankings' && c.params.p_period==='today')")
        today = page.locator('[data-traffic-to]').input_value()
        page.locator('[data-traffic-from]').fill(today)
        page.locator('[data-traffic-apply]').click()
        expect(page.locator('[data-traffic-chart] circle')).to_have_count(1)
        page.locator('[data-traffic-from]').fill("2000-01-01")
        page.locator('[data-traffic-apply]').click()
        expect(page.locator('[data-traffic-status]')).to_contain_text("366 days")
        page.evaluate("window.__analyticsMode='empty'")
        page.locator('[data-analytics-refresh]').click()
        expect(page.locator('[data-stat-value="total-views"]')).to_have_text("0")
        expect(page.locator('[data-ranking-rows] tr')).to_have_count(0)
        expect(page.locator('[data-traffic-status]')).to_contain_text("No recorded page views")
        page.evaluate("window.__analyticsMode='error'")
        page.locator('[data-analytics-refresh]').click()
        expect(page.locator('[data-summary-status]')).to_contain_text("could not be loaded")
        expect(page.locator('[data-traffic-status]')).to_contain_text("could not be loaded")
        expect(page.locator('[data-ranking-status]')).to_contain_text("could not be loaded")
        page.evaluate("window.__analyticsMode='normal'")
        page.locator('[data-analytics-refresh]').click()
        expect(page.locator('[data-stat-value="total-views"]')).to_have_text("1,234")
        expect(page.locator('[data-ranking-rows] tr')).to_have_count(2)
        page.locator('[data-traffic-days="30"]').click()
        expect(page.locator('[data-traffic-rows] tr')).to_have_count(30)
        if os.getenv("SCREENSHOT_DIR"):
            Path(os.environ["SCREENSHOT_DIR"]).mkdir(parents=True,exist_ok=True)
            page.screenshot(path=str(Path(os.environ["SCREENSHOT_DIR"])/"dashboard-desktop.png"),full_page=True)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+2"), "Desktop overflow"
        page.set_viewport_size({"width":390,"height":844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+2"), "Mobile overflow"
        expect(page.locator('[data-analytics-refresh]')).to_be_visible()
        if os.getenv("SCREENSHOT_DIR"):
            page.screenshot(path=str(Path(os.environ["SCREENSHOT_DIR"])/"dashboard-mobile.png"),full_page=True)
        for authorized in [False, "nonadmin"]:
            denied = open_page(browser, {"width":1000,"height":800}, authorized)
            denied.wait_for_url("**/admin/login.html*")
            assert denied.evaluate("window.__analyticsCalls.length") == 0
            denied.close()
        print("PASS: dashboard RPCs, 7-day/custom ranges, one-day chart, 366-day limit, ranking filter, refresh, zero/error recovery, desktop/mobile overflow, anonymous and non-admin rejection (mock SDK).")
        browser.close()
finally:
    server.shutdown()
