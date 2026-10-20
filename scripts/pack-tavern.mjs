import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const slim=process.argv.length===3&&process.argv[2]==='--slim';
if(process.argv.length>2&&!slim)throw new Error('Usage: node scripts/pack-tavern.mjs [--slim]');
const root=path.resolve(import.meta.dirname,'..');
const source=path.join(root,'vendor','SillyTavern');
const require=createRequire(path.join(source,'package.json'));
const archiver=require('archiver');
const yaml=require('yaml');
const packageInfo=require(path.join(source,'package.json'));
const config=yaml.parse(fs.readFileSync(path.join(source,'default','config.yaml'),'utf8'));
config.browserLaunch.enabled=false;
config.listen=false;
config.port=8787;
config.performance.lazyLoadCharacters=true;
config.performance.memoryCacheCapacity='32mb';
config.performance.useDiskCache=false;
const assets=path.join(root,'app','src','main','assets');
const dest=slim?path.join(root,'artifacts','tavern-slim.zip'):path.join(assets,'tavern.zip');
fs.mkdirSync(path.dirname(dest),{recursive:true});
const out=fs.createWriteStream(dest);
const zip=archiver('zip',{zlib:{level:6}});
zip.on('warning', error=>{throw error});
zip.on('error', error=>{throw error});
zip.pipe(out);
const ignore=['.git/**','data/**','config.yaml','node_modules/.bin/**','node_modules/**/*.node','node_modules/@img/**','node_modules/onnxruntime-node/**'];
if(slim){
    const names=['ort-wasm-simd.wasm','ort-wasm-simd-threaded.wasm','ort-wasm.wasm','ort-wasm-threaded.wasm'];
    for(const name of names){
        const inOnnx=fs.readFileSync(path.join(source,'node_modules','onnxruntime-web','dist',name));
        const inTransformers=fs.readFileSync(path.join(source,'node_modules','sillytavern-transformers','dist',name));
        const digest=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
        if(digest(inOnnx)!==digest(inTransformers))throw new Error(`WASM files differ: ${name}`);
        ignore.push(`node_modules/onnxruntime-web/dist/${name}`);
    }
    ignore.push('node_modules/**/*.map','node_modules/**/*.d.ts');
    for(const folder of ['test','tests','__tests__','fixtures','examples','docs','coverage'])ignore.push(`node_modules/**/${folder}/**`);
}
zip.glob('**/*',{cwd:source,dot:true,ignore});
zip.append(yaml.stringify(config),{name:'config.yaml'});
await zip.finalize();
await new Promise((resolve,reject)=>{out.on('close',resolve);out.on('error',reject)});
if(!slim){
    fs.copyFileSync(path.join(source,'src','endpoints','characters.js'),path.join(assets,'android-characters.js'));
    fs.writeFileSync(path.join(assets,'android-characters.version'),String(packageInfo.version));
}
console.log(`Packed ${zip.pointer()} bytes to ${dest}`);
