/* Simulador de Supabase para probar la Galería sin tocar la base real.
   Se inyecta antes de la app (window.__GAL_TEST_CLIENT__) y guarda todo en localStorage.
   Imita lo que usa la app: auth, rpc de acceso, tablas galeria_* con sus permisos básicos y Storage. */
(function(){
  const KEY='__galmock';
  const load=()=>{try{return JSON.parse(localStorage.getItem(KEY))||null;}catch(_){return null;}};
  const db=load()||{users:[],access:{},tables:{galeria_estudios:[],galeria_publicas:[],galeria_pedidos:[]},files:{},failUploads:0};
  /* cada pestaña es como un navegador aparte: la sesión vive en sessionStorage y los datos se releen antes de cada operación */
  const fresh=()=>{const d=load();if(d)Object.keys(d).forEach(k=>{db[k]=d[k];});};
  const save=()=>{const c=Object.assign({},db);delete c.session;localStorage.setItem(KEY,JSON.stringify(c));sessionStorage.setItem(KEY+'_s',JSON.stringify(db.session||null));};
  try{db.session=JSON.parse(sessionStorage.getItem(KEY+'_s'))||null;}catch(_){db.session=null;}
  window.__galmock={db,save,reset(){localStorage.removeItem(KEY);}};
  const uid=()=>db.session&&db.session.user.id;
  const err=(code,message)=>({data:null,error:{code,message}});
  const listeners=[];
  const auth={
    async getSession(){return{data:{session:db.session},error:null};},
    async signInWithPassword({email,password}){fresh();const u=db.users.find(x=>x.email===email&&x.password===password);if(!u)return err('400','Invalid login credentials');db.session={user:{id:u.id,email:u.email},access_token:'t'};save();return{data:{session:db.session},error:null};},
    async signOut(){db.session=null;save();listeners.forEach(f=>f('SIGNED_OUT',null));return{error:null};},
    onAuthStateChange(f){listeners.push(f);return{data:{subscription:{unsubscribe(){}}}};}
  };
  async function rpc(name,args){fresh();
    const me=uid();if(!me)return err('42501','not_authenticated');
    if(name==='get_my_product_access_v2'){const st=db.access[me]||'trial_available';return{data:[{access_state:st,can_access:['product_full','bundle_full','suite_full','trial_active'].includes(st),access_source:'mock',usage_count:0,usage_limit:0}],error:null};}
    if(name==='start_my_product_trial'){if((db.access[me]||'trial_available')==='trial_available')db.access[me]='trial_active';save();return{data:[{started:true}],error:null};}
    return err('404','no function');
  }
  const hasAccess=()=>['product_full','bundle_full','suite_full','trial_active'].includes(db.access[uid()]);
  function canSelect(t,row){const me=uid();if(t==='galeria_publicas')return true;if(!me)return null;return row.user_id===me;}
  class Q{
    constructor(t){this.t=t;this.f=[];this.op='select';this.ord=null;this.lim=null;this.single=false;}
    select(){if(this.op==='select')this.op='select';return this;}
    eq(c,v){this.f.push([c,v]);return this;}
    order(c,o){this.ord=[c,o&&o.ascending===false?-1:1];return this;}
    limit(n){this.lim=n;return this;}
    maybeSingle(){this.single=true;return this;}
    insert(row){this.op='insert';this.row=row;return this;}
    update(obj){this.op='update';this.obj=obj;return this;}
    upsert(row,o){this.op='upsert';this.row=row;this.conf=(o&&o.onConflict)||'user_id';return this;}
    then(res,rej){return Promise.resolve().then(()=>this.run()).then(res,rej);}
    match(r){return this.f.every(([c,v])=>r[c]===v);}
    run(){
      fresh();const T=db.tables[this.t],me=uid();
      if(this.op==='select'){
        if(this.t!=='galeria_publicas'&&!me)return err('42501','permission denied for table '+this.t);
        let rows=T.filter(r=>canSelect(this.t,r)&&this.match(r));
        if(this.ord)rows.sort((a,b)=>(a[this.ord[0]]>b[this.ord[0]]?1:-1)*this.ord[1]);
        if(this.lim)rows=rows.slice(0,this.lim);
        rows=JSON.parse(JSON.stringify(rows));
        return{data:this.single?(rows[0]||null):rows,error:null};
      }
      if(this.op==='insert'){
        const row=Object.assign({},this.row);
        if(this.t==='galeria_pedidos'){
          const fam=(row.estado==='nuevo'&&row.tipo==='pedido'||row.estado==='seleccion'&&row.tipo==='seleccion')&&db.tables.galeria_publicas.some(p=>p.user_id===row.user_id);
          if(!fam&&!(me&&row.user_id===me))return err('42501','new row violates row-level security policy');
          row.id='ped-'+Math.random().toString(36).slice(2);row.created_at=new Date().toISOString();T.push(row);save();return{data:null,error:null};
        }
        if(!me||row.user_id!==me||!hasAccess())return err('42501','new row violates row-level security policy');
        if(this.t==='galeria_estudios'&&T.some(r=>r.slug===row.slug))return err('23505','duplicate key value violates unique constraint');
        if(T.some(r=>r.user_id===row.user_id))return err('23505','duplicate key');
        T.push(row);save();return{data:null,error:null};
      }
      if(this.op==='update'){
        if(!me)return err('42501','permission denied');
        const rows=T.filter(r=>r.user_id===me&&this.match(r));
        if(this.t!=='galeria_pedidos'&&!hasAccess())return err('42501','new row violates row-level security policy');
        if(this.t==='galeria_estudios'&&this.obj.slug&&T.some(r=>r.slug===this.obj.slug&&r.user_id!==me))return err('23505','duplicate key');
        rows.forEach(r=>{Object.assign(r,JSON.parse(JSON.stringify(this.obj)));if(this.t==='galeria_estudios'&&this.obj.slug)db.tables.galeria_publicas.filter(p=>p.user_id===me).forEach(p=>p.slug=this.obj.slug);});
        save();return{data:null,error:null};
      }
      if(this.op==='upsert'){
        const row=Object.assign({},this.row);if(!me||row.user_id!==me||!hasAccess())return err('42501','new row violates row-level security policy');
        const ex=T.find(r=>r[this.conf]===row[this.conf]);if(ex)Object.assign(ex,row);else T.push(row);save();return{data:null,error:null};
      }
    }
  }
  const toData=b=>new Promise(res=>{const fr=new FileReader();fr.onload=()=>res(fr.result);fr.readAsDataURL(b);});
  /* cada archivo va en su propia clave para que las subidas en paralelo no se pisen */
  const FK=KEY+'_f:';
  const storage={from(bucket){return{
    async upload(path,blob){fresh();const me=uid();if(!me||path.split('/')[0]!==me||!hasAccess())return err('42501','new row violates row-level security policy');
      if(db.failUploads>0){db.failUploads--;save();return err('500','network');}
      localStorage.setItem(FK+path,await toData(blob));return{data:{path},error:null};},
    async move(a,b){const v=localStorage.getItem(FK+a);if(!v)return err('404','not found');localStorage.setItem(FK+b,v);localStorage.removeItem(FK+a);return{data:{},error:null};},
    async remove(paths){paths.forEach(p=>localStorage.removeItem(FK+p));return{data:[],error:null};},
    getPublicUrl(path){return{data:{publicUrl:localStorage.getItem(FK+path)||'data:image/gif;base64,R0lGODlhAQABAAAAACw='}};}
  };}};
  window.__GAL_TEST_CLIENT__={auth,rpc,from:t=>new Q(t),storage};
})();
