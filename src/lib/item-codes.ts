// Priority: the model occupies six digits. Color has variable length;
// do not infer a two-digit color or alter the original order/export code.
export function isCentralCode(value:unknown):boolean {
 return /^\d{6}$/.test(String(value??'').trim());
}
export function isCentralMarker(value:unknown):boolean {
 return /^(?:v|כן|yes|y|true|1|✓|✔|☑|√)$/u.test(String(value??'').trim().normalize('NFKC').toLowerCase());
}
export function isParentSku(skuValue:unknown,codeValue:unknown):boolean {
 const sku=String(skuValue??'').trim(),code=String(codeValue??'').trim();
 return isCentralCode(sku)||isCentralCode(code)||!!(sku&&sku===code&&/^\d{6}(?:[-–—]?[a-zA-Z0-9]+)?$/.test(code));
}
export function modelFromCode(code:string):string {
 return /^(\d{6})(?:[-–—]?[a-zA-Z0-9]+)$/.exec(code.trim())?.[1]||/^(.+)[-–—][^-–—]+$/.exec(code)?.[1]||'';
}
// Photos use only the six-digit model and color. Priority may insert B or S
// between those two fields; remove that marker ONLY for photo matching.
// Keep the exact source model-color intact in the catalog, orders, and XLSX.
export function modelColorKey(value:unknown):string {
 const code=String(value??'').trim();
 const marked=/^(\d{6})[-–—]?[BS][-–—]?([a-zA-Z0-9]+)$/i.exec(code);
 if(marked)return marked[1]+marked[2];
 const dashed=/^(\d{6})[-–—]([a-zA-Z0-9]+)$/.exec(code);
 return dashed?dashed[1]+dashed[2]:code;
}
/** Items with the same key are one shoe in one color: 272310B10 and 272310S10 differ only in size range. */
export const shoeKey = (m:{id:string;sku:string|null}):string => m.sku?modelColorKey(m.sku):m.id;
/** One entry per shoe, holding all of its size ranges in their original order. */
export function groupShoes<T extends {id:string;sku:string|null}>(items:T[]):T[][] {
 const groups=new Map<string,T[]>();
 for(const m of items){const g=groups.get(shoeKey(m));if(g)g.push(m);else groups.set(shoeKey(m),[m]);}
 return [...groups.values()];
}
export const joinCodes = (group:{sku:string|null}[]):string|null => group.map(m=>m.sku).filter(Boolean).join(' / ')||null;
export function photoCodeCandidates(value:string):string[] {
 const code=value.trim(),key=modelColorKey(code),m=/^(\d{6})([a-zA-Z0-9]+)$/.exec(key);
 // Prefer an exact uploaded filename, then the standard model-color image.
 return [...new Set(m?[code,m[1]+'-'+m[2],key]:[code,key])];
}
export function alternatePhotoCode(value:string):string {
 return photoCodeCandidates(value).find(c=>c!==value.trim())||value.trim();
}
