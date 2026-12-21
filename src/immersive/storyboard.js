import { check, integer, text } from '../enterprise/authority.js';
export function shots(cameras,input) {
  check(Array.isArray(input) && input.length>0 && input.length<=10,'INVALID_SHOTS',422);
  let cursor=0;
  return input.map(cut=>{
    check(cut && cameras.some(c=>c.name===cut.camera),'UNKNOWN_CAMERA',422);
    const from=cursor;
    cursor+=integer(cut.seconds,1,30);
    return {camera:cut.camera,from,to:cursor,caption:text(cut.caption)};
  });
}
