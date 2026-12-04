import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import type {Tx} from './database.ts';
import {requireThat,ShopError} from './security.ts';
function bucket(){
 const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY,name=process.env.SUPABASE_STORAGE_BUCKET;
 if(!name)return null;
 requireThat(url&&key,'Configure server-side media storage credentials.',503);
 return createClient(url,key,{auth:{persistSession:false}}).storage.from(name);
}
export async function saveImage(t:Tx,buffer:Buffer){
 let packed:Buffer;
 try{
  const image=sharp(buffer,{limitInputPixels:24000000,failOn:'error'});
  const info=await image.metadata();
  requireThat(['png','jpeg','webp'].includes(info.format||''),'Unsupported image format.');
  packed=await image.rotate().resize({width:2000,height:2000,fit:'inside',withoutEnlargement:true}).webp({quality:88}).toBuffer();
 }catch{throw new ShopError('Choose a valid JPEG, PNG or WebP image under 24 megapixels.')}
 const storage=bucket();
 let key:string|null=null;
 if(storage){
  key='catalogue/'+createHash('sha256').update(packed).digest('hex')+'.webp';
  const {error}=await storage.upload(key,packed,{contentType:'image/webp',upsert:true});
  requireThat(!error,'Could not save the image to the configured storage bucket.',502);
 }
 const v=await t.one("INSERT INTO media(mime,bytes,object_key) VALUES('image/webp',$1,$2) RETURNING id",[storage?Buffer.alloc(0):packed,key]);
 return {image:'/api/images/'+v!.id};
}
export async function imageBytes(bytes:Uint8Array,objectKey:string|null){
 if(!objectKey)return new Uint8Array(bytes);
 const storage=bucket();requireThat(storage,'Media storage is unavailable.',503);
 const {data,error}=await storage.download(objectKey);requireThat(data&&!error,'Image unavailable.',404);return new Uint8Array(await data.arrayBuffer());
}
