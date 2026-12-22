/* eslint-disable @typescript-eslint/no-explicit-any -- ported XLSX/ZIP parser from papaya-franchise-orders-2027 as-is */
import {isCentralMarker,isParentSku,modelFromCode} from './item-codes';
export type Product={code:string,model:string,description:string,family:string,gender:string,sizes:string,pairs:number,series:string,skus:string[],photo?:string|null};
type Entry={name:string,method:number,flags:number,compressed:number,size:number,offset:number};
const decoder=new TextDecoder(),encoder=new TextEncoder();
function view(a:ArrayBuffer){return new DataView(a)}
export async function zipEntries(file:Blob):Promise<Entry[]>{
 const tail=await file.slice(Math.max(0,file.size-65557)).arrayBuffer(),v=view(tail);let e=-1;for(let p=tail.byteLength-22;p>=0;p--){if(v.getUint32(p,true)===0x06054b50){e=p;break}}
 if(e<0)throw Error('לא נמצא מבנה ZIP תקין');const n=v.getUint16(e+10,true),sz=v.getUint32(e+12,true),off=v.getUint32(e+16,true);if(n===65535||sz===4294967295||off===4294967295)throw Error('ארכיון ZIP64 אינו נתמך. ניתן להעלות את התיקייה או לחלק את ה-ZIP.');const cd=await file.slice(off,off+sz).arrayBuffer(),c=view(cd),result:Entry[]=[];let p=0;
 for(let i=0;i<n;i++){if(c.getUint32(p,true)!==0x02014b50)throw Error('ארכיון פגום');const flags=c.getUint16(p+8,true),method=c.getUint16(p+10,true),compressed=c.getUint32(p+20,true),size=c.getUint32(p+24,true),nl=c.getUint16(p+28,true),el=c.getUint16(p+30,true),cl=c.getUint16(p+32,true),offset=c.getUint32(p+42,true);const name=decoder.decode(new Uint8Array(cd,p+46,nl));result.push({name,method,flags,compressed,size,offset});p+=46+nl+el+cl}return result;
}
export async function unzipEntry(file:Blob,e:Entry):Promise<Blob>{
 if(e.flags&1)throw Error('ZIP מוצפן אינו נתמך');const h=view(await file.slice(e.offset,e.offset+30).arrayBuffer());if(h.getUint32(0,true)!==0x04034b50)throw Error('קובץ ZIP פגום');const start=e.offset+30+h.getUint16(26,true)+h.getUint16(28,true);const data=file.slice(start,start+e.compressed);if(e.method===0)return data;if(e.method!==8)throw Error('שיטת דחיסה אינה נתמכת');const b=await new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw' as any))).blob();if(b.size!==e.size)throw Error('גודל קובץ מחולץ אינו תקין');return b;
}
function xml(s:string){const d=new DOMParser().parseFromString(s,'application/xml');if(d.querySelector('parsererror'))throw Error('קובץ Excel לא תקין');return d}
const tags=(el:Document|Element,tag:string)=>Array.from(el.getElementsByTagNameNS('*',tag));
function csv(text:string):string[][]{
 text=text.replace(/^\uFEFF/,'');const first=text.split(/\r?\n/)[0]||'';const delim=['\t',';',','].sort((a,b)=>first.split(b).length-first.split(a).length)[0];const rows:string[][]=[];let row:string[]=[],field='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++}else quoted=!quoted}else if(c===delim&&!quoted){row.push(field);field=''}else if(c==='\n'&&!quoted){row.push(field.replace(/\r$/,''));rows.push(row);row=[];field=''}else field+=c}if(row.length||field){row.push(field.replace(/\r$/,''));rows.push(row)}return rows.filter(r=>r.some(Boolean))
}
export async function spreadsheet(file:File):Promise<string[][]>{
 if(/\.(csv|tsv|txt)$/i.test(file.name))return csv(await file.text());
 if(!/\.xlsx$/i.test(file.name))throw Error('יש להעלות Excel מסוג XLSX או CSV');
 const entries=await zipEntries(file);async function read(name:string){const e=entries.find(x=>x.name===name);return e?await (await unzipEntry(file,e)).text():''}
 const shared=await read('xl/sharedStrings.xml'),strings=shared?tags(xml(shared),'si').map(si=>tags(si,'t').map(t=>t.textContent||'').join('')):[];
 let sheetName='xl/worksheets/sheet1.xml';const wb=await read('xl/workbook.xml'),rels=await read('xl/_rels/workbook.xml.rels');if(wb&&rels){const sheet=tags(xml(wb),'sheet')[0];const id=sheet?.getAttribute('r:id');const rel=tags(xml(rels),'Relationship').find(r=>r.getAttribute('Id')===id);const target=rel?.getAttribute('Target');if(target)sheetName=target.startsWith('/')?target.slice(1):'xl/'+target}
 const ss=await read(sheetName);if(!ss)throw Error('לא נמצאו נתונים בגיליון הראשון');const out:string[][]=[];for(const row of tags(xml(ss),'row')){const a:string[]=[];for(const cell of tags(row,'c')){const r=cell.getAttribute('r')||'A1',letters=r.match(/^[A-Z]+/)?.[0]||'A';let idx=0;for(const c of letters)idx=idx*26+c.charCodeAt(0)-64;idx--;const t=cell.getAttribute('t'),v=tags(cell,'v')[0]?.textContent||'';a[idx]=t==='s'?strings[Number(v)]||'':t==='inlineStr'?tags(cell,'t').map(x=>x.textContent||'').join(''):v}if(a.some(Boolean))out.push(Array.from({length:a.length},(_,i)=>a[i]||''))}return out;
}
export const fields=[
 ['sku','מק"ט',['מק"ט','מקט','מק״ט','SKU','מספר פריט']],
 ['center','פריט מרכז (סימון V / כן)',['פריט מרכז','פריט מרכזי','central item','is parent','is master']],
 ['model','דגם (אופציונלי)',['דגם','מספר דגם','model']],
 ['code','דגם-צבע',['דגם-צבע','דגם/צבע','דגם צבע','modelcolor','model-color']],
 ['sizes','טווח מידות',['טווח מידות לפריט','טווח מידות','מידות','sizes']],
 ['description','תיאור הפריט',['תאור הפריט','תיאור הפריט','תאור','תיאור','description']],
 ['family','משפחה',['משפחה של הפריט','משפחה','משפחת פריט','family']],
 ['gender','מין',['מין','מגדר','gender','מין הפריט']],
 ['series','סדרת רשת / זוגות בקרטון',['סדרת רשת','כמות בקרטון','זוגות בקרטון','סדרה','pairs','carton']],
] as const;
const norm=(s:string)=>s.toLowerCase().replace(/[\s\-–—_/״"'׳]/g,'');
export function mapping(headers:string[]){return Object.fromEntries(fields.map(([id,,names])=>[id,headers.findIndex(h=>names.some(n=>norm(h)===norm(n)))])) as Record<string,number>}
export function productsFrom(rows:string[][],map:Record<string,number>):{products:Product[],warnings:string[]}{
 const items=new Map<string,Product>(),warnings:string[]=[];let skipped=0,centralSkipped=0;const get=(r:string[],k:string)=>String(r[map[k]]||'').trim();
 for(const r of rows){const center=get(r,'center'),code=get(r,'code'),sku=get(r,'sku'),family=get(r,'family');if(isCentralMarker(center)||isParentSku(sku,code)){centralSkipped++;continue}if(!sku||!code||!family||/^(סה.?כ|סך הכל|total)$/i.test(code)){skipped++;continue}const series=get(r,'series'),match=series.match(/^\s*(\d+)\s*(?:זוגות?|יחידות?|יח['׳]?)?\s*$/),pairs=match?Number(match[1]):0;const ex=items.get(code);const p:Product={code,model:modelFromCode(code)||get(r,'model'),description:get(r,'description'),family,gender:get(r,'gender')||'לא צוין',sizes:get(r,'sizes'),pairs:pairs>0&&pairs<=10000?pairs:0,series,skus:sku?[sku]:[]};
 if(ex){if(sku&&!ex.skus.includes(sku))ex.skus.push(sku);if(ex.pairs!==p.pairs||ex.family!==p.family||ex.gender!==p.gender){ex.pairs=0;warnings.push('נתונים לא אחידים עבור '+code)}if(!ex.description)ex.description=p.description;}else items.set(code,p);
 }
 if(centralSkipped)warnings.push(centralSkipped+' שורות של פריטי מרכז או פריטים ללא מידה דולגו ולא ייובאו.');
 if(skipped)warnings.push(skipped+' שורות ללא מק״ט, דגם-צבע או משפחה / שורות סיכום לא יובאו.');
 return {products:[...items.values()].sort((a,b)=>a.family.localeCompare(b.family,'he')||a.gender.localeCompare(b.gender,'he')||a.code.localeCompare(b.code)),warnings:[...new Set(warnings)]}
}
function escapeXML(s:unknown){return String(s??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function crc32(b:Uint8Array){let c=0xffffffff;for(const x of b){c^=x;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}
function zipStore(files:Record<string,string>){const chunks:Uint8Array[]=[],central:Uint8Array[]=[];let offset=0,cdsize=0;for(const [name,txt] of Object.entries(files)){const n=encoder.encode(name),d=encoder.encode(txt),crc=crc32(d),l=new Uint8Array(30+n.length),v=new DataView(l.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,crc,true);v.setUint32(18,d.length,true);v.setUint32(22,d.length,true);v.setUint16(26,n.length,true);l.set(n,30);chunks.push(l,d);const c=new Uint8Array(46+n.length),w=new DataView(c.buffer);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint32(16,crc,true);w.setUint32(20,d.length,true);w.setUint32(24,d.length,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);c.set(n,46);central.push(c);offset+=l.length+d.length;cdsize+=c.length}const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,central.length,true);e.setUint16(10,central.length,true);e.setUint32(12,cdsize,true);e.setUint32(16,offset,true);return new Blob([...chunks,...central,end] as BlobPart[],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
export function downloadXlsx(name:string,rows:(string|number)[][]){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
 const content='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="'+ns+'"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><cols><col min="1" max="1" width="25" customWidth="1"/><col min="2" max="2" width="20" customWidth="1"/></cols><sheetData>'+rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((c,j)=>typeof c==='number'?'<c r="'+String.fromCharCode(65+j)+(i+1)+'"><v>'+c+'</v></c>':'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+escapeXML(c)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>';
 const blob=zipStore({'[Content_Types].xml':'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>','_rels/.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>','xl/workbook.xml':'<?xml version="1.0"?><workbook xmlns="'+ns+'" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="הזמנה" sheetId="1" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':content});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name.replace(/[\\/:*?"<>|]/g,'-')+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
