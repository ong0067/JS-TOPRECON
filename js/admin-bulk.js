(() => {
  "use strict";
  import("./admin-bulk-ui.mjs").then(m=>m.initialize()).catch(error=>{
    console.error("[JSToprecon] Bulk workspace could not start.", error);
    const notice=document.getElementById("bulk-feedback");
    if(notice){notice.textContent="Bulk workspace could not load. Refresh and try again.";notice.classList.add("is-error");}
  });
})();
