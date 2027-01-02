export type SyncMode="manual"|"backfill"|"resume";
export type Control={
  connection:string;version:number;revision:string;ticket:string|null;run:string|null;unresolved:number;
  kind:string|null;attempted:string|null;outcome:string|null;leased:boolean;resume:boolean;
};
export type Run={
  id:string;started:string;attempted:string;finished:string|null;kind:string;outcome:string;
  error:string|null;pages:number;retries:number;examined:number;added:number;edited:number;
  skipped:number;flagged:number;failures:number;current_source:boolean;
};
export type Preview={id:string;label:string|null;email:string|null;size:number|null;
  submitted:string;state:string;reasons:string[]|null};
export type SyncView={
  title:string;owner:boolean;operate:boolean;preview:boolean;mapping:boolean;
  form:string|null;ready:boolean;total:number;review:number;records:Preview[]|null;
  history:Run[]|null;last:string|null;control:Control|null;
};
export const recovery:Record<string,string>={
  STRUCTURE:"Structure changed. Refresh the mapping and resolve review items.",
  CONFIG_CHANGED:"Configuration changed. Check the active source and start a fresh run.",
  AUTHORIZATION:"Ask the Owner to test Google authorization.",
  PERMISSION:"Restore access for the dedicated Google account.",
  LOST:"Check whether the form still exists and is shared.",
  INVALID:"Check the source and Google API configuration.",
  CURSOR:"Pagination expired. Retry to rescan the same window.",
  MALFORMED:"The page could not be verified. Retry the same page.",
  ACCESS_CHANGED:"The operator lost access. An authorized organizer can resume.",
  UNRESOLVED:"Scan ended with unresolved submissions. Repair the source and retry the same window or ask the Owner to rescan.",
  QUOTA:"Google quota reached. Wait before retrying.",
  UNAVAILABLE:"Google verification unavailable. Retry later.",
  STORAGE:"Batch not confirmed. Refresh and retry after the lease expires.",
  RESTARTED:"A new historical scan superseded this run."
};
