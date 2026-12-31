// Pure data helpers for the protected bulk inventory workspace.
export const MAX_ROWS = 500;
export const MAX_PRICE = 100_000_000;
export const MAX_PHOTOS = 300;
export const MAX_PHOTOS_PER_VEHICLE = 10;
export const FIELDS = ["id","brand","model","year","price_myr","mileage_km","transmission","status","features"];
const aliases = {
  id: ["id","vehicle id","chassis","chassis id","chassis no","chassis number","chasis","chasis no","chasis number","stock","stock no","stock number","stock id","unit no","车架号","车架号码","编号","no chassis","nombor casis","casis"],
  brand: ["brand","make","manufacturer","品牌","jenama"],
  model: ["model","vehicle","vehicle model","car model","make model","brand model","description","车型","型号","kereta","model kereta"],
  year: ["year","year made","year of manufacture","manufacture year","年份","tahun"],
  price_myr: ["price","price myr","price rm","selling price","list price","supplier price","cost","price (rm)","rm","价钱","价格","售价","harga","harga rm"],
  mileage_km: ["mileage","mileage km","mileage (km)","odometer","km","mileagekm","里程","公里数","perbatuan"],
  transmission: ["transmission","gearbox","gear","变速箱","transmisi"],
  status: ["status","availability","库存状态","状态"],
  features: ["features","spec","specs","specification","specifications","options","details","equipment","remarks","remark","配置","规格","备注","spesifikasi"]
};
const normHeader = v => String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9\u3400-\u9fff]+/g,"");
const headerLookup = new Map(Object.entries(aliases).flatMap(([field, values]) => [field,...values].map(value=>[normHeader(value),field])));
export const normalizeId = value => String(value ?? "").trim().toLowerCase();
export const clean = value => String(value ?? "").trim();
export function headerField(value) { return headerLookup.get(normHeader(value)) || null; }

export function parseDelimited(text) {
  text = String(text).replace(/^\uFEFF/,"");
  if (text.length > 8_000_000) throw Error("Vehicle list is too large.");
  function parse(delimiter) {
    const rows=[]; let row=[], value="", quoted=false;
    for (let i=0;i<text.length;i++) {
      const c=text[i];
      if (quoted) {
        if (c==='"' && text[i+1]==='"') {value+='"';i++;}
        else if(c==='"') quoted=false; else value+=c;
      } else if (c==='"' && value==="") quoted=true;
      else if(c===delimiter){row.push(value);value="";}
      else if(c==='\n'||c==='\r'){
        if(c==='\r'&&text[i+1]==='\n')i++;
        row.push(value); if(row.some(v=>clean(v)))rows.push(row);
        row=[];value="";
      } else value+=c;
      if (rows.length>MAX_ROWS+80) throw Error("Use a maximum of 500 vehicle rows in one import.");
    }
    if(quoted)throw Error("Unclosed quoted field in CSV.");
    row.push(value);if(row.some(v=>clean(v)))rows.push(row);
    return rows;
  }
  let best=null, score=-1;
  for(const delimiter of [",","\t",";"]){
    try {
      const rows=parse(delimiter);
      const quality=Math.max(0,...rows.slice(0,20).map(r=>new Set(r.map(headerField).filter(Boolean)).size));
      if(quality>score){best=rows;score=quality;}
    }catch(error){if(!best&&delimiter===";")throw error;}
  }
  if(!best?.length)throw Error("No vehicle rows found.");
  return best;
}

const brands=["mercedes-benz","mercedes benz","land rover","range rover","rolls-royce","rolls royce","aston martin","alfa romeo","toyota","lexus","honda","audi","bmw","mercedes","porsche","mazda","nissan","volkswagen","vw","volvo","subaru","mitsubishi","suzuki","hyundai","kia","ford","mini","tesla","peugeot","bentley","maserati","ferrari","lamborghini","jeep","isuzu","daihatsu","byd","gwm","proton","perodua"];
function splitMakeModel(row){
  if(row.brand||!row.model)return;
  const lower=row.model.toLowerCase();
  const brand=brands.find(b=>lower===b||lower.startsWith(b+" "));
  if(!brand)return;
  row.brand=row.model.slice(0,brand.length).trim();
  row.model=row.model.slice(brand.length).trim();
}
export function normalizeRawRow(values, source="") {
  const row=Object.fromEntries(FIELDS.map(k=>[k,clean(values?.[k])]));
  splitMakeModel(row);
  if(!row.mileage_km && row.features) {
    const match=row.features.match(/\b(?:mileage|odo(?:meter)?)\s*[:=-]?\s*(\d[\d,.]*\s*[kK]?)(?:\s*km)?\b/i);
    if(match)row.mileage_km=clean(match[1]);
  }
  if(!row.transmission && row.features) {
    const t=row.features.match(/\b(automatic|manual|cvt|dct|dsg)\b/i);
    if(t)row.transmission=t[1];
  }
  if(!row.status)row.status="available";
  return {values:row,source};
}

export function tableToRows(matrix, source="list") {
  const header=matrix.slice(0,25).findIndex(r=>{
    const fields=r.map(headerField); return fields.includes("id")&&fields.includes("price_myr");
  });
  if(header<0)throw Error("No recognizable chassis ID and price headers. Use the CSV template or edit the extracted rows.");
  const fields=matrix[header].map(headerField);
  if(fields.filter(v=>v==="id").length!==1||fields.filter(v=>v==="price_myr").length!==1)throw Error("The list has ambiguous ID or price columns.");
  const rows=[];
  for(let i=header+1;i<matrix.length;i++){
    const cells=matrix[i];
    if(!cells.some(clean))continue;
    if(cells.map(headerField).includes("id")&&cells.map(headerField).includes("price_myr"))continue;
    const values={};
    fields.forEach((f,j)=>{if(f&&values[f]===undefined)values[f]=cells[j]??"";});
    rows.push(normalizeRawRow(values,source+" row "+(i+1)));
    if(rows.length>MAX_ROWS)throw Error("Use a maximum of 500 vehicle rows in one import.");
  }
  if(!rows.length)throw Error("The list contains no vehicle data rows.");
  return rows;
}

export function parsePrice(value) {
  const s=clean(value).replace(/^(?:RM|MYR)\s*/i,"").replace(/\s/g,"");
  if(!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(s))return null;
  const n=Number(s.replace(/,/g,""));
  return Number.isFinite(n)&&n>=0&&n<=MAX_PRICE?Math.round(n*100)/100:null;
}
export function sellingPrice(cost,mode="supplier") {
  if(cost===null)return null;
  const n=mode==="supplier"?Math.ceil((Math.round(cost*100)+200000)/100000)*1000:cost;
  return n<=MAX_PRICE?n:null;
}
export function parseMileage(value){
  const s=clean(value).replace(/(?:KM)\s*$/i,"").trim();
  if(!s)return null;
  if(!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*[kK]?$/.test(s))return null;
  const n=Number(s.replace(/[,\sKk]/g,""))*(/[kK]$/.test(s)?1000:1);
  return Number.isFinite(n)&&n>=0&&n<=5_000_000&&Number.isInteger(n)?n:null;
}
function transmission(value) {
  const s=clean(value).toLowerCase();
  if(["automatic","auto","at","a/t","cvt","dct","dsg","自动","automatik"].includes(s))return "Automatic";
  if(["manual","mt","m/t","手动"].includes(s))return "Manual";
  return "";
}
function normalizeStatus(value){
  const s=clean(value).toLowerCase();
  return ({available:"available",reserved:"reserved",sold:"sold",现货:"available",预订:"reserved",已售:"sold"})[s]||"";
}
function features(value) {
  const list=clean(value).split(/[,;\n]+/).map(clean).filter(Boolean);
  return [...new Map(list.map(x=>[x.toLowerCase(),x])).values()];
}
const validId = id => id.length>0&&id.length<=160&&!/[\u0000-\u001f\u007f]/.test(id);
export function buildPlan(rows, inventory, priceMode="supplier"){
  const live=new Map(), duplicates=new Map();
  for(const vehicle of inventory){
    const key=normalizeId(vehicle.id);if(live.has(key))throw Error("Inventory contains ambiguous chassis IDs.");
    live.set(key,vehicle);
  }
  for(const row of rows){const key=normalizeId(row.values.id);if(key)duplicates.set(key,(duplicates.get(key)||0)+1);}
  return rows.map((row,index)=>{
    const r=row.values,id=clean(r.id),key=normalizeId(id),existing=live.get(key);
    const errors=[],warnings=[];
    if(!validId(id))errors.push("Chassis ID is missing or invalid");
    if(key&&(duplicates.get(key)||0)>1)errors.push("Duplicate chassis ID in this import");
    const inputPrice=parsePrice(r.price_myr),price=sellingPrice(inputPrice,priceMode);
    if(price===null)errors.push("Enter a valid price");
    let record;
    if(existing){
      if(r.brand&&normalizeId(r.brand)!==normalizeId(existing.brand)||r.model&&normalizeId(r.model)!==normalizeId(existing.model)){
        warnings.push("Different brand/model in list; only the existing vehicle price will change.");
      }
      record={id:existing.id,price_myr:price};
    }else{
      const year=Number(clean(r.year)),mileage=parseMileage(r.mileage_km),gear=transmission(r.transmission),status=normalizeStatus(r.status);
      if(!clean(r.brand)||clean(r.brand).length>100)errors.push("Enter brand");
      if(!clean(r.model)||clean(r.model).length>160)errors.push("Enter model");
      if(!/^\d{4}$/.test(clean(r.year))||!Number.isInteger(year)||year<1886||year>new Date().getFullYear())errors.push("Enter a valid manufacturing year");
      if(mileage===null)errors.push("Enter mileage (km)");
      if(!gear)errors.push("Choose Automatic or Manual");
      if(!status)errors.push("Choose a valid status");
      const labels=features(r.features);
      if(labels.length>150||labels.some(x=>x.length>500))errors.push("Too many or oversized specifications");
      record={id,brand:clean(r.brand),model:clean(r.model),year,price_myr:price,mileage_km:mileage,transmission:gear,status,features:labels};
    }
    let action=errors.length?"error":existing?Number(existing.price_myr)===price?"unchanged":"price":"new";
    return {index,source:row.source,action,errors,warnings,inputPrice,price,existing,record};
  });
}

// Strict file path matching: immediately containing folder = exact chassis ID,
// or flat files named <chassis>__01.jpg. Never infer from a partial ID.
const photoType=/\.(?:jpe?g|png|webp)$/i;
export function photoIdentity(path){
  const parts=String(path).split(/[\/\\]/);
  if(parts.some(x=>!x||x==="."||x===".."||/[\u0000-\u001f\u007f]/.test(x)))return null;
  const name=parts.pop();
  if(!photoType.test(name)||name.startsWith("."))return null;
  const match=name.match(/^(.+)__(.+)\.(?:jpg|jpeg|png|webp)$/i);
  if(parts.length){
    if(parts.some(v=>v==="__MACOSX"||v.startsWith(".")))return null;
    return {id:clean(parts.at(-1)),name,explicitId:match?clean(match[1]):null};
  }
  return match?{id:clean(match[1]),name}:null;
}
export function groupPhotos(files,inventory,plannedRows=[]){
  const known=new Map(inventory.map(v=>[normalizeId(v.id),{id:v.id,exists:true,images:v.images||[]}]));
  for(const row of plannedRows)if(row.action==="new"&&!known.has(normalizeId(row.record.id)))known.set(normalizeId(row.record.id),{id:row.record.id,exists:false,images:[]});
  const groups=new Map(),unmatched=[],seen=new Set();
  for(const file of files){
    const ident=photoIdentity(file.path);
    let key=ident?normalizeId(ident.id):"";
    if(ident?.explicitId){
      const explicitKey=normalizeId(ident.explicitId);
      if(known.has(key)&&known.has(explicitKey)&&key!==explicitKey){unmatched.push({path:file.path,reason:"Folder and filename identify different vehicles"});continue;}
      if(!known.has(key))key=explicitKey;
    }
    const target=known.get(key);
    if(!target){unmatched.push({path:file.path,reason:ident?"No exact chassis ID match":"Use an ID folder or ID__01.jpg"});continue;}
    const unique=key+"\0"+ident.name.toLowerCase();
    if(seen.has(unique)){unmatched.push({path:file.path,reason:"Duplicate photo filename for this ID"});continue;}
    seen.add(unique);
    if(!groups.has(key))groups.set(key,{...target,key,files:[]});
    groups.get(key).files.push({...file,name:ident.name});
  }
  const sorted=[...groups.values()];
  for(const g of sorted){
    g.files.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:"base"}));
    g.error=g.files.length+g.images.length>MAX_PHOTOS_PER_VEHICLE?"Maximum 10 total photos per vehicle":null;
  }
  return {groups:sorted,unmatched};
}

export function calculateBulkPrice(old,mode,amount) {
  const value=mode==="set"?amount:mode==="add"?old+amount:mode==="subtract"?old-amount:NaN;
  return Number.isFinite(value)&&value>=0&&value<=MAX_PRICE?Math.round(value*100)/100:null;
}
export function csvEscape(value) {
  let s=String(value??"");
  // Excel formulas must not execute on an exported inventory cell.
  if(/^[\t\r\n ]*[=+\-@]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
}
export function exportCsv(inventory) {
  return "\uFEFF"+[FIELDS.join(","),...inventory.map(v=>FIELDS.map(f=>csvEscape(f==="features"?(v.features||[]).join("; "):v[f])).join(","))].join("\r\n")+"\r\n";
}
