"use client";
import Link from "next/link";
import {useCallback,useEffect,useRef,useState} from "react";
import {messages,validPass} from "@/lib/attendance";
import {send,feedback,failure,path} from "../client";

export function Scanner({id}:{id:string}){
 const video=useRef<HTMLVideoElement>(null);
 const stream=useRef<MediaStream|null>(null);
 const timer=useRef<number|undefined>(undefined);
 const generation=useRef(0);
 const lock=useRef(false);
 const [state,setState]=useState<"idle"|"starting"|"active">("idle");
 const [busy,setBusy]=useState(false);
 const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
 const [camera,setCamera]=useState("");
 const [message,setMessage]=useState("Start the camera to check in one person per scan.");
 const stop=useCallback(()=>{
   generation.current++;
   window.clearInterval(timer.current);
   stream.current?.getTracks().forEach(t=>t.stop());
   stream.current=null;
   if(video.current)video.current.srcObject=null;
 },[]);
 useEffect(()=>{
   function pause(){stop();setState("idle");}
   function visibility(){if(document.hidden)pause();}
   document.addEventListener("visibilitychange",visibility);
   window.addEventListener("pagehide",pause);
   return ()=>{stop();document.removeEventListener("visibilitychange",visibility);window.removeEventListener("pagehide",pause);};
 },[stop]);
 async function scan(code:string){
   if(lock.current)return;
   stop();setState("idle");
   if(!validPass(code)){setMessage(messages.invalid);return;}
   lock.current=true;setBusy(true);setMessage("Checking pass…");
   try{setMessage(feedback(await send(id,{op:"qr",request:crypto.randomUUID(),code})));}
   catch(e){setMessage(failure(e));}
   finally{lock.current=false;setBusy(false);}
 }
 async function start(){
   stop();
   const key=generation.current;
   if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
     setMessage("Camera unavailable. Use HTTPS or localhost, or enter a pass manually.");return;
   }
   setState("starting");setMessage("Allow camera access to continue.");
   try{
     const {BrowserQRCodeReader}=await import("@zxing/browser");
     if(key!==generation.current)return;
     const reader=new BrowserQRCodeReader();
     const media=await navigator.mediaDevices.getUserMedia({audio:false,video:camera?{deviceId:{exact:camera}}:{facingMode:{ideal:"environment"}}});
     const v=video.current;
     if(!v||key!==generation.current){media.getTracks().forEach(t=>t.stop());return;}
     stream.current=media;v.srcObject=media;
     await v.play();
     const available=await navigator.mediaDevices.enumerateDevices().catch(()=>[]);
     if(key!==generation.current)return;
     setDevices(available.filter(d=>d.kind==="videoinput"));
     setState("active");setMessage("Centre one QR code in the frame.");
     const canvas=document.createElement("canvas");
     const ctx=canvas.getContext("2d",{willReadFrequently:true});
     if(!ctx)throw Error();
     media.getVideoTracks()[0].onended=()=>{if(key===generation.current){stop();setState("idle");setMessage("Camera disconnected. Retry or use manual entry.");}};
     timer.current=window.setInterval(()=>{
       if(key!==generation.current||document.hidden||!v.videoWidth||v.readyState<2)return;
       const side=Math.min(v.videoWidth,v.videoHeight);
       canvas.width=canvas.height=Math.min(side,800);
       ctx.drawImage(v,(v.videoWidth-side)/2,(v.videoHeight-side)/2,side,side,0,0,canvas.width,canvas.height);
       try{void scan(reader.decodeFromCanvas(canvas).getText());}catch{/* No complete QR in this frame. */}
     },240);
   }catch(e){
     if(key!==generation.current)return;
     stop();setState("idle");setCamera("");
     setMessage(e instanceof DOMException&&e.name==="NotAllowedError"?"Permission denied. Allow camera access and retry.":
       "No usable camera. Check the device and retry, or use manual entry.");
   }
 }
 return <section className="records mx-auto max-w-lg">
  <Link className="underline" href={path(id)}>← Attendance and manual check-in</Link>
  <h1>Scan pass</h1>
  <div role="status" className="border-l-4 border-[#ff5000] bg-black p-4 text-xl font-bold text-white">{message}</div>
  <video ref={video} muted playsInline aria-label="QR viewfinder" className="mx-auto aspect-square w-full max-w-[50dvh] border-4 border-[#ff5000] bg-black object-cover"/>
  {devices.length>1&&<label>Camera<select disabled={busy} value={camera} onChange={e=>{stop();setState("idle");setMessage("Camera changed. Start to resume.");setCamera(e.target.value);}}>
   <option value="">Automatic</option>{devices.map((d,i)=><option key={i} value={d.deviceId}>{d.label||"Camera "+(i+1)}</option>)}</select></label>}
  <button className="text-lg font-bold" disabled={busy} onClick={()=>{if(state==="idle")void start();else{stop();setState("idle");setMessage("Camera stopped.");}}}>
   {state==="idle"?"Start camera / next scan":"Stop scanning"}</button>
  <form autoComplete="off" onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const code=String(new FormData(form).get("code")).trim();form.reset();void scan(code);}}>
   <label>Manual pass entry<input name="code" type="text" spellCheck={false} autoCapitalize="none" autoComplete="off" required maxLength={69} disabled={busy}/></label>
   <button disabled={busy}>Check pass and admit</button>
  </form>
 </section>;
}
