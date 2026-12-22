const el=document.querySelector('#value');
async function sync(){try{const r=await fetch(location.pathname+'/value',{cache:'no-store'});if(!r.ok)throw Error();const {value}=await r.json();el.textContent=value;}catch{el.textContent='';}finally{setTimeout(sync,3000);}}
sync();
