(function(){
  const CAT=[
    ['Magnesium Glycinate','minerals','Magnesium',['Thorne','NOW','Pure Encapsulations','Doctor\'s Best']],
    ['Magnesium Citrate','minerals','Magnesium',['NOW','Natural Vitality']],
    ['Magnesium L-Threonate','minerals','Magnesium',['Life Extension','Momentous']],
    ['Magnesium Oxide','minerals','Magnesium',['Nature Made']],
    ['Magnesium Malate','minerals','Magnesium',['Source Naturals']],
    ['Magnesium Taurate','minerals','Magnesium',['Cardiovascular Research']],
    ['ZMA (Zinc Magnesium)','minerals','Zinc',['NOW']],
    ['Zinc Picolinate','minerals','Zinc',['Thorne','NOW']],
    ['Iron Bisglycinate','minerals','Iron',['Thorne']],
    ['Calcium Citrate','minerals','Calcium',['Citracal']],
    ['Vitamin D3','vitamins','Vitamin D',['Nature Made','Thorne','NOW','Sports Research','Carlson']],
    ['Vitamin D3 + K2','vitamins','Vitamin D',['Sports Research','Thorne']],
    ['Vitamin C','vitamins','Vitamin C',['Nature Made','NOW','Thorne']],
    ['B Complex','vitamins','B Complex',['Thorne','Pure Encapsulations']],
    ['Multivitamin','multivitamins','Multivitamin',['Ritual','Thorne','One A Day','Centrum']],
    ['Fish Oil','omega','Omega-3',['Nordic Naturals','Sports Research','Carlson','Viva Naturals']],
    ['Creatine Monohydrate','amino','Creatine',['Thorne','Momentous','Optimum Nutrition']],
    ['NAC','amino','NAC',['NOW']],
    ['Ashwagandha','herbs','Ashwagandha',['Gaia Herbs','Himalaya','NOW']],
    ['Curcumin','herbs','Curcumin',['Thorne','Life Extension']],
    ['Melatonin','sleep_brain','Melatonin',['Natrol','Life Extension'],true],
    ['L-Theanine','sleep_brain','Sleep & Calm',['NOW','Jarrow']],
    ['Probiotic','gut','Probiotics',['Seed','Culturelle','Garden of Life']],
    ['CoQ10','longevity','CoQ10',['Qunol','Jarrow']],
    ['Collagen Peptides','powders','Collagen',['Vital Proteins']],
    ['Whey Protein','powders','Protein',['Optimum Nutrition','Dymatize']],
  ];
  let pid=1; const rows=[];
  CAT.forEach(([concept,cat,group,brands,otc])=>brands.forEach(b=>rows.push({concept,display_name:concept,category_id:cat,consumer_group:group,product_id:'PROD-'+String(pid++).padStart(3,'0'),brand:b,also_otc:!!otc})));
  window.__UPSERTS=[]; window.__RPC=[];
  function res(data){ const p=Promise.resolve({data,error:null}); p.range=(a,b)=>Promise.resolve({data:data.slice(a,b+1),error:null}); return p; }
  const client={
    auth:{ getSession:async()=>({data:{session:null},error:null}), signInAnonymously:async()=>({data:{session:{user:{id:'user-1',is_anonymous:true}}},error:null}), signOut:async()=>({}) },
    rpc(name,args){ window.__RPC.push([name,args]);
      if(name==='list_intake_supplement_catalog') return res(rows);
      if(name==='search_intake_catalog'){ const q=(args.p_query||'').toLowerCase(); const all=[{catalog_key:'cur-levothyroxine',display_name:'Levothyroxine',medication_status:'prescription',product_ids:['PROD-900']},{catalog_key:'cur-metformin',display_name:'Metformin',medication_status:'prescription',product_ids:['PROD-901']},{catalog_key:'cur-ibuprofen',display_name:'Ibuprofen',medication_status:'otc',product_ids:['PROD-902']}]; return res(all.filter(r=>r.display_name.toLowerCase().includes(q))); }
      if(name==='search_intake_ndc_menu'){ const q=(args.p_query||'').toLowerCase(); const all=[{catalog_key:'ndc-levothyroxine-sodium',display_name:'Levothyroxine sodium',medication_status:'prescription',brands:['Synthroid','Levoxyl','Unithroid']}]; return res(all.filter(r=>r.display_name.toLowerCase().includes(q))); }
      return res([]);
    },
    from(table){ const q={ select(){return q;}, eq(){return q;}, order(){return Promise.resolve({data:[],error:null});}, maybeSingle:async()=>({data:null,error:null}), upsert:async(row)=>{ window.__UPSERTS.push(JSON.parse(JSON.stringify(row))); return {error:null}; } }; return q; }
  };
  window.supabase={ createClient:()=>client };
})();
