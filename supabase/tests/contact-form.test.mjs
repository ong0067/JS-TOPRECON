import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const script = await readFile(new URL("../../js/contact.js", import.meta.url), "utf8");
const html = await readFile(new URL("../../contact.html", import.meta.url), "utf8");
const css = await readFile(new URL("../../css/style.css", import.meta.url), "utf8");
const pageCss = await readFile(new URL("../../css/contact.css", import.meta.url), "utf8");
const languages = await readFile(new URL("../../js/language.js", import.meta.url), "utf8");
const formNames = ["fullName", "email", "phone", "enquiryType", "vehicleModel", "message"];
const values = ["Example Customer", "customer@example.com", "0120000000", "vehicle", "Toyota & Lexus", "Please share more details."];
const setup = () => {
  const handlers = new Map(), listeners = new Map(), requests = [], errors = new Map();
  const button = {}, status = {hidden:true,dataset:{}};
  const fields = formNames.map((name,index) => {
    const errorTarget = `error-${name}`;
    errors.set(errorTarget,{textContent:""});
    return {name, type:name==="email"?"email":"text", value:values[index], required:name!=="vehicleModel", maxLength:name==="message"?3000:254, validity:{typeMismatch:false}, disabled:false, dataset:{errorTarget}, attrs:{}, setAttribute(k,v){this.attrs[k]=v;}, removeAttribute(k){delete this.attrs[k];}, focus(){this.focused=true;}, addEventListener(type,cb){listeners.set(`${name}:${type}`,cb);}};
  });
  const form = {attrs:{}, querySelector(s){return s==="[data-contact-submit]"? button:status;},querySelectorAll(){return fields;},addEventListener(s,fn){handlers.set(s,fn);},setAttribute(k,v){this.attrs[k]=v;},reset(){this.resets=(this.resets||0)+1;fields.forEach(f=>{f.value="";});}};
  const doc = {querySelector(){return form;},getElementById(id){return errors.get(id);},addEventListener(s,fn){handlers.set(s,fn);}};
  let mode = "success", resolver, language = "en";
  const sandbox = {window:{JSToprecon:{i18n:{t:key=>`${language}:${key}`}}},document:doc,console,URLSearchParams,FormData:class {constructor(){return [...fields.map(f=>[f.name,f.value]),["bot-field",""]];}},fetch: async (url,options) => {requests.push({url,options});if(mode==="failure")return {ok:false,status:500};if(mode==="network")throw new Error("offline");if(mode==="pending")return new Promise(resolve=>{resolver=resolve;});return {ok:true};}};
  vm.runInNewContext(script,sandbox);
  return {fields,form,button,status,requests,submit:()=>handlers.get("submit")({preventDefault(){}}),setMode:m=>{mode=m;},resolve:()=>resolver({ok:true}),setLanguage:lng=>{language=lng;handlers.get("languagechange")();}};
};

test("static Netlify form is discoverable, includes honeypot and all field names, and has responsive spacing", () => {
  assert.match(html, /<form[^>]+name="customer-enquiry"[^>]+method="POST"[^>]+data-netlify="true"[^>]+netlify-honeypot="bot-field"/);
  for(const name of [...formNames,"form-name","bot-field"]) assert.ok(html.includes(`name="${name}"`),name);
  assert.ok(!html.includes("Demonstration form only"));
  assert.match(css,/--space-5:\s*1\.25rem/);
  assert.match(pageCss,/\.contact-form__grid\s*\{[^}]+gap: 1\.5rem 1\.25rem/);
  for(const key of ["formSuccess", "formError", "formSending", "privacyNoticeDescription"]) assert.equal((languages.match(new RegExp(`${key}:`,"g"))||[]).length,3);
});
test("valid submission sends encoded form fields, preserves reply-to email, then clears the form", async () => {
  const page = setup(); await page.submit();
  assert.equal(page.requests.length,1);
  const {url,options}=page.requests[0];
  assert.equal(url,"/"); assert.equal(options.method,"POST");
  assert.equal(options.headers["Content-Type"],"application/x-www-form-urlencoded");
  const body=new URLSearchParams(options.body);
  assert.equal(body.get("form-name"),"customer-enquiry");
  for(let i=0;i<formNames.length;i++)assert.equal(body.get(formNames[i]),values[i]);
  assert.equal(body.get("bot-field"),"");
  assert.equal(page.form.resets,1); assert.equal(page.status.dataset.state,"success");
  assert.equal(page.button.disabled,false);
});
test("invalid required or email fields are not submitted", async()=>{
  const page=setup();page.fields[0].value=" ";page.fields[1].validity.typeMismatch=true;await page.submit();assert.equal(page.requests.length,0);assert.equal(page.fields[0].focused,true);assert.equal(page.fields[1].attrs["aria-invalid"],"true");
});
test("failed responses and network errors keep entered data for retry",async()=>{
  for(const mode of ["failure","network"]){const page=setup();page.setMode(mode);await page.submit();assert.equal(page.status.dataset.state,"error");assert.equal(page.form.resets,undefined);assert.equal(page.fields[5].value,values[5]);assert.equal(page.button.disabled,false);}
});
test("pending submission blocks duplicates and translates status when language changes",async()=>{
  const page=setup();page.setMode("pending");const request=page.submit();assert.equal(page.button.disabled,true);await page.submit();assert.equal(page.requests.length,1);page.setLanguage("zh");assert.equal(page.status.textContent,"zh:contactPage.formSending");page.resolve();await request;assert.equal(page.status.textContent,"zh:contactPage.formSuccess");assert.equal(page.button.disabled,false);
});
