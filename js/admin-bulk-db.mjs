import { normalizeId, MAX_PHOTOS_PER_VEHICLE } from "./admin-bulk-core.mjs";
import { compressPhoto } from "./admin-bulk-files.mjs";
const vehicleFields="id,brand,model,year,price_myr,mileage_km,transmission,status,features";
const imageFields="vehicle_id,storage_path,display_order,is_main";
const message = e => e?.message || String(e);
function checked(result,description){
  if(result.error)throw Error(description+": "+message(result.error));
  if(!Array.isArray(result.data))throw Error(description+": response could not be verified. Refresh before retrying.");
  return result.data;
}
const folder = id => [...new TextEncoder().encode(id)].map(b=>b.toString(16).padStart(2,"0")).join("");
const imageSignature = rows => JSON.stringify(rows.map(r=>[r.storage_path,r.display_order,r.is_main]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
export function createBulkApi(namespace, encodePhoto=compressPhoto){
  const client=namespace.supabaseClient;
  if(!client)throw Error("Supabase client is unavailable.");
  const db=client.schema("public");
  const bucket=client.storage.from(namespace.supabaseConfig?.vehicleImageBucket||"vehicle-images");
  async function authorize(){
    const ready=await namespace.adminAuthReady;
    if(!ready?.authorized || !(await namespace.adminAuth.verifyCurrentAdmin())?.authorized){
      const e=Error("Admin authorization failed. Sign in again.");e.authorization=true;throw e;
    }
  }
  async function paged(query,desc){
    const data=[];
    for(let offset=0;offset<100_000;offset+=1000){
      const rows=checked(await query().range(offset,offset+999),desc);
      data.push(...rows);
      if(rows.length<1000)return data;
    }
    throw Error("Inventory is too large to safely load.");
  }
  async function loadInventory(){
    await authorize();
    const [vehicles,images]=await Promise.all([
      paged(()=>db.from("vehicles").select(vehicleFields).order("id"),"Could not load vehicles"),
      paged(()=>db.from("vehicle_images").select(imageFields).order("vehicle_id").order("storage_path"),"Could not load image metadata")
    ]);
    const records=new Map();
    for(const v of vehicles){
      if(!v.id||records.has(normalizeId(v.id)))throw Error("Ambiguous vehicle IDs. Bulk operations disabled.");
      records.set(normalizeId(v.id),{...v,features:Array.isArray(v.features)?v.features:[],images:[],imageRows:[]});
    }
    for(const row of images){
      const vehicle=records.get(normalizeId(row.vehicle_id));
      if(!vehicle||vehicle.id!==row.vehicle_id)throw Error("Inventory image records changed during loading. Refresh inventory.");
      vehicle.images.push(row.storage_path);vehicle.imageRows.push(row);
    }
    return [...records.values()];
  }
  async function getImages(id){
    return paged(()=>db.from("vehicle_images").select(imageFields).eq("vehicle_id",id).order("storage_path"),"Could not verify gallery");
  }
  async function updateField(vehicle,field,value){
    if(!["price_myr","status"].includes(field))throw Error("Unsupported bulk update.");
    if(vehicle[field]===value||field==="price_myr"&&Number(vehicle[field])===value)return "Unchanged";
    const rows=checked(await db.from("vehicles").update({[field]:value}).eq("id",vehicle.id).eq(field,vehicle[field]).select("id,"+field),"Update failed");
    if(rows.length!==1||rows[0].id!==vehicle.id||(field==="price_myr"?Number(rows[0][field])!==value:rows[0][field]!==value))throw Error("Vehicle changed, or update could not be verified. Refresh before retrying.");
    return "Updated "+(field==="price_myr"?"price":"status");
  }
  async function importVehicle(plan){
    if(plan.action==="price")return updateField(plan.existing,"price_myr",plan.price);
    if(plan.action!=="new")throw Error("This row is not eligible for import.");
    // INSERT only: a duplicate or conflicting concurrent insert must never overwrite a vehicle.
    const rows=checked(await db.from("vehicles").insert(plan.record).select("id"),"New vehicle insert failed");
    if(rows.length!==1||rows[0].id!==plan.record.id)throw Error("Insert could not be verified. Refresh before retrying.");
    return "Added vehicle";
  }
  async function uploadPhotos(group){
    const id=group.id;
    const vehicles=checked(await db.from("vehicles").select("id").eq("id",id),"Vehicle lookup failed");
    if(vehicles.length!==1||vehicles[0].id!==id)throw Error("Exact vehicle ID no longer exists.");
    const before=await getImages(id);
    if(imageSignature(before)!==imageSignature(group.imageRows||[]))throw Error("Gallery changed since preview. Refresh and recheck.");
    if(before.length+group.files.length>MAX_PHOTOS_PER_VEHICLE)throw Error("Maximum 10 photos total.");
    if(before.some(r=>!namespace.vehicleDeletion.isVehicleStoragePath(id,r.storage_path)))throw Error("Existing gallery contains an invalid path. Nothing uploaded.");
    const maxOrder=Math.max(-1,...before.map(r=>Number(r.display_order)).filter(Number.isFinite));
    const hasMain=before.some(r=>r.is_main);
    if(!hasMain&&before.length)throw Error("Existing gallery has no main image. Fix it in Edit Vehicle before adding photographs.");
    const staged=[], uploaded=[];
    // Validate and compress all images for this vehicle before any writes.
    for(const f of group.files){
      const blob=await encodePhoto(f.blob);
      const ext=blob.type==="image/webp"?"webp":blob.type==="image/png"?"png":"jpg";
      const path="vehicles/"+folder(id)+"/"+crypto.randomUUID()+"."+ext;
      staged.push({blob,path});
    }
    try {
      for(const file of staged){
        uploaded.push(file.path); // Include ambiguous uploads so recovery checks them too.
        const {data,error}=await bucket.upload(file.path,file.blob,{contentType:file.blob.type,upsert:false,cacheControl:"3600"});
        if(error||data?.path!==file.path)throw Error("Image upload failed or could not be verified: "+message(error||"unexpected upload response"));
      }
      if(imageSignature(await getImages(id))!==imageSignature(before))throw Error("Gallery changed during upload.");
      const metadata=staged.map((file,index)=>({vehicle_id:id,storage_path:file.path,display_order:maxOrder+index+1,is_main:!hasMain&&index===0}));
      const result=await db.from("vehicle_images").insert(metadata).select("vehicle_id,storage_path");
      const rows=checked(result,"Gallery metadata insert failed");
      if(rows.length!==metadata.length||metadata.some(r=>!rows.some(x=>x.vehicle_id===id&&x.storage_path===r.storage_path)))throw Error("Gallery metadata response was incomplete.");
      return "Uploaded "+staged.length+" photos";
    }catch(error){
      // A request may have committed despite a network failure. Only remove freshly
      // uploaded paths after proving they are not present in live gallery metadata.
      try{
        const live=await getImages(id);
        const referenced=new Set(live.map(r=>r.storage_path));
        if(staged.every(f=>referenced.has(f.path)))return "Uploaded "+staged.length+" photos (verified after interrupted response)";
        const unused=uploaded.filter(path=>!referenced.has(path));
        const retained=[];
        for(const path of unused){
          const result=await bucket.remove([path]);
          const exists=await bucket.exists(path);
          if(result.error||!namespace.isStorageObjectConfirmedAbsent?.(exists))retained.push(path);
        }
        if(referenced.size&&uploaded.some(path=>referenced.has(path)))throw Error("Some new images are referenced. Review gallery before retrying.");
        if(retained.length)throw Error("Unverified cleanup paths: "+retained.join(", "));
      }catch(cleanup){throw Error(message(error)+"; review gallery/Storage before retrying: "+message(cleanup));}
      throw error;
    }
  }
  async function deleteVehicle(vehicle){
    const result=await namespace.vehicleDeletion.deleteVehicleFromSupabase(vehicle);
    if(result.status!=="deleted")throw Error("Vehicle was not found. Refresh inventory.");
    return "Deleted vehicle and "+result.removedStoragePaths.length+" images";
  }
  async function run(items,operation,onProgress=()=>{}){
    await authorize();
    const results=[];
    for(let index=0;index<items.length;index++){
      const item=items[index], id=item.record?.id??item.id;
      let result;
      try{
        if(index>0)await authorize();
        result={id,ok:true,detail:await operation(item)};
      }catch(error){
        result={id,ok:false,detail:message(error)};
        if(error.removedStoragePaths?.length)result.detail+="; removed paths: "+error.removedStoragePaths.join(", ");
        if(error.authorization){
          results.push(result);
          for(const skipped of items.slice(index+1))results.push({id:skipped.record?.id??skipped.id,ok:false,detail:"Not attempted: authorization stopped."});
          onProgress(items.length,items.length,results);break;
        }
      }
      results.push(result);onProgress(index+1,items.length,results);
    }
    return results;
  }
  return {loadInventory,importVehicle,updateField,uploadPhotos,deleteVehicle,run};
}
