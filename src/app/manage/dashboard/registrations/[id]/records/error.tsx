"use client";

export default function RecordsError({retry}:{retry:()=>void}) {
  return <section className="desk-panel">
    <h2 role="alert">Participant records are unavailable</h2>
    <p>Check your connection and event access before retrying.</p>
    <button type="button" className="button" onClick={()=>retry()}>Retry</button>
  </section>;
}
