// Only bounded JPEG thumbnails produced by the client are accepted, never SVG/HTML.
export function parseAvatar(image){
 if(image===null)return null;
 if(typeof image!=='string'||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image))throw new Error('头像需要 JPEG 缩略图，请重新选择图片');
 const bytes=Buffer.from(image.slice(23),'base64');
 if(bytes.length>48*1024||bytes.length<20||bytes.readUInt16BE(0)!==0xffd8||bytes.readUInt16BE(bytes.length-2)!==0xffd9)throw new Error('头像文件无效或过大');
 let at=2,dimensions=null;
 while(at+4<bytes.length){
  if(bytes[at++]!==0xff)throw new Error('头像格式无效');
  while(bytes[at]===0xff)at++;
  const marker=bytes[at++];if(marker===0xda||marker===0xd9)break;
  if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
  if(at+2>bytes.length)break;
  const length=bytes.readUInt16BE(at);if(length<2||at+length>bytes.length)throw new Error('头像格式无效');
  if([0xc0,0xc1,0xc2].includes(marker)){if(length<8)throw new Error('头像格式无效');dimensions={height:bytes.readUInt16BE(at+3),width:bytes.readUInt16BE(at+5)};}
  at+=length;
 }
 if(!dimensions||dimensions.width<1||dimensions.height<1||dimensions.width>256||dimensions.height>256)throw new Error('头像尺寸必须在 256 × 256 以内');
 return bytes.toString('base64');
}
