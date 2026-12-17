import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { publicAssetPlugin } from './scripts/public-assets.js';
export default defineConfig(({command}) => {
 const edition=process.env.SITE_EDITION;
 if(command==='build' && !['cn','global'].includes(edition??''))throw Error('Production build requires SITE_EDITION=cn|global.');
 if(edition && !['cn','global'].includes(edition))throw Error('Invalid SITE_EDITION.');
 // Shared stylesheets also contain layout rules that apply only beside the Global chat panel.
 const css = edition === 'cn' ? { postcss: { plugins: [{
   postcssPlugin: 'cn-room-styles',
   Rule(rule: {selector:string; remove():void}) {
     if (/\.room-community|\.room-chat|\.chat-|\.rename-form|data-(race-)?chat-/.test(rule.selector)) rule.remove();
   },
   AtRule(rule: {name:string; params:string; remove():void}) {
     if (rule.name === 'keyframes' && rule.params.startsWith('chat-')) rule.remove();
   },
 }] } } : undefined;
 return { css, define: {'import.meta.env.VITE_SITE_EDITION':JSON.stringify(edition??'global')}, plugins: [react(), publicAssetPlugin()], build: { outDir: 'dist/client' }, server: { proxy: { '/api': 'http://127.0.0.1:3000', '/socket.io': { target: 'http://127.0.0.1:3000', ws: true } } } }; });
