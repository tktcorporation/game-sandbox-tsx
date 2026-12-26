// Self-contained alternative to the root Vite build. No fetch on file://.
import {build} from 'esbuild'
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
process.chdir(dirname(fileURLToPath(import.meta.url)))
const require=createRequire(import.meta.url)
const read=p=>readFileSync(p,'utf8')
mkdirSync('build',{recursive:true})
const scene=process.argv[2]||'data'
const result=await build({entryPoints:['src/main.js'],bundle:true,write:false,minify:true,format:'iife',legalComments:'inline',target:'es2022',
  define:{__SHIO_TEST__:JSON.stringify(process.argv.includes('test'))},
  plugins:[{name:'embed',setup(b){
    b.onLoad({filter:/harbor\.glb/},()=>{
      const data=gzipSync(readFileSync(join(scene,'harbor.glb')),{level:9})
      return {contents:'export default "gzip:'+data.toString('base64')+'"',loader:'js'}
    })
    b.onLoad({filter:/level\.json$/},()=>({contents:read(join(scene,'level.json')),loader:'json'}))
  }}]})
const license=read(join(dirname(require.resolve('three')),'..','LICENSE'))
const intro=read('index.html')
const html=intro.replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+read('style.css')+'</style>')
  .replace('<script type="module" src="./src/main.js"></script>',()=>'<script>/*\n'+license+'\n*/\n'+result.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>')
if(html.includes('src="./src/main'))throw Error('entry not inlined')
const destination=process.argv[3]||'build/Shiomachi.html'
writeFileSync(destination,html)
console.log(destination,Buffer.byteLength(html),'bytes')
