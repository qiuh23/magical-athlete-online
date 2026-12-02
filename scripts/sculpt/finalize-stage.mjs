import { joinCharacter } from './stage-geometry.mjs';
import{resolve}from'node:path';import{pathToFileURL}from'node:url';import fs from'node:fs/promises';
import{createRequire}from'node:module';
const require=createRequire(pathToFileURL(resolve(process.env.SCULPT_NODE_MODULES??'.tools/sculpt/node_modules','__resolve__.cjs'))),load=p=>import(pathToFileURL(require.resolve(p)).href);const{NodeIO}=await load('@gltf-transform/core'),{EXTMeshoptCompression,KHRMeshQuantization,ALL_EXTENSIONS}=await load('@gltf-transform/extensions'),{dedup,prune,resample,quantize,joinPrimitives}=await load('@gltf-transform/functions'),{MeshoptEncoder,MeshoptDecoder}=await load('meshoptimizer');await MeshoptEncoder.ready;await MeshoptDecoder.ready;const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
const economy=process.argv.includes('--economy');
for(const id of process.argv.slice(2).filter(value=>value!=='--economy')){const p=`tmp/sculpt-stage/${id}${economy?'-economy':''}.glb`,doc=await io.read(p);
// All texture-free toy surfaces use one neutral palette, preserving authored
// vertex colours. Identical-skin sibling joining does not change bind matrices.
const palette=doc.createMaterial('toy-paper').setBaseColorFactor([1,1,1,1]).setRoughnessFactor(.42).setMetallicFactor(0);
for(const mesh of doc.getRoot().listMeshes())for(const prim of mesh.listPrimitives()){
 const mat=prim.getMaterial();if(mat?.getBaseColorTexture())throw Error('Unexpected texture');const tint=mat?.getBaseColorFactor()??[1,1,1,1],count=prim.getAttribute('POSITION').getCount(),old=prim.getAttribute('COLOR_0'),values=new Float32Array(count*4);
 for(let i=0;i<count;i++){const c=old?old.getElement(i,[]):[1,1,1,1];values.set(tint.map((v,k)=>v*(c[k]??1)),i*4)}
 prim.setAttribute('COLOR_0',doc.createAccessor().setType('VEC4').setArray(values).setBuffer(doc.getRoot().listBuffers()[0]));prim.setMaterial(palette);
}
await doc.transform(dedup());
joinCharacter(doc,id,joinPrimitives);
for(const mesh of doc.getRoot().listMeshes())for(const prim of mesh.listPrimitives()){const a=prim.getAttribute('POSITION');if(a.getArray() instanceof Float32Array){const values=a.getArray();if(values.some(v=>Math.abs(v)>1))throw Error('Fixed-grid out of range');a.setArray(Int16Array.from(values,v=>Math.round(v*32767))).setNormalized(true);}}doc.createExtension(KHRMeshQuantization).setRequired(true);await doc.transform(dedup(),resample(),quantize({pattern:/^(NORMAL|TANGENT|COLOR_)/,quantizeNormal:10,quantizeColor:8}),prune({keepAttributes:true}));doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.FILTER});await io.write(p,doc);console.log(id,(await fs.stat(p)).size)}
