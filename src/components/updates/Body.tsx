export function Body({ text }: { text: string }) {
  return <div style={{overflowWrap:"anywhere",whiteSpace:"pre-line"}}>
    {text.replaceAll("\r","").split(/\n{2,}/).map((block,i)=>{
      const lines = block.split("\n");
      const ordered = lines.every(line=>/^\d+[.)]\s/.test(line));
      if (ordered || lines.every(line=>/^[-*•]\s/.test(line))) {
        const List = ordered ? "ol" : "ul";
        return <List key={i} style={{listStyle:ordered?"decimal":"disc",paddingInlineStart:"1.4em",marginBlock:"1em"}}>
          {lines.map((line,j)=><li key={j}>{line.replace(/^(?:\d+[.)]|[-*•])\s/,"")}</li>)}</List>;
      }
      return <p key={i} style={{marginBlock:"1em"}}>{block}</p>;
    })}
  </div>;
}
