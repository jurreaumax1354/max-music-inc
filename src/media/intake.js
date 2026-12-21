import { mixPcm } from './mix.js';
import { crc32, inflateSync } from 'node:zlib';
import { checksum, inspectWave, renderPreview } from './wave.js';
import { check, distinct, get, project, operation as op, text } from '../enterprise/authority.js';

const fileLimit=1024*1024;
const aggregateLimit=4*fileLimit;
const pngSignature=Buffer.from([137,80,78,71,13,10,26,10]);

function png(bytes) {
  check(bytes.subarray(0,8).equals(pngSignature),'PNG_SIGNATURE',422);
  let pos=8,width,height,channels;
  const chunks=[];
  while(pos+12<=bytes.length){
    const n=bytes.readUInt32BE(pos), stop=pos+8+n;
    check(stop+4<=bytes.length,'PNG_TRUNCATED',422);
    const type=bytes.toString('ascii',pos+4,pos+8), data=bytes.subarray(pos+8,stop);
    check(crc32(bytes.subarray(pos+4,stop))===bytes.readUInt32BE(stop),'PNG_CRC',422);
    if(pos===8){
      check(type==='IHDR'&&n===13,'PNG_HEADER',422);
      width=data.readUInt32BE(0);height=data.readUInt32BE(4);channels=data[9]===2?3:data[9]===6?4:0;
      check(width>0&&width<=1024&&height>0&&height<=1024&&channels&&data[8]===8&&
        data[10]===0&&data[11]===0&&data[12]===0,'PNG_FORMAT',422);
    } else if(type==='IDAT'){
      check(chunks.length<128,'PNG_COMPLEXITY',422);chunks.push(data);
    } else if(type==='IEND'){
      check(n===0&&stop+4===bytes.length&&chunks.length,'PNG_END',422);
      const stride=width*channels+1, expected=stride*height;
      let decoded;
      try {
        const compressed=Buffer.concat(chunks);
        const {buffer,engine}=inflateSync(compressed,{maxOutputLength:expected,info:true});
        check(engine.bytesWritten===compressed.length,'PNG_PIXELS',422);
        decoded=buffer;
      }
      catch {check(false,'PNG_PIXELS',422);}
      check(decoded.length===expected,'PNG_PIXELS',422);
      for(let i=0;i<expected;i+=stride)check(decoded[i]<5,'PNG_FILTER',422);
      return {width,height,channels};
    } else check(false,'PNG_CHUNK_UNSUPPORTED',422);
    pos=stop+4;
  }
  check(false,'PNG_END',422);
}

export function inspectMedia(format,bytes) {
  check(bytes.length>0&&bytes.length<=fileLimit,'MEDIA_SIZE',422);
  if(format==='image/png')return png(bytes);
  if(format==='audio/wav'){
    let metadata;
    try {metadata=inspectWave(bytes);} catch {check(false,'WAV_FORMAT',422);}
    return {...metadata,previewSha256:checksum(renderPreview(bytes,metadata.peak))};
  }
  check(false,'MEDIA_TYPE',422);
}
export const storedAssets=t=>t.media??=[];
export const manifest=a=>({
  id:a.id,project:a.project,parent:a.parent,version:a.version,sha256:a.sha256,format:a.format,
  bytes:a.bytes,metadata:a.metadata,description:a.description,role:a.role,credit:a.credit,
  provenance:a.provenance,status:a.status,...(a.sources?{sources:a.sources}:{}),
});
export function authenticAsset(a){
  return a && checksum(Buffer.from(a.data,'base64'))===a.sha256;
}
export function currentAsset(a,assets) {
  const current=pin=>pin&&pin.status==='accepted-for-candidate'&&authenticAsset(pin)&&
    !assets.some(next=>next.parent===pin.id&&next.status==='accepted-for-candidate');
  return current(a)&&(!a.sources||a.sources.every(pin=>{
    const asset=assets.find(row=>row.id===pin.id&&row.sha256===pin.sha256&&row.project===a.project&&row.role==='stem');
    return current(asset);
  }));
}
export const intake={
  intakeAsset:op('producer',({t,input,id,actor,at})=>{
    const p=project(t,input.project,actor,at), assets=storedAssets(t);
    const credit=get(t.parties,input.credit);
    check([p.artist,p.label].includes(credit.id)||
      (credit.kind==='contributor'&&credit.project===p.id),'CREDIT_SCOPE');
    check(input.provenance?.source==='synthetic' && /^[a-z0-9_-]{1,64}$/i.test(input.provenance?.reference??''),
      'PROVENANCE_REQUIRED',422);
    check(typeof input.data==='string'&&input.data.length<=Math.ceil(fileLimit/3)*4,'MEDIA_SIZE',422);
    const bytes=Buffer.from(input.data,'base64');
    check(bytes.toString('base64')===input.data,'MEDIA_ENCODING',422);
    const metadata=inspectMedia(input.format,bytes);
    const sha256=checksum(bytes);
    check(input.sha256===sha256,'MEDIA_DIGEST_MISMATCH',422);
    check((input.format==='audio/wav'?['master','stem']:['artwork','storyboard']).includes(input.role),'MEDIA_ROLE',422);
    check(assets.length<64&&assets.reduce((sum,a)=>sum+a.bytes,0)+bytes.length<=aggregateLimit,'MEDIA_QUOTA',409);
    check(!assets.some(a=>a.project===p.id&&a.sha256===sha256),'DUPLICATE_ASSET',409);
    const parent=input.parent?get(assets,input.parent):null;
    check(!parent||(parent.project===p.id&&parent.format===input.format&&parent.role===input.role&&parent.credit===credit.id&&
      !assets.some(a=>a.parent===parent.id)),'VERSION_CONFLICT',409);
    const row={id,project:p.id,by:actor.id,description:text(input.description),format:input.format,role:input.role,
      credit:credit.id,metadata,provenance:{source:'synthetic',reference:input.provenance.reference},
      parent:parent?.id??null,version:(parent?.version??0)+1,bytes:bytes.length,sha256,data:input.data,status:'quarantined'};
    assets.push(row);return manifest(row);
  }),
  mixStems:op('producer',({t,input,id,actor,at})=>{
    const p=project(t,input.project,actor,at), assets=storedAssets(t);
    check(Array.isArray(input.stems)&&input.stems.length>=2&&input.stems.length<=4&&
      new Set(input.stems).size===input.stems.length,'STEM_COUNT',422);
    const stems=input.stems.map(id=>get(assets,id));
    check(stems.every(a=>a.project===p.id&&a.role==='stem'&&
      a.status==='accepted-for-candidate'&&authenticAsset(a)&&
      !assets.some(n=>n.parent===a.id&&n.status==='accepted-for-candidate')),'STEM_HELD',409);
    const bytes=mixPcm(stems.map(a=>Buffer.from(a.data,'base64')));
    const sha256=checksum(bytes);
    intake.intakeAsset.run({t,input:{project:p.id,data:bytes.toString('base64'),format:'audio/wav',role:'master',
      description:input.description,credit:p.artist,sha256,provenance:{source:'synthetic',reference:'bounded-stem-mix'}},id,actor,at});
    const output=get(assets,id);
    output.sources=stems.map(({id,sha256})=>({id,sha256}));
    return manifest(output);
  }),
  reviewAsset:op('reviewer',({t,input,actor,at})=>{
    const a=get(storedAssets(t),input.asset);
    project(t,a.project,actor,at);
    distinct(actor,a.by);
    check(a.status==='quarantined'&&authenticAsset(a)&&input.sha256===a.sha256,'ASSET_HELD',409);
    a.review={actor:actor.id,at,evidence:text(input.evidence)};
    a.status=input.accept===true?'accepted-for-candidate':'rejected';
    return manifest(a);
  }),
  contributorCredit:op('producer',({t,input,actor,at,id})=>{
    const p=project(t,input.project,actor,at);
    const row={id,kind:'contributor',project:p.id,name:text(input.name),by:actor.id,creditState:'pending'};
    t.parties.push(row);return row;
  }),
  confirmCredit:op('reviewer',({t,input,actor,at})=>{
    const c=get(t.parties,input.credit);
    check(c.kind==='contributor'&&c.project&&c.creditState==='pending','CREDIT_SCOPE',409);
    project(t,c.project,actor,at);
    distinct(actor,c.by);
    c.creditState=input.confirm===true?'confirmed':'disputed';
    c.creditEvidence={by:actor.id,at,reference:text(input.reference)};
    return c;
  }),
};
