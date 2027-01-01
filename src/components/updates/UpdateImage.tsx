"use client";
import Image from "next/image";
import { useState } from "react";

export function UpdateImage({src,alt,fill=false,eager=false}: {src:string;alt:string;fill?:boolean;eager?:boolean}) {
  const [failed,setFailed] = useState("");
  if (src===failed) return <span className="technical">UDVAB 3.0 / Image unavailable</span>;
  return <Image unoptimized src={src} alt={alt} loading={eager?"eager":"lazy"}
    {...(fill ? {fill:true} : {width:1600,height:900})}
    style={fill ? undefined : {width:"100%",height:"auto"}} onError={()=>setFailed(src)} />;
}
