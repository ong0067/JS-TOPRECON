import assert from "node:assert/strict";
import test from "node:test";
import {parseDelimited,tableToRows,buildPlan,sellingPrice,normalizeRawRow,groupPhotos,calculateBulkPrice,exportCsv} from "../../js/admin-bulk-core.mjs";
import {exportXlsx,readPhotoZip} from "../../js/admin-bulk-files.mjs";
import {zipSync,strToU8} from "../../js/vendor/bulk/fflate.mjs";
import {createBulkApi} from "../../js/admin-bulk-db.mjs";

const existing={id:"0072",brand:"Audi",model:"RS3",year:2023,price_myr:300000,mileage_km:25000,transmission:"Automatic",status:"reserved",features:["Roof"],images:[]};
const newRow=values=>normalizeRawRow({id:"0099",brand:"Toyota",model:"Alphard",year:"2022",price_myr:"244800",mileage_km:"24K",transmission:"Automatic",...values});
test("supplier pricing adds 2000 then rounds upward; exact selling mode",()=>{
  assert.equal(sellingPrice(244800),247000);assert.equal(sellingPrice(250000),252000);assert.equal(sellingPrice(250000.01),253000);assert.equal(sellingPrice(244800,"final"),244800);assert.equal(sellingPrice(100000000),null);
});
test("CSV and TSV parse quoted features, preserve leading zeroes, and preserve original ID",()=>{
  const rows=tableToRows(parseDelimited('Chassis No,Model,Year,Price (RM),Specifications\n0072,Audi RS3,2023,"RM 313,800.00","GRADE 5A, MILEAGE 25K KM"'));
  assert.equal(rows[0].values.id,"0072");assert.equal(rows[0].values.mileage_km,"25K");
  const [p]=buildPlan(rows,[existing]);assert.equal(p.action,"price");assert.deepEqual(p.record,{id:"0072",price_myr:316000});
  assert.equal(tableToRows(parseDelimited("id\tprice\n0072\t313800"))[0].values.id,"0072");
});
test("new records require real fields; duplicate normalized ID rows blocked",()=>{
  const [p]=buildPlan([newRow()],[]);assert.equal(p.action,"new");assert.equal(p.record.mileage_km,24000);
  assert.equal(buildPlan([newRow({transmission:""})],[])[0].action,"error");
  const duplicate=buildPlan([newRow({id:"ABc"}),newRow({id:" abc "})],[]);
  assert.ok(duplicate.every(p=>p.action==="error"));
});
test("same ID only changes price; existing non-price information stays intact",()=>{
  const [p]=buildPlan([newRow({id:" 0072 ",brand:"Different"})],[existing]);
  assert.deepEqual(p.record,{id:"0072",price_myr:247000});assert.ok(p.warnings.length);
  assert.equal(buildPlan([newRow({id:"0072",price_myr:"300000"})],[existing],"final")[0].action,"unchanged");
});
test("photos group exact ID and numeric sort; no partial matches; conflicting names blocked",()=>{
  const files=["photos/0072/10.jpg","photos/0072/2.jpg","photos/72/1.png","other/0099__01.jpg","photos/0072/0099__02.jpg"].map(path=>({path,blob:{}}));
  const r=groupPhotos(files,[existing],buildPlan([newRow()],[]));
  assert.deepEqual(r.groups[0].files.map(f=>f.name),["2.jpg","10.jpg"]);
  assert.equal(r.groups[1].exists,false);assert.equal(r.unmatched.length,2);
});
test("photo ZIP limits and unsafe matching; export formats",async()=>{
  const zip=zipSync({"0072/01.jpg":strToU8("fake"),"ignore.txt":strToU8("ignore")});
  const files=await readPhotoZip(new Blob([zip]));assert.equal(files[0].path,"0072/01.jpg");
  await assert.rejects(()=>readPhotoZip(new Blob([zipSync({"../0072/01.jpg":strToU8("fake")})])),/Unsafe/);
  assert.ok(exportCsv([{...existing,brand:"=1+1"}]).includes("'=1+1"));
  assert.ok(exportXlsx([existing]).byteLength>100);
  assert.equal(calculateBulkPrice(2000,"subtract",3000),null);assert.equal(calculateBulkPrice(2000,"add",500),2500);
});
function mockApi(){
  const calls=[];
  const db={from(table){return {insert(record){calls.push({table,record});return {select:async()=>({data:[{id:record.id}],error:null})};},update(record){calls.push({table,record});const chain={eq(field,value){calls.push({field,value});return chain;},select:async()=>({data:[{id:"0072",...record}],error:null})};return chain;}};}};
  const ns={supabaseClient:{schema:()=>db,storage:{from:()=>({})}},adminAuthReady:Promise.resolve({authorized:true}),adminAuth:{verifyCurrentAdmin:async()=>({authorized:true})}};
  return {api:createBulkApi(ns),ns,calls};
}
test("bulk DB writes only an explicit price for existing IDs, inserts new IDs without upsert",async()=>{
  const {api,calls}=mockApi();const items=buildPlan([newRow({id:"0072"}),newRow()],[existing]);
  const result=await api.run(items,api.importVehicle);
  assert.ok(result.every(r=>r.ok));assert.deepEqual(calls[0],{table:"vehicles",record:{price_myr:247000}});
  assert.deepEqual(calls[1],{field:"id",value:"0072"});assert.deepEqual(calls[2],{field:"price_myr",value:300000});
  assert.equal(calls[3].record.id,"0099");
});
test("authorization denied prevents all writes",async()=>{
  const {api,ns,calls}=mockApi();ns.adminAuth.verifyCurrentAdmin=async()=>({authorized:false});
  await assert.rejects(()=>api.run(buildPlan([newRow()],[]),api.importVehicle),/authorization/);assert.equal(calls.length,0);
});
