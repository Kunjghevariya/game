const angle = (x,z) => Math.atan2(x,z);
const wrap = value => Math.atan2(Math.sin(value),Math.cos(value));
const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const nodeKey = (x,z) => `${Math.round(x*.72)},${Math.round(z*.72)}`;
const transition = (from,to) => `${from.id}>${to.id}`;
const laneBuckets=new WeakMap(),continuations=new WeakMap();
const laneCell=43;

function laneIndex(lanes){
  const prior=laneBuckets.get(lanes);
  if(prior)return prior;
  const buckets=new Map();
  for(const lane of lanes){
    const key=`${Math.floor(lane.from.x/laneCell)},${Math.floor(lane.from.z/laneCell)}`;
    const bucket=buckets.get(key)??[];
    if(!buckets.has(key))buckets.set(key,bucket);
    bucket.push(lane);
  }
  laneBuckets.set(lanes,buckets);
  return buckets;
}

class Queue {
  items=[];
  push(entry){
    const list=this.items;
    let index=list.length;
    list.push(entry);
    while(index>0){
      const parent=(index-1)>>1;
      if(list[parent].priority<=entry.priority)break;
      list[index]=list[parent];index=parent;
    }
    list[index]=entry;
  }
  pop(){
    const list=this.items,first=list[0],entry=list.pop();
    if(!list.length||!entry)return first;
    let index=0;
    while(index*2+1<list.length){
      let child=index*2+1;
      if(child+1<list.length&&list[child+1].priority<list[child].priority)child++;
      if(list[child].priority>=entry.priority)break;
      list[index]=list[child];index=child;
    }
    list[index]=entry;return first;
  }
}

export function tourNetwork(roads){
  const nodes=new Map(),lanes=[];
  function find(x,z,y){
    const id=nodeKey(x,z), levels=nodes.get(id)??[];
    const existing=levels.find(node=>Math.abs(node.y-y)<=.42);
    if(existing)return existing;
    const node={id:`${id},${levels.length}`,x,z,y,out:[]};
    levels.push(node);nodes.set(id,levels);
    return node;
  }
  function link(from,to,road){
    if(from===to)return;
    const edge={id:lanes.length,from,to,yaw:angle(to.x-from.x,to.z-from.z),length:distance(from,to),road};
    from.out.push(edge);lanes.push(edge);
  }
  for(const road of roads){
    const [x,z,xx,zz,width,y,yy,rank,oneWay]=road;
    if(rank<0||width<3.65||Math.hypot(x-xx,z-zz)<1.35)continue;
    const a=find(x,z,y),b=find(xx,zz,yy);
    link(a,b,road);if(!oneWay)link(b,a,road);
  }
  return lanes;
}

function project(x,z,a,b){
  const dx=b.x-a.x,dz=b.z-a.z;
  const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz),0,1);
  return {t,distance:Math.hypot(x-a.x-t*dx,z-a.z-t*dz)};
}

function closest(lanes,pose){
  const entries=[];
  const buckets=laneIndex(lanes),x=Math.floor(pose.x/laneCell),z=Math.floor(pose.z/laneCell);
  for(let i=x-1;i<=x+1;i++)for(let j=z-1;j<=z+1;j++)for(const lane of buckets.get(`${i},${j}`)??[]){
    if(Math.abs(lane.from.x-pose.x)>laneCell||Math.abs(lane.from.z-pose.z)>laneCell)continue;
    const hit=project(pose.x,pose.z,lane.from,lane.to);
    const heading=Math.abs(wrap(lane.yaw-pose.yaw));
    if(hit.distance>lane.road[4]*.65||heading>1.18)continue;
    const score=hit.distance+heading*11+Math.abs((pose.y??0)-lane.from.y)*1.8;
    entries.push({lane,score,t:hit.t});
  }
  return entries.sort((a,b)=>a.score-b.score||a.lane.id-b.lane.id).slice(0,5);
}

function canContinue(edge,minimumRank){
  let result=continuations.get(edge);
  if(!result){result=new Map();continuations.set(edge,result);}
  if(result.has(minimumRank))return result.get(minimumRank);
  const seen=new Set([edge.id]), queue=[{edge,distance:0}];
  for(let index=0;index<Math.min(90,queue.length);index++){
    const current=queue[index];
    if(current.distance>=140&&distance(edge.to,current.edge.to)>=75){result.set(minimumRank,true);return true;}
    for(const next of current.edge.to.out){
      if(seen.has(next.id)||next.to===current.edge.from||next.road[7]<minimumRank||Math.abs(wrap(next.yaw-current.edge.yaw))>2.57)continue;
      seen.add(next.id);
      queue.push({edge:next,distance:current.distance+next.length});
    }
  }
  result.set(minimumRank,false);
  return false;
}

function routeFrom(first,goal,banned,minimumRank,through){
  const frontier=new Queue(), seen=new Map(), predecessor=new Map();
  seen.set(first.id,0);
  frontier.push({edge:first,cost:0,priority:0});
  let visited=0, best=Infinity, end;
  while(frontier.items.length&&visited<25000){
    const {edge,cost,priority}=frontier.pop();
    if(cost!==seen.get(edge.id))continue;
    if(priority>best)break;
    visited++;
    const left=distance(edge.to,goal);
    if(edge!==first&&left<110&&edge.road[7]>=1&&edge.to.y<1&&cost+left*2.1<best&&(!through||canContinue(edge,minimumRank))){
      end=edge;best=cost+left*2.1;
    }
    for(const next of edge.to.out){
      if(next.to===edge.from||banned.has(next.id)||banned.has(transition(edge,next))||next.road[7]<minimumRank)continue;
      const turn=Math.abs(wrap(next.yaw-edge.yaw));
      if(turn>2.57)continue;
      const weight=next.length*(1+.18*Math.max(0,4-next.road[7])+(next.road[4]<6?.7:0))+(turn>.42?turn*11:0)+turn*Math.max(0,8-next.road[4])*5;
      const attempt=cost+weight;
      if(attempt>=(seen.get(next.id)??Infinity))continue;
      seen.set(next.id,attempt);predecessor.set(next.id,edge);
      frontier.push({edge:next,cost:attempt,priority:attempt+Math.max(0,distance(next.to,goal)-85)});
    }
  }
  if(!end)return null;
  const result=[];
  for(let item=end;item;item=predecessor.get(item.id))result.push(item);
  return result.reverse();
}

const shift = (lane,point,lateral) => {
  // A wide one-way segment has room to pass queued traffic on its right.
  const width=lane.road[4];
  const offset=lateral??width*(lane.road[8]?(width>=8.6?-.16:.10):.195);
  return {x:point.x+Math.cos(lane.yaw)*offset,z:point.z-Math.sin(lane.yaw)*offset};
};

function interpolate(a,b,t){return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};}

export function tourPath(lanes,pose,goal,banned=new Set(),clearance,minimumRank=0,through=false){
  const avoided=new Set(banned);
  for(let attempt=0;attempt<14;attempt++){
    const plan=buildPath(lanes,pose,goal,avoided,clearance,minimumRank,through);
    if(!plan||!plan.obstruction)return plan;
    avoided.add(plan.obstruction);
  }
  return null;
}

function buildPath(lanes,pose,goal,banned,clearance,minimumRank,through){
  const candidates=closest(lanes,pose);
  let start,route;
  for(const choice of candidates){
    route=routeFrom(choice.lane,goal,banned,minimumRank,through);
    if(route){start=choice;break;}
  }
  if(!start||!route)return null;
  const points=[];
  function pickOffset(edge,from,to){
    if(!clearance)return undefined;
    const w=edge.road[4],preferred=edge.road[8]?(w>=8.6?-.16:.10):.195;
    let choice;
    for(const multiple of [preferred,.10,0,-.10,-.19,.26,-.26]){
      const offset=w*multiple;
      const steps=Math.max(2,Math.ceil((to-from)*edge.length/1.65));
      let margin=3,headroom=3;
      for(let i=0;i<=steps;i++){
        const t=from+(to-from)*i/steps,point=shift(edge,interpolate(edge.from,edge.to,t),offset);
        const y=edge.from.y+(edge.to.y-edge.from.y)*t;
        margin=Math.min(margin,clearance(point.x,point.z,y));
        headroom=Math.min(headroom,clearance(point.x,point.z,y,true));
      }
      const score=Math.min(1.2,margin)*2+clamp(headroom,-1.6,1.2)*.8-Math.abs(multiple-preferred)*.4;
      if(!choice||score>choice.score)choice={offset,score,margin,headroom};
    }
    return choice;
  }
  let lastOffset;
  function push(point,edge){
    const prev=points.at(-1),length=prev?distance(point,prev):0;
    if(prev&&length<.14)return;
    points.push({...point,d:(prev?.d??0)+length,id:edge.id,rank:edge.road[7],width:edge.road[4],oneway:edge.road[8]});
  }
  for(let i=0;i<route.length;i++){
    const edge=route[i],last=route[i-1],next=route[i+1];
    const trim=(other)=>other?Math.min(6.6,edge.length*.36,other.length*.36):0;
    const from=i===0?start.t:trim(last)/edge.length,to=1-trim(next)/edge.length;
    const lane=pickOffset(edge,Math.min(from,to),Math.max(from,to));
    if(lane&&(lane.margin<.89||lane.headroom<0)&&i>0)return {obstruction:edge.id};
    const offset=lane?.offset;
    const begin=shift(edge,interpolate(edge.from,edge.to,from),offset);
    const finish=shift(edge,interpolate(edge.from,edge.to,to),offset);
    if(last){
      const previous=points.at(-1);
      const center=interpolate(shift(last,edge.from,lastOffset),shift(edge,edge.from,offset),.5);
      const endY=edge.from.y+(edge.to.y-edge.from.y)*from;
      const controls=[center,edge.from,shift(last,edge.from,lastOffset),shift(edge,edge.from,offset)];
      const arc=controls.map(control=>turnArc(previous,control,begin)).find(points=>!clearance||points.every((point,index)=>{
        const y=previous.y+(endY-previous.y)*(index+1)/points.length;
        if(clearance(point.x,point.z,y)<.89||clearance(point.x,point.z,y,true)<0)return false;
        if(!through)return true;
        const a=points[index-1]??previous, b=points[index+1]??begin;
        const length=distance(a,b);
        if(length<.1)return true;
        const fx=(b.x-a.x)/length, fz=(b.z-a.z)/length;
        return [-2,2].every(offset=>clearance(point.x+fx*offset,point.z+fz*offset,y)>=.93);
      }));
      if(!arc)return {obstruction:transition(last,edge)};
      for(const point of arc)push({...point,y:endY},edge);
    }else push({...begin,y:edge.from.y+(edge.to.y-edge.from.y)*from},edge);
    const count=Math.max(1,Math.ceil(distance(begin,finish)/2.4));
    for(let step=1;step<=count;step++){
      const fraction=step/count, t=from+(to-from)*fraction;
      push({...interpolate(begin,finish,fraction),y:edge.from.y+(edge.to.y-edge.from.y)*t},edge);
    }
    lastOffset=offset;
  }
  return {points,end:route.at(-1).to,length:points.at(-1).d};
}

export function turnArc(begin,control,end){
  const count=Math.max(3,Math.ceil((distance(begin,control)+distance(control,end))/.85));
  return Array.from({length:count},(_,index)=>{
    const t=(index+1)/count;
    return interpolate(interpolate(begin,control,t),interpolate(control,end,t),t);
  });
}

export function followTour(path,pose,state,clearance){
  const {points}=path;
  let best=Infinity, along=0, found=state.index;
  const from=Math.max(0,state.index-8),to=Math.min(points.length-1,state.index+22);
  for(let i=from;i<to;i++){
    const hit=project(pose.x,pose.z,points[i],points[i+1]);
    if(hit.distance<best){
      best=hit.distance;
      along=points[i].d+(points[i+1].d-points[i].d)*hit.t;
      found=i;
    }
  }
  state.index=found;
  const seek=distance=>{
    const target=along+distance;
    let index=found;
    while(index<points.length-2&&points[index+1].d<target)index++;
    return interpolate(points[index],points[index+1],clamp((target-points[index].d)/(points[index+1].d-points[index].d),0,1));
  };
  const lane=points[found],width=lane.width;
  const target=seek((width<7?2.5:3.2)+Math.min(9,pose.speed*.16));
  const look=seek(13+pose.speed*.18);
  const forwardX=Math.sin(pose.yaw),forwardZ=Math.cos(pose.yaw);
  const relative=(pose.traffic??[]).filter(vehicle=>Math.abs(vehicle.y-(pose.y??0))<2.5).map(vehicle=>{
    const dx=vehicle.x-pose.x,dz=vehicle.z-pose.z;
    return {...vehicle,ahead:dx*forwardX+dz*forwardZ,side:dx*forwardZ-dz*forwardX};
  });
  const leader=relative.filter(vehicle=>vehicle.ahead>0&&vehicle.ahead<22&&Math.abs(vehicle.side)<2.15).sort((a,b)=>a.ahead-b.ahead)[0];
  const tangent=angle(look.x-target.x,look.z-target.z);
  const lateral=lane.oneway?.85:-Math.min(3.4,width*.31);
  const canPass=width>=8.6&&Math.abs(wrap(tangent-pose.yaw))<.38&&
    !relative.some(vehicle=>vehicle!==leader&&vehicle.ahead> -5&&vehicle.ahead<21&&vehicle.side*Math.sign(lateral)>1.4&&vehicle.side*Math.sign(lateral)<5)&&
    (!clearance||[target,look].every(point=>{
      const x=point.x+Math.cos(tangent)*lateral,z=point.z-Math.sin(tangent)*lateral;
      return clearance(x,z,lane.y??0)>=1.25&&clearance(x,z,lane.y??0,true)>=.25;
    }));
  if(leader&&leader.speed<2.8&&leader.ahead<13&&canPass&&!state.passingUntil)state.passingUntil=along+17;
  if(state.passingUntil&&(!canPass||along>=state.passingUntil))state.passingUntil=0;
  const passing=Boolean(state.passingUntil);
  const bias=passing?lateral:0;
  target.x+=Math.cos(tangent)*bias;
  target.z-=Math.sin(tangent)*bias;
  const error=wrap(angle(target.x-pose.x,target.z-pose.z)-pose.yaw);
  const turn=wrap(tangent-pose.yaw);
  const limit=lane.rank>=3?38:width<6?21:29;
  const remaining=path.length-along;
  const pace=remaining<8?13:Math.abs(error)>.72?8.5:Math.abs(error)>.42||Math.abs(turn)>1?13:Math.abs(turn)>.5?18:limit;
  const safeGap=leader?Math.max(0,(leader.ahead-5.9)*2.1+leader.speed*3.5):Infinity;
  const targetSpeed=Math.min(pace,passing?19:safeGap);
  const throttle=targetSpeed<1?0:clamp(.28+(targetSpeed-pose.speed)*.07,0,.72);
  /** @type {[number,number,number,boolean]} */
  const control=[clamp(error*1.85,-1,1),throttle,0,targetSpeed<1||pose.speed>targetSpeed+3];
  return {remaining,edge:lane.id,offset:best,leader,passing,control};
}

export function tourClearance(city,loadSector){
  const sectors=new Map(),locations=new Set(city.chunks),side=city.chunkSize;
  const reach=3,bucketSize=16,empty=new Map();
  const bucket=value=>Math.floor(value/bucketSize);
  const box=ring=>ring.reduce(([left,top,right,bottom],[x,z])=>[Math.min(left,x),Math.min(top,z),Math.max(right,x),Math.max(bottom,z)],
    [Infinity,Infinity,-Infinity,-Infinity]);
  function add(index,item,[left,top,right,bottom]){
    for(let x=bucket(left);x<=bucket(right);x++)for(let z=bucket(top);z<=bucket(bottom);z++){
      const key=`${x}_${z}`;
      if(!index.has(key))index.set(key,[]);
      index.get(key).push(item);
    }
  }
  function local(cell){
    if(!locations.has(cell))return {buildings:empty,decks:empty};
    if(!sectors.has(cell)){
      const data=loadSector(cell);
      const buildings=new Map(),decks=new Map();
      for(const [height,,rings] of data.b){
        const [left,top,right,bottom]=box(rings[0]);
        const bounds=[left-reach,top-reach,right+reach,bottom+reach];
        add(buildings,{height,rings,bounds},bounds);
      }
      for(const road of data.r){
        const [x0,z0,x1,z1,width,from,to,rank]=road;
        if(rank<0||(from<=.27&&to<=.27))continue;
        // Deck slabs are wider than the centerline road to carry the curbs.
        const half=(width+(rank>=2?3:1.6))*.5;
        const margin=half+reach;
        add(decks,{road,half},[Math.min(x0,x1)-margin,Math.min(z0,z1)-margin,Math.max(x0,x1)+margin,Math.max(z0,z1)+margin]);
      }
      sectors.set(cell,{buildings,decks});
      if(sectors.size>64)sectors.delete(sectors.keys().next().value);
    }
    return sectors.get(cell);
  }
  function ringTest(x,z,ring,limit){
    let enclosed=false,margin=limit;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const [a,b]=ring[j],[c,d]=ring[i],dx=c-a,dz=d-b;
      if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)enclosed=!enclosed;
      const t=clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1),0,1);
      margin=Math.min(margin,Math.hypot(x-a-t*dx,z-b-t*dz));
    }
    return {enclosed,margin};
  }
  return (x,z,y,includeDecks=false)=>{
    const key=`${bucket(x)}_${bucket(z)}`;
    let best=reach;
    for(let col=Math.floor((x-reach)/side);col<=Math.floor((x+reach)/side);col++)for(let row=Math.floor((z-reach)/side);row<=Math.floor((z+reach)/side);row++){
      const sector=local(`${col}_${row}`);
      for(const item of sector.buildings.get(key)??[]){
        const [left,top,right,bottom]=item.bounds;
        if(x<left||x>right||z<top||z>bottom||y>item.height+.3)continue;
        const outer=ringTest(x,z,item.rings[0],reach);
        const holes=item.rings.slice(1).map(ring=>ringTest(x,z,ring,reach));
        const margin=Math.min(outer.margin,...holes.map(hole=>hole.margin));
        if(outer.enclosed&&!holes.some(hole=>hole.enclosed))return -margin;
        best=Math.min(best,margin);
      }
      for(const {road,half} of includeDecks?sector.decks.get(key)??[]:[]){
        const [x0,z0,x1,z1,,from,to]=road;
        const hit=project(x,z,{x:x0,z:z0},{x:x1,z:z1});
        const room=from+(to-from)*hit.t-y;
        if(room>.27&&room<1.62)best=Math.min(best,hit.distance-half);
      }
    }
    return best;
  };
}
