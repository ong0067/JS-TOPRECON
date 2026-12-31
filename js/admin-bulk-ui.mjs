import { FIELDS, MAX_ROWS, MAX_PHOTOS, normalizeId, normalizeRawRow, buildPlan, groupPhotos, parsePrice, calculateBulkPrice, csvEscape } from "./admin-bulk-core.mjs";
import { readVehicleFile, readPastedList, readPhotoZip, readPhotoFolder, exportCsv, exportXlsx, downloadFile } from "./admin-bulk-files.mjs";
import { createBulkApi } from "./admin-bulk-db.mjs";

export async function initialize(namespace=window.JSToprecon){
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
  const cell=(row,text,cls)=>{const td=el("td",text,cls);row.append(td);return td;};
  const button=(label,handler,cls="button button--secondary")=>{const node=el("button",label,cls);node.type="button";node.addEventListener("click",handler);return node;};
  const chip=(label,cls)=>el("span",label,"bulk-chip "+cls);
  const amount=n=>Number(n).toLocaleString("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2});
  const empty=(body,count,text)=>{const row=el("tr"),td=cell(row,text,"wrap");td.colSpan=count;body.append(row);};
  const api=createBulkApi(namespace);
  let inventory=[],rows=[],photos=[],selected=new Set(),plan=[],groups=[],results=[],change=null,busy=false,ready=false,objectUrls=[];
  const feedback=(text,error=false)=>{$("bulk-feedback").textContent=text;$("bulk-feedback").classList.toggle("is-error",error);};
  const currentSelection=()=>inventory.filter(v=>selected.has(v.id));
  const filteredInventory=()=>{const query=normalizeId($("bulk-search").value),status=$("bulk-status-filter").value;return inventory.filter(v=>(!status||v.status===status)&&normalizeId([v.id,v.brand,v.model].join(" ")).includes(query));};
  const actionable=()=>plan.filter(p=>p.action==="new"||p.action==="price");
  const matchedPhotos=()=>groups.filter(g=>g.exists&&!g.error);
  function updateControls(){
    document.querySelectorAll(".bulk-workspace button,.bulk-workspace input,.bulk-workspace select,.bulk-workspace textarea").forEach(n=>{n.disabled=busy;});
    const disable=(id,condition)=>$(id).disabled=busy||condition;
    disable("bulk-add-row",rows.length>=MAX_ROWS);disable("bulk-clear-list",!rows.length);
    disable("bulk-save-vehicles",!ready||!actionable().length);
    disable("bulk-save-photos",!ready||!matchedPhotos().length);disable("bulk-clear-photos",!photos.length);
    disable("bulk-select-filtered",!ready||!filteredInventory().length);disable("bulk-deselect",!selected.size);
    for(const id of ["bulk-delete","bulk-preview-prices","bulk-preview-status"])disable(id,!ready||!selected.size);
    for(const id of ["bulk-export-csv","bulk-export-xlsx"])disable(id,!ready||!inventory.length);
    disable("bulk-apply-change",!ready||!change?.items.length||change?.invalid);
    disable("bulk-download-report",!results.length);
  }
  function setBusy(value){busy=value;updateControls();}
  function clearChange(){change=null;$("bulk-change-preview").hidden=true;$("bulk-apply-change").textContent="Apply Changes";$("bulk-apply-change").classList.remove("bulk-delete");updateControls();}
  function renderPlanStatus(){
    plan=buildPlan(rows,inventory,$("bulk-price-mode").value);
    const counts={new:0,price:0,unchanged:0,error:0};
    for(const p of plan){
      counts[p.action]++;
      const tr=$("bulk-preview-body").children[p.index];
      if(!tr)continue;
      tr.classList.toggle("bulk-error-row",p.action==="error");
      const status=tr.children[0],final=tr.children[6];status.replaceChildren();
      const names={new:"New",price:"Price only",unchanged:"Unchanged",error:"Needs review"};
      status.append(chip(names[p.action],p.action==="error"?"bad":p.action==="unchanged"?"neutral":"good"));
      if(p.existing)status.append(el("p","Existing: RM "+amount(p.existing.price_myr),"bulk-reason"));
      for(const message of [...p.errors,...p.warnings])status.append(el("p",message,"bulk-reason"));
      if(p.source)status.append(el("p",p.source,"bulk-reason"));
      final.textContent=p.price===null?"—":amount(p.price);
    }
    for(const key of Object.keys(counts))$("bulk-"+key).textContent=counts[key];
    $("bulk-import-summary").textContent=rows.length?rows.length+" rows · "+actionable().length+" ready · "+counts.error+" need review. Unlisted vehicles remain unchanged.":"No rows staged.";
    $("bulk-save-vehicles").textContent="Import "+actionable().length+" Valid Rows";
    updateControls();
  }
  function renderRows(){
    const body=$("bulk-preview-body");body.replaceChildren();
    if(!rows.length)empty(body,12,"Upload a list or add a row to begin.");
    rows.forEach((row,index)=>{
      const tr=el("tr");cell(tr,"");const mapping=["id","brand","model","year","price_myr","final","mileage_km","transmission","status","features"];
      for(const field of mapping){
        const td=cell(tr,"");if(field==="final")continue;
        const input=el(field==="features"?"textarea":"input");input.className="form-control"+(["id","model","brand"].includes(field)?" bulk-wide":"");
        input.value=row.values[field]??"";input.setAttribute("aria-label",field+" row "+(index+1));
        if(field==="transmission")input.placeholder="Automatic / Manual";
        if(field==="status")input.placeholder="available";
        if(["price_myr","mileage_km","year"].includes(field))input.inputMode="decimal";
        input.addEventListener("input",()=>{row.values[field]=input.value;renderPlanStatus();});
        input.addEventListener("change",()=>renderPhotos());
        td.append(input);
      }
      cell(tr,"").append(button("Remove",()=>{rows.splice(index,1);renderRows();renderPhotos();}));
      body.append(tr);
    });
    renderPlanStatus();
  }
  function revokePhotos(){for(const url of objectUrls)URL.revokeObjectURL(url);objectUrls=[];}
  function renderPhotos(){
    revokePhotos();
    const matched=groupPhotos(photos,inventory,plan);groups=matched.groups.map(g=>({...g,imageRows:inventory.find(v=>v.id===g.id)?.imageRows||[]}));
    const body=$("bulk-photo-body");body.replaceChildren();
    if(!groups.length)empty(body,6,photos.length?"No exact matches. Check the unmatched photo list.":"Choose a ZIP, folder or photo files.");
    for(const g of groups){
      const tr=el("tr");cell(tr,g.id);
      const thumb=el("img");thumb.className="bulk-photo-thumb";thumb.alt="First "+g.id+" photo";thumb.loading="lazy";
      const url=URL.createObjectURL(g.files[0].blob);objectUrls.push(url);thumb.src=url;
      thumb.addEventListener("error",()=>{thumb.alt="Unreadable photo";});
      cell(tr,"").append(thumb);
      const names=cell(tr,g.files.length+" photo(s)","wrap");names.append(el("p",g.files.map(f=>f.name).join(", "),"bulk-reason"));
      cell(tr,g.images.length+" → "+(g.images.length+g.files.length));
      const status=cell(tr,"","wrap");status.append(chip(g.error?"Over limit":g.exists?"Ready":"Save vehicle first",g.error?"bad":g.exists?"good":"neutral"));
      status.append(el("p",g.error||(!g.exists?"Import this vehicle first.":g.images.length?"Append; keep existing main photo.":"First photo becomes main."),"bulk-reason"));
      cell(tr,"").append(button("Remove group",()=>{const paths=new Set(g.files.map(f=>f.path));photos=photos.filter(f=>!paths.has(f.path));renderPhotos();}));body.append(tr);
    }
    $("bulk-unmatched").hidden=!matched.unmatched.length;
    $("bulk-unmatched-title").textContent=matched.unmatched.length+" unmatched or duplicate files";
    $("bulk-unmatched-list").replaceChildren(...matched.unmatched.map(f=>el("li",f.path+" — "+f.reason)));
    $("bulk-photo-summary").textContent=photos.length?photos.length+" files staged · "+matchedPhotos().length+" vehicles ready · "+matched.unmatched.length+" unmatched.":"No photos staged.";
    $("bulk-save-photos").textContent="Upload Photos for "+matchedPhotos().length+" Vehicles";
    updateControls();
  }
  function renderInventory(){
    const body=$("bulk-inventory-body");body.replaceChildren();
    const filtered=filteredInventory();
    if(!filtered.length)empty(body,7,ready?"No matching vehicles.":"Live inventory not loaded.");
    for(const v of filtered){
      const tr=el("tr"),check=el("input");check.type="checkbox";check.checked=selected.has(v.id);check.setAttribute("aria-label","Select "+v.id);
      check.addEventListener("change",()=>{
        if(check.checked){if(selected.size>=MAX_ROWS){check.checked=false;feedback("Select at most 500 vehicles.",true);return;}selected.add(v.id);}
        else selected.delete(v.id);
        $("bulk-selected").textContent=selected.size+" selected · "+filtered.length+" shown";clearChange();updateControls();
      });
      cell(tr,"").append(check);cell(tr,v.id);cell(tr,v.brand+" "+v.model);cell(tr,String(v.year));cell(tr,amount(v.price_myr));cell(tr,v.status);cell(tr,String(v.images.length));body.append(tr);
    }
    $("bulk-selected").textContent=selected.size+" selected · "+filtered.length+" shown";
    updateControls();
  }
  async function refresh(){
    ready=false;updateControls();
    try{
      inventory=await api.loadInventory();ready=true;
      selected=new Set([...selected].filter(id=>inventory.some(v=>v.id===id)));
      clearChange();renderRows();renderPhotos();renderInventory();
      return true;
    }catch(error){
      inventory=[];selected.clear();clearChange();renderRows();renderPhotos();renderInventory();
      feedback("Could not load live inventory. No bulk writes are enabled. "+error.message,true);return false;
    }
  }
  function showFileNotices(notices=[],extracted=""){
    $("bulk-file-notices").replaceChildren(...notices.map(n=>el("p",n)));
    $("bulk-file-notices").hidden=!notices.length;
    $("bulk-extracted").hidden=!extracted;$("bulk-extracted-text").value=extracted;
  }
  function replaceRows(next){
    rows=next;renderRows();renderPhotos();
  }
  function mayReplace(what,count){return !count||window.confirm("Replace the "+count+" currently staged "+what+"? Unsaved changes will be discarded.");}
  async function readList(file){
    if(!file||busy||!mayReplace("rows",rows.length))return;
    setBusy(true);feedback("Reading "+file.name+" locally…");
    try{const result=await readVehicleFile(file);replaceRows(result.rows);showFileNotices(result.notices,result.extracted);feedback(result.rows.length?"List loaded: "+file.name+". Check and confirm the preview.":"No rows automatically matched. Review extracted text and add rows.",!result.rows.length);}
    catch(error){feedback(error.message,true);}finally{setBusy(false);}
  }
  function stagePhotoFiles(files){
    if(!files.length)throw Error("No JPG, PNG or WEBP photographs found.");
    if(files.length>MAX_PHOTOS)throw Error("Use up to 300 photos.");
    photos=files;renderPhotos();feedback("Photos staged locally. Check exact ID matches before uploading.");
  }
  async function readPhotos(files,zip=false){
    if(!files?.length||busy||!mayReplace("photos",photos.length))return;
    setBusy(true);feedback("Reading photographs locally…");
    try{stagePhotoFiles(zip?await readPhotoZip(files[0]):readPhotoFolder(files));}
    catch(error){feedback(error.message,true);}finally{setBusy(false);}
  }
  function showReport(report,label){
    results=report;$("bulk-report").hidden=false;$("bulk-report-body").replaceChildren();
    for(const item of report){const tr=el("tr");cell(tr,item.id);cell(tr,"").append(chip(item.ok?"Success":"Review",item.ok?"good":"bad"));cell(tr,item.detail,"wrap");$("bulk-report-body").append(tr);}
    const ok=report.filter(r=>r.ok).length;
    $("bulk-report-summary").textContent=label+": "+ok+" succeeded, "+(report.length-ok)+" need review.";
    updateControls();
  }
  async function execute(items,operation,label,after){
    if(busy||!ready||!items.length)return;
    setBusy(true);feedback(label+" — starting…");
    try {
      const report=await api.run(items,operation,(n,total)=>feedback(label+" — "+n+" / "+total));
      if(after)after(report);
      showReport(report,label);
      const refreshed=await refresh();
      if(refreshed)feedback($("bulk-report-summary").textContent+" See Operation Results below.",report.some(r=>!r.ok));
      $("bulk-report").scrollIntoView({behavior:"smooth",block:"start"});
    }catch(error){ready=false;feedback(error.message+" Refresh inventory before retrying.",true);}
    finally{setBusy(false);}
  }
  function previewChange(field){
    clearChange();
    const vehicles=currentSelection();if(!vehicles.length)return;
    const price=field==="price_myr",input=price?parsePrice($("bulk-adjust-amount").value):$("bulk-new-status").value;
    if(price&&input===null){feedback("Enter a valid RM amount.",true);return;}
    const mode=$("bulk-adjust-mode").value;
    const items=vehicles.map(v=>({id:v.id,vehicle:v,value:price?calculateBulkPrice(Number(v.price_myr),mode,input):input}));
    const invalid=items.some(x=>x.value===null);
    change={field,items,invalid};
    $("bulk-change-title").textContent=(price?"Price":"Status")+" Preview · "+items.length+" vehicles";
    const body=$("bulk-change-body");body.replaceChildren();
    for(const item of items){const tr=el("tr");cell(tr,item.id);cell(tr,item.vehicle.brand+" "+item.vehicle.model);cell(tr,price?amount(item.vehicle[field]):item.vehicle[field]);cell(tr,item.value===null?"Invalid value":price?amount(item.value):item.value);body.append(tr);}
    $("bulk-change-preview").hidden=false;updateControls();
    if(invalid)feedback("One or more prices would be negative or above the supported limit. Adjust the amount.",true);
  }
  const on=(id,event,handler)=>$(id).addEventListener(event,handler);
  on("bulk-file","change",e=>{const file=e.target.files[0];e.target.value="";readList(file);});
  on("bulk-parse","click",()=>{if(!mayReplace("rows",rows.length))return;try{replaceRows(readPastedList($("bulk-paste").value));showFileNotices();feedback("Pasted list ready for review.");}catch(error){feedback(error.message,true);}});
  on("bulk-template","click",()=>downloadFile("JS-TOPRECON-Import-Template.csv",exportCsv([]),"text/csv;charset=utf-8"));
  on("bulk-template-xlsx","click",()=>downloadFile("JS-TOPRECON-Import-Template.xlsx",exportXlsx([]),"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
  on("bulk-add-row","click",()=>{if(rows.length<MAX_ROWS){rows.push(normalizeRawRow({},"Manual entry"));renderRows();renderPhotos();}});
  on("bulk-clear-list","click",()=>{if(window.confirm("Discard the staged vehicle list? No saved vehicle will be removed.")){replaceRows([]);showFileNotices();}});
  on("bulk-price-mode","change",()=>{renderPlanStatus();renderPhotos();});
  on("bulk-save-vehicles","click",()=>{
    const items=actionable();if(!items.length||!window.confirm("Save "+items.length+" valid rows? "+items.filter(p=>p.action==="new").length+" new vehicles, "+items.filter(p=>p.action==="price").length+" price-only updates. "+plan.filter(p=>p.action==="error").length+" invalid rows will not be saved. No existing vehicle will be deleted."))return;
    execute(items,api.importVehicle,"Vehicle import",report=>{const success=new Set(report.filter(r=>r.ok).map(r=>normalizeId(r.id)));rows=rows.filter(r=>!success.has(normalizeId(r.values.id)));});
  });
  for(const id of ["bulk-photo-zip","bulk-photo-folder","bulk-photo-files"])on(id,"change",e=>{const files=[...e.target.files];e.target.value="";readPhotos(files,id==="bulk-photo-zip");});
  on("bulk-clear-photos","click",()=>{if(window.confirm("Discard staged photos? Saved galleries will not change.")){photos=[];renderPhotos();}});
  on("bulk-save-photos","click",()=>{
    const items=matchedPhotos();if(!items.length||!window.confirm("Upload "+items.reduce((n,g)=>n+g.files.length,0)+" photos to "+items.length+" matched vehicles? Existing photos will be kept. Unmatched files are skipped."))return;
    execute(items,api.uploadPhotos,"Photo upload",report=>{const ids=new Set(report.filter(r=>r.ok).map(r=>r.id));const paths=new Set(items.filter(g=>ids.has(g.id)).flatMap(g=>g.files.map(f=>f.path)));photos=photos.filter(f=>!paths.has(f.path));});
  });
  on("bulk-search","input",()=>renderInventory());on("bulk-status-filter","change",()=>renderInventory());
  on("bulk-select-filtered","click",()=>{const combined=new Set([...selected,...filteredInventory().map(v=>v.id)]);if(combined.size>MAX_ROWS){feedback("Filter to at most 500 vehicles in a batch.",true);return;}selected=combined;clearChange();renderInventory();});
  on("bulk-deselect","click",()=>{selected.clear();clearChange();renderInventory();});
  function exportData(excel){const list=selected.size?currentSelection():inventory;if(!list.length)return;const suffix=selected.size?"Selected":"All";downloadFile("JS-TOPRECON-Inventory-"+suffix+(excel?".xlsx":".csv"),excel?exportXlsx(list):exportCsv(list),excel?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"text/csv;charset=utf-8");}
  on("bulk-export-csv","click",()=>exportData(false));on("bulk-export-xlsx","click",()=>exportData(true));
  on("bulk-preview-prices","click",()=>previewChange("price_myr"));on("bulk-preview-status","click",()=>previewChange("status"));
  for(const id of ["bulk-adjust-mode","bulk-adjust-amount","bulk-new-status"])on(id,"input",()=>clearChange());
  on("bulk-cancel-change","click",()=>clearChange());
  on("bulk-apply-change","click",()=>{
    if(!change||change.invalid)return;const {items,field}=change;
    if(field==="delete"){
      const phrase="DELETE "+items.length;
      if(window.prompt("Permanently delete all "+items.length+" vehicles shown in the deletion preview and their photos? Type "+phrase+" to confirm.")!==phrase)return;
      execute(items,api.deleteVehicle,"Bulk deletion");return;
    }
    if(!window.confirm("Apply "+(field==="price_myr"?"price":"status")+" changes to "+items.length+" selected vehicles?"))return;
    execute(items,item=>api.updateField(item.vehicle,field,item.value),"Bulk update");
  });
  on("bulk-delete","click",()=>{
    clearChange();const items=currentSelection();if(!items.length)return;
    change={field:"delete",items,invalid:false};
    $("bulk-change-title").textContent="Permanent Deletion Preview · "+items.length+" vehicles";
    const body=$("bulk-change-body");body.replaceChildren();
    for(const item of items){const tr=el("tr");cell(tr,item.id);cell(tr,item.brand+" "+item.model);cell(tr,item.status+" · "+item.images.length+" photos");cell(tr,"Delete vehicle and its photos");body.append(tr);}
    $("bulk-apply-change").textContent="Confirm Deletion";$("bulk-apply-change").classList.add("bulk-delete");
    $("bulk-change-preview").hidden=false;updateControls();
    $("bulk-change-preview").scrollIntoView({behavior:"smooth",block:"nearest"});
  });
  on("bulk-download-report","click",()=>downloadFile("JS-TOPRECON-Operation-Report.csv","\uFEFFid,result,details\r\n"+results.map(r=>[r.id,r.ok?"success":"review",r.detail].map(csvEscape).join(",")).join("\r\n"),"text/csv;charset=utf-8"));
  on("bulk-refresh","click",async()=>{if(busy)return;setBusy(true);feedback("Refreshing live inventory…");if(await refresh())feedback("Live inventory loaded: "+inventory.length+" vehicles.");setBusy(false);});
  const toggle=document.querySelector("[data-sidebar-toggle]"),backdrop=document.querySelector("[data-sidebar-close]");
  const setSidebar=open=>{document.querySelector("[data-admin-sidebar]")?.classList.toggle("is-open",open);toggle?.setAttribute("aria-expanded",String(open));if(backdrop)backdrop.hidden=!open;};
  toggle?.addEventListener("click",()=>setSidebar(toggle.getAttribute("aria-expanded")!=="true"));backdrop?.addEventListener("click",()=>setSidebar(false));
  window.addEventListener("keydown",e=>{if(e.key==="Escape")setSidebar(false);});
  window.addEventListener("beforeunload",e=>{if(busy){e.preventDefault();e.returnValue="";}});
  renderRows();renderPhotos();renderInventory();setBusy(true);
  if(await refresh())feedback("Live inventory loaded: "+inventory.length+" vehicles. Upload a list to begin.");
  setBusy(false);
}
