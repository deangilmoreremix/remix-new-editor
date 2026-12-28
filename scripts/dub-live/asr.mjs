import fs from 'node:fs'
import { pipeline } from '@huggingface/transformers'
function readWav16k(buf){const dv=new DataView(buf.buffer,buf.byteOffset,buf.byteLength);let off=12;while(off<buf.length-8){const id=buf.toString('ascii',off,off+4),size=dv.getUint32(off+4,true);if(id==='data'){const n=size/2,s=new Float32Array(n);for(let i=0;i<n;i++)s[i]=dv.getInt16(off+8+i*2,true)/32768;return s}off+=8+size}}
const asr = await pipeline('automatic-speech-recognition','onnx-community/whisper-small',{dtype:'q8'})
const out={}
for (const [name,lang] of [['src-16k','english'],['dub-es-16k','spanish'],['dub-fr-16k','french']]) {
  const r = await asr(readWav16k(fs.readFileSync(`out-final/${name}.wav`)),{language:lang,task:'transcribe',return_timestamps:true})
  out[name]={text:r.text.trim(),chunks:r.chunks.map(c=>({t:c.timestamp,text:c.text.trim()}))}
  console.log(name, JSON.stringify(out[name]))
}
fs.writeFileSync('out-final/whisper-output-audio.json',JSON.stringify({model:'onnx-community/whisper-small',note:'transcripts of the audio extracted from the exported MP4s; timestamps are Whisper segment-level, approximate',...out},null,1))
