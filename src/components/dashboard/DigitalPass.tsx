"use client";
import {QRCodeSVG} from "qrcode.react";
import {displayTime} from "@/lib/events/management";
import {preview} from "@/lib/attendance";

export function DigitalPass({event,start,venue,participant,team,reference,code,expires}:{
 event:string;start:string|null;venue:string|null;participant:string;team?:string|null;reference?:string;code:string;expires?:string
}){
 return <article className="mx-auto w-full max-w-sm border border-black bg-[#faf9f6] text-black">
  <header className="bg-[#101010] p-4 text-white"><strong className="text-xl">UDVAB <span className="text-[#ff5000]">3.0</span></strong>
   <p className="technical">{code===preview?"PREVIEW · INVALID":"ISSUED · Until "+displayTime(expires)}</p></header>
  <div className="p-4"><h2>{event}</h2><p>{displayTime(start)} · {venue||"Venue pending"}</p>
   <QRCodeSVG value={code} size={280} marginSize={4} level="M" title="Individual entry code" className="mx-auto my-4 h-auto max-w-full"/>
   <strong>{participant}</strong><p>{team}</p><small className="break-all">{reference}</small>
  </div>
 </article>;
}
