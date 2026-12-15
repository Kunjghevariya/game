const angle = (x,z) => Math.atan2(x,z);
const wrap = value => Math.atan2(Math.sin(value),Math.cos(value));
const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const nodeKey = (x,z,y) => `${Math.round(x*.72)},${Math.round(z*.72)},${Math.round(y*.42)}`;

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
    const id=nodeKey(x,z,y);
    if(!nodes.has(id))nodes.set(id,{id,x,z,y,out:[]});
    return nodes.get(id);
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
  for(const lane of lanes){
    if(Math.abs(lane.from.x-pose.x)>43||Math.abs(lane.from.z-pose.z)>43)continue;
    const hit=project(pose.x,pose.z,lane.from,lane.to);
    const heading=Math.abs(wrap(lane.yaw-pose.yaw));
    if(hit.distance>lane.road[4]*.65||heading>1.18)continue;
    const score=hit.distance+heading*11+Math.abs((pose.y??0)-lane.from.y)*1.8;
    entries.push({lane,score,t:hit.t});
  }
  return entries.sort((a,b)=>a.score-b.score).slice(0,5);
}

function routeFrom(first,goal,banned){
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
    if(edge!==first&&left<110&&edge.road[7]>=1&&edge.to.y<1&&cost+left*2.1<best){
      end=edge;best=cost+left*2.1;
    }
    for(const next of edge.to.out){
      if(next.to===edge.from||banned.has(next.id))continue;
      const turn=Math.abs(wrap(next.yaw-edge.yaw));
      if(turn>2.57)continue;
      const weight=next.length*(1+.18*Math.max(0,4-next.road[7])+(next.road[4]<6?.7:0))+(turn>.42?turn*11:0);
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

const shift = (lane,point) => {
  // A wide one-way segment has room to pass queued traffic on its right.
  const width=lane.road[4];
  const offset=width*(lane.road[8]?(width>=8.6?-.16:.10):.195);
  return {x:point.x+Math.cos(lane.yaw)*offset,z:point.z-Math.sin(lane.yaw)*offset};
};

function interpolate(a,b,t){return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};}

export function tourPath(lanes,pose,goal,banned=new Set()){
  const candidates=closest(lanes,pose);
  let start,route;
  for(const choice of candidates){
    route=routeFrom(choice.lane,goal,banned);
    if(route){start=choice;break;}
  }
  if(!start||!route)return null;
  const points=[];
  function push(point,edge){
    const prev=points.at(-1),length=prev?distance(point,prev):0;
    if(prev&&length<.14)return;
    points.push({...point,d:(prev?.d??0)+length,id:edge.id,rank:edge.road[7],width:edge.road[4],oneway:edge.road[8]});
  }
  for(let i=0;i<route.length;i++){
    const edge=route[i],last=route[i-1],next=route[i+1];
    const trim=(other)=>other?Math.min(6.6,edge.length*.36,other.length*.36):0;
    const begin=shift(edge,interpolate(edge.from,edge.to,i===0?start.t:trim(last)/edge.length));
    const finish=shift(edge,interpolate(edge.from,edge.to,1-trim(next)/edge.length));
    if(last){
      const previous=points.at(-1);
      const center=interpolate(shift(last,edge.from),shift(edge,edge.from),.5);
      for(let step=1;step<=6;step++){
        const t=step/6;
        push(interpolate(interpolate(previous,center,t),interpolate(center,begin,t),t),edge);
      }
    }else push(begin,edge);
    const count=Math.max(1,Math.ceil(distance(begin,finish)/2.4));
    for(let step=1;step<=count;step++)push(interpolate(begin,finish,step/count),edge);
  }
  return {points,end:route.at(-1).to,length:points.at(-1).d};
}

export function followTour(path,pose,state){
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
  const target=seek(3.2+Math.min(9,pose.speed*.16));
  const look=seek(13+pose.speed*.18);
  const lane=points[found],width=lane.width;
  const forwardX=Math.sin(pose.yaw),forwardZ=Math.cos(pose.yaw);
  const relative=(pose.traffic??[]).filter(vehicle=>Math.abs(vehicle.y-(pose.y??0))<2.5).map(vehicle=>{
    const dx=vehicle.x-pose.x,dz=vehicle.z-pose.z;
    return {...vehicle,ahead:dx*forwardX+dz*forwardZ,side:dx*forwardZ-dz*forwardX};
  });
  const leader=relative.filter(vehicle=>vehicle.ahead>0&&vehicle.ahead<22&&Math.abs(vehicle.side)<2.15).sort((a,b)=>a.ahead-b.ahead)[0];
  const canPass=width>=8.6&&!relative.some(vehicle=>vehicle!==leader&&vehicle.ahead> -5&&vehicle.ahead<21&&vehicle.side< -1.5&&vehicle.side> -5);
  if(leader&&leader.speed<2.8&&leader.ahead<13&&canPass&&!state.passingUntil)state.passingUntil=along+17;
  if(state.passingUntil&&along>=state.passingUntil)state.passingUntil=0;
  const passing=Boolean(state.passingUntil);
  const bias=passing?(lane.oneway?(width>=8.6?.85:-1.15):-Math.min(3.4,width*.31)):(state.escapeBias??0);
  const tangent=angle(look.x-target.x,look.z-target.z);
  target.x+=Math.cos(tangent)*bias;
  target.z-=Math.sin(tangent)*bias;
  const error=wrap(angle(target.x-pose.x,target.z-pose.z)-pose.yaw);
  const turn=wrap(tangent-pose.yaw);
  const limit=lane.rank>=3?38:29;
  const remaining=path.length-along;
  const pace=remaining<8?13:Math.abs(error)>.72?11:Math.abs(error)>.42||Math.abs(turn)>1?16:Math.abs(turn)>.5?21:limit;
  const safeGap=leader?Math.max(0,(leader.ahead-5.9)*2.1+leader.speed*3.5):Infinity;
  const targetSpeed=Math.min(pace,passing?19:safeGap);
  const throttle=targetSpeed<1?0:clamp(.28+(targetSpeed-pose.speed)*.07,0,.72);
  return {remaining,edge:lane.id,offset:best,leader,passing,control:[clamp(error*1.85,-1,1),throttle,0,targetSpeed<1||pose.speed>targetSpeed+3]};
}
