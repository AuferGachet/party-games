import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import {once} from 'node:events';import {readFileSync} from 'node:fs';import {serveStatic} from '../static.mjs';
test('light CSS, cached independent frames, compression, conditional requests and safe paths',async()=>{
 const root=new URL('../public/',import.meta.url).pathname;
 const server=http.createServer((req,res)=>{if(!serveStatic(req,res,req.url,root)){res.writeHead(404);res.end()}});server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
 try{
 const css=await fetch(origin+'/frames.css');const text=await css.text();assert.ok(Buffer.byteLength(text)<10000);assert.ok(!text.includes('data:image'));assert.equal(css.headers.get('content-encoding'),'gzip');
 const cached=await fetch(origin+'/frames.css',{headers:{'If-None-Match':css.headers.get('etag')}});assert.equal(cached.status,304);assert.equal(await cached.text(),'');
 const urls=[...text.matchAll(/url\("\/games([^" ]+)"\)/g)].map(m=>m[1]);assert.equal(urls.length,30);
 for(const url of urls){const r=await fetch(origin+url);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'public, max-age=31536000, immutable');const svg=await r.text();assert.ok(svg.startsWith('<svg'));if(url.includes('-still.'))assert.ok(!svg.includes('@keyframes'));else assert.ok(svg.includes('@keyframes'))}
 const head=await fetch(origin+urls[0],{method:'HEAD',headers:{'Accept-Encoding':'gzip;q=0'}});assert.equal(head.headers.get('content-encoding'),null);assert.equal(await head.text(),'');
 assert.equal((await fetch(origin+'/assets/frames/secrets.svg')).status,404);
 assert.equal((await fetch(origin+'/assets/frames/%2e%2e/profiles.mjs')).status,404);
 assert.equal(readFileSync(new URL('../../manila/public/identity.css',import.meta.url),'utf8'),text);
 assert.equal(readFileSync(new URL('../../party-host/public/identity.css',import.meta.url),'utf8'),text);
 }finally{await new Promise(resolve=>server.close(resolve))}
});
