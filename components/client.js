'use client';
export async function api(path,data) {
  const res=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store'});
  const body=await res.json();
  if (!res.ok) {const e=Error(body.error||'Request failed');e.fields=body.fields;e.status=res.status;throw e;}
  return body;
}
