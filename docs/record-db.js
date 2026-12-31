(function(root){
'use strict';
// Narrow, read-only file reader for the RRA rogue_runs table. No SQL
// engine, schema execution, network access, or writes to the input file.
// Format reference: https://sqlite.org/fileformat2.html
const maxBytes=64*1024*1024;
const maxRows=20000;
const maxRecord=2*1024*1024;
const utf8=new TextDecoder('utf-8',{fatal:true});
const magic='SQLite format 3\0';
function check(x,reason='sqlite'){
  if(!x)throw new Error(reason);
}
function sqlite(bytes){
  return bytes.length>=16&&magic.split('').every((x,i)=>bytes[i]===x.charCodeAt(0));
}
function database(input,visit){
  check(input instanceof Uint8Array&&sqlite(input)&&input.length>=512);
  check(input.length<=maxBytes,'size');
  const data=new DataView(input.buffer,input.byteOffset,input.byteLength);
  const u16=at=>data.getUint16(at);
  const u32=at=>data.getUint32(at);
  const size=u16(16)===1?65536:u16(16),usable=size-input[20];
  check(size>=512&&size<=65536&&!(size&(size-1))&&input.length%size===0&&usable>=480);
  check(input[18]!==2&&input[19]!==2,'wal');
  check(input[18]===1&&input[19]===1&&u32(56)===1,'format');
  check(input[21]===64&&input[22]===32&&input[23]===32);
  const pages=input.length/size;
  check(u32(24)===u32(92)&&u32(28)===pages);
  const used=new Set();
  function page(id){
    check(Number.isInteger(id)&&id>=1&&id<=pages&&!used.has(id));
    used.add(id);
    return (id-1)*size;
  }
  function variable(bytes,at,end){
    let n=0;
    for(let i=0;i<9&&at<end;i++){
      const v=bytes[at++];
      n=i===8?n*256+v:n*128+(v&127);
      check(Number.isSafeInteger(n));
      if(i===8||v<128)return [n,at];
    }
    throw new Error('sqlite');
  }
  function decode(record){
    const [head,first]=variable(record,0,record.length);
    check(head<=record.length&&head>first);
    const cols=[];
    let p=head;
    for(let t=first;t<head;){
      const [kind,next]=variable(record,t,head);
      check(cols.length<5&&kind!==10&&kind!==11);
      t=next;
      if(kind===0){cols.push(null);continue;}
      if(kind===8||kind===9){cols.push(kind-8);continue;}
      if(kind>=13&&kind%2===1){
        const n=(kind-13)/2;
        check(p+n<=record.length);
        cols.push(utf8.decode(record.subarray(p,p+n)));p+=n;
      }else{
        const n=[0,1,2,3,4,6,8][kind];
        check(n&&p+n<=record.length);
        let val=record[p]>=128?-1:0;
        for(let i=0;i<n;i++)val=val*256+record[p++];
        check(Number.isSafeInteger(val));
        cols.push(val);
      }
    }
    check(p===record.length&&cols.length===5);
    return cols;
  }
  // In a leaf cell only the first piece is local. The rest is a chain
  // of pages with a 4-byte next pointer in each. Bound allocations before
  // reading the chain, and do not accept cycles or a shared data page.
  let total=0;
  function leaf(start,limit,read){
    const [length,after]=variable(input,start,limit);
    const [id,at]=variable(input,after,limit);
    check(length>0&&length<=maxRecord,'recordSize');
    total+=length;check(total<=input.length);
    const max=usable-35,min=Math.floor((usable-12)*32/255)-23;
    const k=min+(length-min)%(usable-4);
    const n=length<=max?length:k<=max?k:min;
    const end=at+n+(n<length?4:0);
    check(n>0&&end<=limit);
    let record=input.subarray(at,at+n);
    if(n<length){
      let ptr=u32(at+n);
      const buf=new Uint8Array(length);buf.set(record);
      for(let i=n;i<length;){
        const x=page(ptr),m=Math.min(length-i,usable-4);
        buf.set(input.subarray(x+4,x+4+m),i);
        ptr=u32(x);i+=m;
      }
      check(ptr===0);
      record=buf;
    }
    read(decode(record));
    return id;
  }
  function walk(id,depth,read,prev){
    check(depth<18);
    const start=page(id),head=start+(id===1?100:0),end=start+usable;
    const isLeaf=input[head]===13;
    check(isLeaf||input[head]===5);
    const count=u16(head+3),index=head+(isLeaf?8:12);
    const low=start+(u16(head+5)||65536);
    check(index+2*count<=low&&low<=end);
    const offsets=Array.from({length:count},(_,i)=>start+u16(index+i*2));
    const limits=new Map();
    let limit=end;
    for(const at of offsets.slice().sort((a,b)=>b-a)){
      check(at>=low&&at<limit);limits.set(at,limit);limit=at;
    }
    for(const at of offsets){
      const stop=limits.get(at);
      if(isLeaf){
        const key=leaf(at,stop,read);
        check(key>prev);prev=key;
      }else{
        check(at+4<stop);
        const [upper]=variable(input,at+4,stop);
        prev=walk(u32(at),depth+1,read,prev);
        check(prev<=upper);
      }
    }
    return isLeaf?prev:walk(u32(head+8),depth+1,read,prev);
  }
  let table=null,rows=0;
  walk(1,0,([kind,name,owner,rootPage,definition])=>{
    if(name!=='rogue_runs')return;
    const def=String(definition||'').toLowerCase().replace(/\s+/g,'').replace('ifnotexists','');
    const schema='createtablerogue_runs(idtextprimarykey,uidtextnotnull,themetextnotnull,start_tsinteger,record_datatext)';
    check(!table&&kind==='table'&&owner===name&&rootPage>=2&&def===schema,'schema');
    table=rootPage;
  },-1);
  check(table,'schema');
  walk(table,0,cols=>{
    check(++rows<=maxRows,'limit');
    visit(cols);
  },-1);
  return rows;
}
const api={database,sqlite,maxBytes,maxRows};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.RogueRecordsFile=api;
})(globalThis);
