'use strict';
// No database handle leaves this worker. The page receives only normalized
// records, and disposes of both the worker and the file on completion.
importScripts('record-db.js','record-terms.js','voyage.js','record-history.js');
self.onmessage=async event=>{
  try{
    const bytes=new Uint8Array(await event.data.arrayBuffer());
    self.postMessage({value:self.RLHistory.parse(bytes)});
  }catch(e){
    const messages=['sqlite','schema','wal','size','limit','recordSize','format'];
    self.postMessage({error:messages.includes(e.message)?e.message:'format'});
  }
};
