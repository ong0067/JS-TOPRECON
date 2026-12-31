import { unzipSync, zipSync, strToU8, strFromU8 } from "./vendor/bulk/fflate.mjs";
import { FIELDS, MAX_ROWS, MAX_PHOTOS, parseDelimited, tableToRows, headerField, exportCsv, clean } from "./admin-bulk-core.mjs";

const MiB = 1024 * 1024;
const imageExt = /\.(jpg|jpeg|png|webp)$/i;
const safePath = path => !path.startsWith("/") && !path.includes("\\") && !/^[A-Za-z]:/.test(path) &&
  !path.split("/").some(s => !s || s === "." || s === ".." || /[\x00-\x1f]/.test(s));

async function boundedZip(file, {input, total, count, item, accept}) {
  if (file.size > input * MiB) throw Error("Archive exceeds the " + input + " MB limit.");
  let size = 0, entries = 0;
  const names = new Set();
  return unzipSync(new Uint8Array(await file.arrayBuffer()), { filter(info) {
    if (info.name.endsWith("/") || !accept(info.name)) return false;
    if (!safePath(info.name) || names.has(info.name)) throw Error("Unsafe or duplicate archive path.");
    names.add(info.name);
    size += info.originalSize;
    if (++entries > count || info.originalSize > item * MiB || size > total * MiB) throw Error("Archive exceeds extracted file limits. Split into smaller batches.");
    return true;
  }});
}
function xml(bytes) {
  if (!bytes) throw Error("Spreadsheet is missing a required XML file.");
  const source = strFromU8(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error("Unsupported spreadsheet XML.");
  const doc = new DOMParser().parseFromString(source, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw Error("Spreadsheet XML could not be read.");
  return doc;
}
const tags = (node, name) => [...node.getElementsByTagNameNS("*", name)];
const firstText = (node, name) => tags(node, name)[0]?.textContent ?? "";
const colNumber = ref => [...ref].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
async function readXlsx(file) {
  const archive = await boundedZip(file, {input:15,total:60,count:500,item:30,accept:n=>n.startsWith("xl/") && /\.(xml|rels)$/.test(n)});
  const workbook = xml(archive["xl/workbook.xml"]);
  const sheet = tags(workbook,"sheet").find(s=>!["hidden","veryHidden"].includes(s.getAttribute("state")));
  if (!sheet) throw Error("No visible Excel worksheet found.");
  const relationship = sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id") || sheet.getAttribute("r:id");
  const rels = xml(archive["xl/_rels/workbook.xml.rels"]);
  const relation = tags(rels,"Relationship").find(r=>r.getAttribute("Id")===relationship);
  if (!relation || relation.getAttribute("TargetMode")==="External") throw Error("Worksheet reference is unavailable.");
  const target = relation.getAttribute("Target") || "";
  const path = target.startsWith("/") ? target.slice(1) : "xl/"+target;
  if (!safePath(path) || !path.startsWith("xl/worksheets/")) throw Error("Unsupported worksheet path.");
  const doc = xml(archive[path]);
  const shared = archive["xl/sharedStrings.xml"] ? tags(xml(archive["xl/sharedStrings.xml"]),"si").map(si=>tags(si,"t").map(t=>t.textContent).join("")) : [];
  const styles = archive["xl/styles.xml"] ? xml(archive["xl/styles.xml"]) : null;
  const formats = new Map(styles ? tags(styles,"numFmt").map(e=>[e.getAttribute("numFmtId"),e.getAttribute("formatCode")]) : []);
  const xfs = styles ? tags(styles,"cellXfs").flatMap(n=>Array.from(n.children).filter(e=>e.localName==="xf")) : [];
  const matrix=[]; let formula=false, numericIds=false;
  for (const row of tags(doc,"row")) {
    const cells=[];
    for (const cell of tags(row,"c")) {
      const ref=(cell.getAttribute("r")||"").match(/^([A-Z]{1,3})\d+$/);
      const index=ref?colNumber(ref[1]):cells.length;
      if(index<0||index>=100)continue;
      const type=cell.getAttribute("t"), raw=firstText(cell,"v");
      if(tags(cell,"f").length)formula=true;
      let value=type==="s"?shared[Number(raw)]??"":type==="inlineStr"?tags(cell,"t").map(t=>t.textContent).join(""):raw;
      if(!type||type==="n"){
        const mask=formats.get(xfs[Number(cell.getAttribute("s")||"0")]?.getAttribute("numFmtId"));
        if(/^0{2,30}$/.test(mask||"")&&/^\d+$/.test(value))value=value.padStart(mask.length,"0");
      }
      cells[index]=value;
    }
    if(!cells.some(clean))continue;
    const padded=Array.from({length:cells.length},(_,i)=>cells[i]??"");
    matrix.push(padded);
    if(matrix.length>MAX_ROWS+80)throw Error("Use a maximum of 500 vehicle rows per worksheet.");
  }
  const header=matrix.find(r=>r.map(headerField).includes("id")&&r.map(headerField).includes("price_myr"));
  if(header) {
    // Numeric Excel IDs may have lost significant leading zeroes before import.
    const idCol=header.map(headerField).indexOf("id");
    numericIds=matrix.slice(matrix.indexOf(header)+1).some(r=>/^\d+$/.test(r[idCol]||""));
  }
  const notices=["Read first visible worksheet: "+sheet.getAttribute("name")+". Check all chassis IDs before saving."];
  if(numericIds)notices.push("Numeric-looking chassis IDs: verify leading zeroes against your supplier list. Store IDs as text in Excel.");
  if(formula)notices.push("Excel formulas are not executed. Only cached values can be read.");
  return {rows:tableToRows(matrix,file.name),notices};
}
async function readPdf(file) {
  if(file.size>25*MiB)throw Error("PDF exceeds 25 MB.");
  const pdfjs=await import("./vendor/bulk/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc=new URL("./vendor/bulk/pdf.worker.min.mjs",import.meta.url).href;
  const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),disableFontFace:true,useSystemFonts:false,useWasm:false,isEvalSupported:false,enableXfa:false,stopAtErrors:true});
  const pdf=await task.promise;
  const matrix=[],textLines=[]; let columns=null;
  try {
    if(pdf.numPages>60)throw Error("Use a PDF with at most 60 pages per batch.");
    for(let pageNo=1;pageNo<=pdf.numPages;pageNo++){
      const page=await pdf.getPage(pageNo), content=await page.getTextContent(), lines=[];
      for(const item of content.items){
        if(!item.str?.trim()||!item.transform)continue;
        const x=item.transform[4],y=item.transform[5], width=item.width||0;
        let line=lines.find(l=>Math.abs(l.y-y)<3);
        if(!line){line={y,items:[]};lines.push(line);}
        line.items.push({x,width,text:item.str.trim()});
      }
      lines.sort((a,b)=>b.y-a.y);
      for(const line of lines){
        line.items.sort((a,b)=>a.x-b.x);
        const cells=[];
        for(const part of line.items){
          const last=cells.at(-1);
          if(last&&part.x-last.end<8){last.text+=" "+part.text;last.end=part.x+part.width;}
          else cells.push({x:part.x,end:part.x+part.width,text:part.text});
        }
        textLines.push(cells.map(c=>c.text).join("\t"));
        const fields=cells.map(c=>headerField(c.text));
        if(fields.includes("id")&&fields.includes("price_myr")){
          columns=cells;
          if(!matrix.length)matrix.push(cells.map(c=>c.text));
          continue;
        }
        if(!columns)continue;
        const row=columns.map(()=>"");
        for(const cell of cells){
          let i=columns.findLastIndex(col=>cell.x>=col.x-10);
          if(i<0)i=0;
          row[i]+=(row[i]?" ":"")+cell.text;
        }
        if(row.some(clean))matrix.push(row);
        if(matrix.length>MAX_ROWS+80)throw Error("Too many PDF rows; split the file.");
      }
      page.cleanup();
    }
    const extracted=textLines.join("\n");
    if(!extracted.trim())return {rows:[],extracted,notices:["No selectable text found. Scanned PDFs need OCR or an Excel/CSV source."]};
    const notices=["PDF extraction is best-effort. Check each chassis, price, model and row before confirming. Wrapped rows may need manual correction."];
    try{return {rows:tableToRows(matrix,file.name),extracted,notices};}
    catch{return {rows:[],extracted,notices:[...notices,"No reliable table header detected. Copy the extracted text into the template or add/edit rows manually."]};}
  }finally{await task.destroy();}
}
export async function readVehicleFile(file) {
  const ext=file.name.split(".").at(-1).toLowerCase();
  if(ext==="xlsx")return readXlsx(file);
  if(ext==="pdf")return readPdf(file);
  if(!["csv","tsv","txt"].includes(ext))throw Error("Use CSV, TSV, XLSX or text-based PDF. Convert old .xls files to .xlsx.");
  if(file.size>8*MiB)throw Error("List exceeds 8 MB.");
  return {rows:tableToRows(parseDelimited(await file.text()),file.name),notices:[]};
}
export function readPastedList(text){return tableToRows(parseDelimited(text),"Pasted list");}
export async function readPhotoZip(file){
  const archive=await boundedZip(file,{input:100,total:250,count:MAX_PHOTOS,item:25,accept:n=>imageExt.test(n)&&!n.startsWith("__MACOSX/")});
  return Object.entries(archive).map(([path,bytes])=>({path,blob:new Blob([bytes],{type: "image/"+(/\.png$/i.test(path)?"png":/\.webp$/i.test(path)?"webp":"jpeg")})}));
}
export function readPhotoFolder(files){
  const valid=[...files].filter(f=>imageExt.test(f.name));
  if(valid.length>MAX_PHOTOS||valid.some(f=>f.size>25*MiB)||valid.reduce((a,f)=>a+f.size,0)>250*MiB)throw Error("Maximum 300 photos, 25 MB each and 250 MB per batch.");
  return valid.map(blob=>({path:blob.webkitRelativePath||blob.name,blob}));
}
export async function compressPhoto(blob){
  let bitmap;
  try {
    bitmap=await createImageBitmap(blob);
    if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>80_000_000)throw Error("Image dimensions exceed supported limits.");
    const scale=Math.min(1,1920/Math.max(bitmap.width,bitmap.height)), canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext("2d",{alpha:false});context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const encoded=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",.84));
    if(!encoded||encoded.size>10*MiB)throw Error("Compressed image is invalid or exceeds 10 MB.");
    if(!["image/webp","image/png","image/jpeg"].includes(encoded.type))throw Error("Unsupported compressed image type.");
    return encoded;
  }finally{bitmap?.close();}
}

const escapeXml = value => String(value??"").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
export function exportXlsx(inventory){
  const matrix=[FIELDS,...inventory.map(v=>FIELDS.map(f=>f==="features"?(v.features||[]).join("; "):v[f]))];
  const rows=matrix.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((value,j)=>'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+escapeXml(value)+'</t></is></c>').join("")+'</row>').join("");
  const ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main", rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships", pkg="http://schemas.openxmlformats.org/package/2006/relationships";
  const files={
    "[Content_Types].xml":'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    "_rels/.rels":'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml":'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="Inventory" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels":'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml":'<worksheet xmlns="'+ns+'"><sheetData>'+rows+'</sheetData></worksheet>'
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+v)])));
}
export function downloadFile(name,data,type){
  const url=URL.createObjectURL(new Blob([data],{type}));
  const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export {exportCsv};
