import {check,get,integer,operation as op,project,text} from '../enterprise/authority.js';
import {intake} from '../media/intake.js';
import {checksum} from '../media/wave.js';

export function owned({t,input,actor,at}){
  const p=project(t,input.project,actor,at);
  check(t.affiliations.some(a=>a.actor===actor.id && a.party===p.artist),'ARTIST_REQUIRED');
  return p;
}

export const submissions={
  applyArtist:op('artist',({actor,t,input,id})=>{
    check(!t.affiliations.some(a=>a.actor===actor.id) && !t.applications?.some(a=>a.by===actor.id && a.state==='pending'),'APPLICATION_EXISTS');
    const row={id,by:actor.id,name:text(input.name),evidence:text(input.evidence),state:'pending'};
    (t.applications??=[]).push(row);
    return row;
  }),
  decideArtist:op('reviewer',({actor,t,input,at})=>{
    const row=get(t.applications??[],input.application);
    check(row.state==='pending' && typeof input.accept==='boolean','APPLICATION_CLOSED');
    return Object.assign(row,{reviewer:actor.id,at,reason:text(input.reason),state:input.accept?'approved':'rejected'});
  }),
  uploadPart:op('artist',ctx=>{
    const {t,input,actor,id}=ctx,p=owned(ctx);
    const {sha256,format,offset,data}=input;
    const size=integer(input.size,1,1048576);
    check(typeof sha256==='string' && /^[a-f0-9]{64}$/.test(sha256) &&
      ['image/png','audio/wav'].includes(format),'INVALID_UPLOAD');
    check(typeof data==='string' && data.length<=5464,'INVALID_PART');
    const part=Buffer.from(data,'base64');
    check(part.length && part.length<=4096 && part.toString('base64')===data,'INVALID_PART');
    const pending=t.uploads??=[];
    let row=pending.find(u=>u.project===p.id && u.by===actor.id && u.digest===sha256);
    if(!row){
      check(pending.length<16,'UPLOAD_LIMIT');
      row={id,project:p.id,by:actor.id,digest:sha256,format,size,description:text(input.description),
        bytes:0,data:''};
      pending.push(row);
    }
    check(row.format===format && row.size===size && row.bytes===offset && offset+part.length<=size,'OFFSET_CONFLICT',409);
    const raw=Buffer.concat([Buffer.from(row.data,'base64'),part]);
    row.bytes=raw.length;
    row.data=raw.toString('base64');
    row.sha256=checksum(raw);
    if(row.bytes<size)return {upload:row.id,offset:row.bytes};
    // Same storage transaction: final validation failure leaves the previous offset.
    pending.splice(pending.indexOf(row),1);
    return intake.intakeAsset.run({...ctx,input:{project:p.id,credit:p.artist,description:row.description,
      data:row.data,sha256,format,role:format==='image/png'?'artwork':'stem',
      provenance:{source:'synthetic',reference:row.id}}});
  }),
  discardUpload:op('artist',ctx=>{
    const p=owned(ctx),row=get(ctx.t.uploads??[],ctx.input.upload);
    check(row.project===p.id && row.by===ctx.actor.id,'UPLOAD_OWNER');
    ctx.t.uploads.splice(ctx.t.uploads.indexOf(row),1);
    return {discarded:row.id};
  }),
  saveAlbum:op('artist',ctx=>{
    const {t,input,id,actor}=ctx,p=owned(ctx);
    const albums=t.albums??=[];
    const row=input.collection?get(albums,input.collection):{id,artist:p.artist,by:actor.id,revision:0};
    check(row.artist===p.artist && row.by===actor.id,'ALBUM_OWNER');
    check(!t.rights.some(r=>r.collection===row.id && r.state!=='rejected'),'ALBUM_PINNED');
    row.title=text(input.title,80);
    row.revision++;
    if(!input.collection)albums.push(row);
    return row;
  })
};
