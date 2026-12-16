import type {Point} from "./geo";

export type Storefront = {
  placeId:string; footprint:string; image:string; point:Point; yaw:number; height:number; width:number; signHeight:number;
  source:{author:string;licence:string;reference:string;capturedAt:string;reviewedBy:string};
};
const assetRoot=(process.env.NEXT_PUBLIC_ASSET_URL||"").replace(/\/$/,"");
export const storefrontRoot=`${assetRoot}/v4/storefronts`;
let request:Promise<Storefront[]>|undefined;

export function loadStorefronts(){
  return request??=fetch(`${storefrontRoot}/manifest.json`).then(async response=>{
    if(!response.ok)throw Error("Storefront catalogue unavailable");
    const data=await response.json();
    if(data.schema!==1||!Array.isArray(data.storefronts)||data.storefronts.length>250)throw Error("Invalid storefront catalogue");
    return (data.storefronts as Storefront[]).filter(item=>item&&/^[a-f0-9]{32}\.webp$/.test(item.image)&&
      Array.isArray(item.point)&&item.point.length===2&&[...item.point,item.yaw,item.height,item.width,item.signHeight].every(Number.isFinite)&&
      item.height>=.6&&item.height<=9&&item.width>.1&&item.width<=7&&item.signHeight>.05&&item.signHeight<=3&&item.source?.reference);
  }).catch(error=>{request=undefined;throw error;});
}
