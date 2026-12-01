import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
const files={'/':'index.html','/app.js':'app.js','/friends.js':'friends.js','/style.css':'style.css','/frames.css':'frames.css','/bridge.js':'bridge.js','/icon.svg':'icon.svg'};
// Immutable filenames are generated from the content. Cache only public files.
const cache=new Map();
export function serveStatic(req,res,route,root){
 if(!['GET','HEAD'].includes(req.method))return false;
 const immutable=/^\/assets\/frames\/[a-z]+(?:-still)?\.[a-f0-9]{16}\.svg$/.test(route);
 const file=immutable?route.slice(1):files[route];if(!file)return false;
 const key=path.join(root,file);let item=cache.get(key);
 if(!item){let bytes;try{bytes=readFileSync(key)}catch(e){if(e.code==='ENOENT')return false;throw e}
  item={bytes,gzip:gzipSync(bytes),etag:'"'+createHash('sha256').update(bytes).digest('hex')+'"'};cache.set(key,item);
 }
 const gzip=(req.headers['accept-encoding']||'').split(',').some(v=>/^gzip(?:\s*;\s*q=(?:1(?:\.0*)?|0\.[0-9]*[1-9][0-9]*))?$/i.test(v.trim()));
 const data=gzip?item.gzip:item.bytes;
 const mime=file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/html';
 const headers={'Content-Type':mime+'; charset=utf-8','Cache-Control':immutable?'public, max-age=31536000, immutable':'no-cache',ETag:item.etag,Vary:'Accept-Encoding',...(gzip?{'Content-Encoding':'gzip'}:{})};
 const match=req.headers['if-none-match'];if(match&&(match==='*'||match.split(',').some(tag=>tag.trim().replace(/^W\//,'')===item.etag))){res.writeHead(304,headers);res.end();return true}
 res.writeHead(200,{...headers,'Content-Length':data.length});res.end(req.method==='HEAD'?undefined:data);return true;
}
