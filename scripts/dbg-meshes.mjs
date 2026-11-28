import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
const CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT=5202;
const server=await createServer({root:'/Users/jazhang/Desktop/house',logLevel:'warn',server:{port:PORT,strictPort:true,host:'127.0.0.1'}});
await server.listen();
const browser=await puppeteer.launch({executablePath:CHROME,headless:true,args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-gl=angle','--window-size=1280,800','--hide-scrollbars'],defaultViewport:{width:1280,height:800,deviceScaleFactor:1}});
const page=await browser.newPage();
await page.goto(`http://127.0.0.1:${PORT}/`,{waitUntil:'load',timeout:30000});
await page.waitForFunction('window.__house !== undefined',{timeout:20000});
const list=await page.evaluate(()=>{
  const out=[];let i=0;
  window.__house.scene.traverse(o=>{ if(!o.isMesh) return;
    const g=o.geometry; g.computeBoundingBox(); const b=g.boundingBox;
    o.updateWorldMatrix(true,false);
    const e=o.matrixWorld.elements;
    const xs=[],ys=[],zs=[];
    for(const x of [b.min.x,b.max.x]) for(const y of [b.min.y,b.max.y]) for(const z of [b.min.z,b.max.z]){
      xs.push(e[0]*x+e[4]*y+e[8]*z+e[12]); ys.push(e[1]*x+e[5]*y+e[9]*z+e[13]); zs.push(e[2]*x+e[6]*y+e[10]*z+e[14]);
    }
    const mat=o.material;
    out.push({i:i++, verts:g.getAttribute('position').count, color: mat&&mat.color?'#'+mat.color.getHexString():'?', map: !!mat.map, opacity: mat.opacity, transparent: mat.transparent, bb:[Math.min(...xs).toFixed(2),Math.min(...ys).toFixed(2),Math.min(...zs).toFixed(2),Math.max(...xs).toFixed(2),Math.max(...ys).toFixed(2),Math.max(...zs).toFixed(2)]});
  });
  return out;
});
for(const m of list) console.log(`#${String(m.i).padStart(2)} v=${String(m.verts).padStart(5)} c=${m.color} map=${m.map?1:0} op=${m.opacity} tr=${m.transparent?1:0} bb=[${m.bb}]`);
await browser.close(); await server.close();
