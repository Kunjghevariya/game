import { chromium } from "playwright";
import {readFileSync} from "node:fs";
import { mkdir,readFile,rename,writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { performance } from "node:perf_hooks";
import { tourNetwork,tourPath,followTour,tourClearance } from "./drive-tour.mjs";
import { followCourse } from "./soak-course.mjs";

const url=process.env.SOAK_URL||"http://localhost:3144";
const seconds=Number(process.env.SOAK_SECONDS||1800);
const shuttle=process.env.SOAK_SHUTTLE==="1";
const residentialShuttle=shuttle&&process.env.SOAK_RESIDENTIAL==="1";
const tour=process.env.SOAK_TOUR==="1";
const arterial=process.env.SOAK_ARTERIAL==="1";
const allowRestart=process.env.SOAK_RESTART_STALLED==="1";
const out=process.env.SOAK_REPORT||"/tmp/surat-real-life-v3/soak.json";
const roads=JSON.parse(await readFile("public/data/roads.json","utf8"));
const nodes=new Map();
const key=(x,z,y)=>`${Math.round(x*.72)},${Math.round(z*.72)},${Math.round(y*.42)}`;
for(const [x,z,xx,zz,width,y,yy,rank,oneway] of roads){
  if(rank<1||width<4||Math.hypot(x-xx,z-zz)<1.6)continue;
  const a=key(x,z,y),b=key(xx,zz,yy);
  if(a===b)continue;
  if(!nodes.has(a))nodes.set(a,{x,z,lanes:[]});
  if(!nodes.has(b))nodes.set(b,{x:xx,z:zz,lanes:[]});
  nodes.get(a).lanes.push({a,b,width,rank,yaw:Math.atan2(xx-x,zz-z)});
  if(!oneway)nodes.get(b).lanes.push({a:b,b:a,width,rank,yaw:Math.atan2(x-xx,z-zz)});
}
const shortestAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
const dist=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
const closest=(p,past)=>{
  let lane=null,score=Infinity;
  for(const [id,node] of nodes){
    if(Math.abs(node.x-p.x)>42||Math.abs(node.z-p.z)>42)continue;
    for(const item of node.lanes){
      const end=nodes.get(item.b),dx=end.x-node.x,dz=end.z-node.z;
      const t=Math.min(1,Math.max(0,((p.x-node.x)*dx+(p.z-node.z)*dz)/(dx*dx+dz*dz)));
      const d=Math.hypot(p.x-node.x-dx*t,p.z-node.z-dz*t)+Math.abs(shortestAngle(item.yaw-p.yaw))*8-item.rank*2+(past?.a===id&&past.b===item.b?12:0);
      if(d<score){score=d;lane=item;}
    }
  }
  return lane;
};
const visits=new Map();
function nextLane(edge){
  const next=nodes.get(edge.b);
  const candidates=next.lanes.filter(l=>l.b!==edge.a);
  if(!candidates.length)return next.lanes[0];
  return candidates.reduce((best,curr)=>{
    const evalLane=l=>Math.abs(shortestAngle(l.yaw-edge.yaw))*2.0-l.rank*.74+(visits.get(l.b)??0)*2.1+(nodes.get(l.b).lanes.length?0:5);
    return evalLane(curr)<evalLane(best)?curr:best;
  });
}
function surveyedCourse(start,first){
  const path=[{x:start.x,z:start.z,d:0}];
  let edge=first;
  const courseLength=292;
  const used=new Set();
  while(edge&&path.at(-1).d<courseLength&&!used.has(edge.a)){
    const a=nodes.get(edge.a),b=nodes.get(edge.b);
    const fx=Math.sin(edge.yaw),fz=Math.cos(edge.yaw);
    const lateral=Math.min(2.4,edge.width*.135);
    const end={x:b.x+fz*lateral,z:b.z-fx*lateral};
    const last=path.at(-1),stride=dist(last,end);
    const span=Math.min(stride,courseLength-last.d);
    if(stride>1)for(let d=4;d<=span+4;d+=4){
      const amount=Math.min(d,span),t=amount/stride;
      path.push({x:last.x+(end.x-last.x)*t,z:last.z+(end.z-last.z)*t,d:last.d+amount});
      if(amount===span)break;
    }
    used.add(edge.a);
    edge=b.lanes.filter(next=>!used.has(next.b)&&next.rank>=3)
      .sort((l,r)=>Math.abs(shortestAngle(l.yaw-edge.yaw))-Math.abs(shortestAngle(r.yaw-edge.yaw)))[0]
      ??nextLane(edge);
  }
  if(path.at(-1).d<266)throw new Error("The surveyed path has insufficient continuous road geometry");
  return path;
}

const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||"chrome",args:[
  "--enable-webgl","--ignore-gpu-blocklist","--enable-precise-memory-info","--js-flags=--expose-gc",
]});
const report={status:"running",targetSeconds:seconds,hostGaps:[],samples:[],sectors:[],meters:0,movingSeconds:0,resets:0,recoveries:0,errors:[]};
await mkdir(dirname(out),{recursive:true});
async function writeReport(){
  const pending=`${out}.${process.pid}.tmp`;
  await writeFile(pending,JSON.stringify(report,null,2)+"\n");
  await rename(pending,out);
}
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on("pageerror",error=>report.errors.push(error.message));
  const chunkTimes=[];
  page.on("requestfinished",request=>{
    if(request.url().includes("/data/chunks/")){
      const timing=request.timing();
      if(timing.responseEnd>0)chunkTimes.push(timing.responseEnd);
    }
  });
  await page.addInitScript(()=>{
    const gamepad={id:"Browser telemetry driver",index:0,connected:true,mapping:"standard",axes:[0,0,0,0],
      buttons:Array.from({length:17},()=>({pressed:false,value:0,touched:false})),timestamp:0};
    const safePad={...gamepad,axes:[0,0,0,0],buttons:gamepad.buttons.map((_,index)=>
      ({pressed:index===0,value:Number(index===0),touched:false}))};
    const input=window.suratDriver={gamepad,until:Infinity,expired:false,watchdogStops:0};
    Object.defineProperty(navigator,"getGamepads",{value:()=>{
      if(performance.now()<=input.until)return [gamepad];
      if(!input.expired){input.expired=true;input.watchdogStops++;}
      return [safePad];
    }});
    const profile={frames:[],draws:[],calls:0,renderer:"",resources:{}};
    const proto=WebGL2RenderingContext.prototype;
    for(const name of ["drawArrays","drawElements","drawArraysInstanced","drawElementsInstanced","drawRangeElements"]){
      const method=proto[name];if(!method)continue;
      proto[name]=function(...args){
        if(this.canvas.closest(".scene")){
          profile.calls++;
          if(!profile.renderer){
            const debug=this.getExtension("WEBGL_debug_renderer_info");
            profile.renderer=debug?this.getParameter(debug.UNMASKED_RENDERER_WEBGL):this.getParameter(this.RENDERER);
          }
        }
        return method.apply(this,args);
      };
    }
    for(const label of ["Texture","Buffer","Framebuffer","Renderbuffer","Program","VertexArray"]){
      const create=proto["create"+label],remove=proto["delete"+label],tracked=new WeakSet();
      if(!create||!remove)continue;
      proto["create"+label]=function(...args){
        const value=create.apply(this,args);
        if(value&&this.canvas.closest(".scene")){tracked.add(value);profile.resources[label]=(profile.resources[label]||0)+1;}
        return value;
      };
      proto["delete"+label]=function(value,...args){
        if(value&&tracked.delete(value))profile.resources[label]--;
        return remove.apply(this,[value,...args]);
      };
    }
    let prior=0;
    const frame=now=>{
      if(prior&&profile.frames.length<4500){profile.frames.push(now-prior);profile.draws.push(profile.calls);}
      prior=now;profile.calls=0;requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    window.suratSoak=profile;
  });
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.locator(".mode-tag .online").waitFor({timeout:30_000});
  await page.mouse.click(200,165);
  report.vehicle=process.env.SOAK_VEHICLE||"Pulse GT";
  if(process.env.SOAK_VEHICLE){
    const cards=page.getByRole("button",{name:/^Select /});
    const card=cards.filter({hasText:report.vehicle});
    await card.click();
    if(await card.getAttribute("aria-pressed")!=="true")throw Error("The requested endurance vehicle was not selected");
  }
  if(process.env.SOAK_QUIET==="1"){
    await page.getByRole("button",{name:"Settings",exact:true}).click();
    const settings=page.getByRole("dialog",{name:"Settings"});
    await settings.getByRole("switch",{name:"Traffic and pedestrians",exact:true}).click();
    await settings.getByRole("button",{name:"Close dialog"}).click();
  }
  report.traffic=process.env.SOAK_QUIET!=="1";
  async function readState(control=[0,0,0,false],hold=450){
    const [steer,throttle,brake,handbrake]=control;
    return page.evaluate(({steer,throttle,brake,handbrake=false,hold})=>{
      const input=window.suratDriver,pad=input.gamepad;
      input.until=performance.now()+hold;input.expired=false;
      pad.axes[0]=-steer;
      Object.assign(pad.buttons[7],{value:throttle,pressed:throttle>.01});
      Object.assign(pad.buttons[6],{value:brake,pressed:brake>.01});
      Object.assign(pad.buttons[0],{value:Number(handbrake),pressed:handbrake});
      const node=document.querySelector(".place-hud");
      return {x:Number(node.dataset.worldX),z:Number(node.dataset.worldZ),yaw:Number(node.dataset.worldYaw),speed:Number(node.dataset.speed),
        resetVersion:Number(node.dataset.resetVersion),vehicleRecoveryVersion:Number(node.dataset.vehicleRecoveryVersion),
        watchdogStops:input.watchdogStops,
        y:Number(node.dataset.altitude??0),traffic:(node.dataset.nearbyVehicles??"").split(";").filter(Boolean).map(value=>{
          const [x,z,y,speed,yaw]=value.split(",").map(Number);return {x,z,y,speed,yaw};
        }),gear:document.querySelector(".gear")?.textContent,notice:document.querySelector(".notice")?.textContent};
    },{steer:tour&&steer!==0?Math.sign(steer)*(.19+.81*Math.abs(steer)):steer,throttle,brake,handbrake,hold});
  }
  async function driveFor(control,duration){
    await readState(control,duration+250);
    await page.waitForTimeout(duration);
  }
  if(tour){
    report.tour={completed:[],recoveries:[],restarts:[],layout:arterial?"arterial":"mixed streets"};
    const settingsButton=page.getByRole("button",{name:"Settings",exact:true});
    await settingsButton.click();
    const settings=page.getByRole("dialog",{name:"Settings"});
    if(await settings.getByRole("switch",{name:"Traffic and pedestrians"}).getAttribute("aria-checked")!=="true")throw Error("Tour requires normal traffic and pedestrians");
    await settings.getByRole("button",{name:"Close dialog"}).click();
  }
  if(process.env.SOAK_BRIDGE==="1"){
    const anchor=shuttle?{x:-1424,z:-389}:{x:-1421,z:-405};
    await page.keyboard.press("f");
    const height=page.getByLabel("Drone altitude",{exact:true});
    await height.waitFor();
    await page.keyboard.down("Shift");await page.keyboard.down("Space");
    const climbBy=performance.now()+10_000;
    while(Number(await height.textContent())<90&&performance.now()<climbBy)await page.waitForTimeout(125);
    await page.keyboard.up("Space");
    if(Number(await height.textContent())<85)throw new Error("The drone could not reach course setup altitude");
    let reached=false;
    const until=performance.now()+60_000;
    while(performance.now()<until){
      const position=await page.evaluate(()=>{
        const {worldX,worldZ,worldYaw}=document.querySelector(".place-hud").dataset;
        return {x:Number(worldX),z:Number(worldZ),yaw:Number(worldYaw)};
      });
      const dx=anchor.x-position.x,dz=anchor.z-position.z;
      const range=Math.hypot(dx,dz);
      if(range<1.5){reached=true;break;}
      await page.evaluate(([forward,side])=>{
        const pad=window.suratDriver.gamepad;
        const axis=v=>Math.abs(v)<.01?0:-Math.sign(v)*(.19+.81*Math.abs(v));
        pad.axes[0]=axis(side);pad.axes[1]=axis(forward);
      },[(dx*Math.sin(position.yaw)+dz*Math.cos(position.yaw))/Math.max(24,range),(dx*Math.cos(position.yaw)-dz*Math.sin(position.yaw))/Math.max(24,range)]);
      await page.waitForTimeout(125);
    }
    await page.evaluate(()=>{const pad=window.suratDriver.gamepad;pad.axes[0]=0;pad.axes[1]=0;});
    await page.keyboard.up("Shift");
    if(!reached)throw new Error("Could not reach the mapped bridge starting point by drone");
    await page.getByRole("button",{name:/Select Pulse GT/}).click();
    await page.getByLabel("Speed in kilometres per hour",{exact:true}).waitFor();
    await page.waitForTimeout(550);
    const position=await readState();
    if(dist(position,anchor)>75)throw new Error("The game could not place the car safely on the bridge");
    report.bridgeStart=[position.x,position.z];
  }
  let p=await readState(),edge=closest(p);
  const initialResetVersion=p.resetVersion,initialVehicleRecoveryVersion=p.vehicleRecoveryVersion,initialWatchdogStops=p.watchdogStops;
  if(!Number.isFinite(initialResetVersion)||!Number.isFinite(initialVehicleRecoveryVersion))throw Error("Recovery counters are unavailable in this build");
  if(p.gear===undefined)throw Error("The simulator is outside driving mode at the start of the route");
  report.automaticRecoveries=0;
  const lanes=tour||residentialShuttle?tourNetwork(roads):[];
  const city=JSON.parse(readFileSync("public/data/city.json","utf8"));
  const clearance=tour||residentialShuttle?tourClearance(city,
    cell=>JSON.parse(readFileSync(`public/data/chunks/${cell}.json`,"utf8"))):undefined;
  const goals=arterial?[{label:"Northbound arterial",x:-37,z:-214},{label:"Central eastbound connector",x:214,z:-268},
    {label:"Southbound arterial",x:-245,z:370},{label:"Eastern arterial link",x:278,z:-155},
    {label:"Southern Surat arterial",x:-94,z:746.1}]:[
    {label:"Old-city residential approach",x:180,z:135},{label:"Nanpura",x:-503,z:184},
    {label:"Central Surat connecting street",x:-20,z:120},{label:"Eastern neighbourhood approach",x:370,z:-250}];
  // This separate test route bypasses the overlapping inferred ramp around
  // 21.194 N, 72.799 E; it does not subtract roads from the playable city.
  const ramp={x:(72.799-city.origin[0])*city.scale[0],z:(city.origin[1]-21.194)*city.scale[1]};
  const rampExclusions=arterial?lanes.filter(lane=>lane.road[4]<10&&Math.max(lane.from.y,lane.to.y)>.25&&
    Math.min(dist(lane.from,ramp),dist(lane.to,ramp))<38).map(lane=>lane.id):[];
  const banned=new Set(rampExclusions);
  const follow={index:0};
  function plan(goal){
    let fallback=null;
    const forwardDistance=dist(p,goal);
    for(const minimum of arterial?[2,1,0]:[0]){
      const candidate=tourPath(lanes,p,goal,banned,clearance,minimum,true);
      if(!candidate)continue;
      if(!arterial||candidate.length<=forwardDistance*1.75+225)return candidate;
      if(!fallback||candidate.length<fallback.length)fallback=candidate;
    }
    return fallback;
  }
  let destination=0,route=tour?plan(goals[0]):null;
  let detour=null,escape=0,blockedAt=0,lastGoodProgress=performance.now();
  function alternateGoal(){
    for(let offset=1;offset<goals.length;offset++){
      const next=(destination+offset)%goals.length;
      if(Math.hypot(p.x-goals[next].x,p.z-goals[next].z)<180)continue;
      const candidate=plan(goals[next]);
      if(candidate){destination=next;detour=null;return candidate;}
    }
    for(const metres of [370,230,145])for(const delta of [0,.65,-.65,1.3,-1.3,2.1,-2.1]){
      const goal={x:p.x+Math.sin(p.yaw+delta)*metres,z:p.z+Math.cos(p.yaw+delta)*metres};
      const candidate=plan(goal);
      if(candidate&&candidate.length>120){detour=goal;return candidate;}
    }
    return null;
  }
  if(tour&&!route)route=alternateGoal();
  if(tour&&!route)throw Error("The mapped tour could not reach a destination from the simulator start");
  if(route)console.log(JSON.stringify({route:route.length,goal:detour??goals[destination],end:route.end.id}));
  const course={index:0,reverse:false,legs:0};
  const residentialPath=residentialShuttle?tourPath(lanes,p,{x:313,z:295},new Set(),clearance)?.points.filter(point=>point.d<470):undefined;
  if(residentialShuttle&&(!residentialPath?.length||!residentialPath.some(point=>point.width<8)))throw Error("No validated residential approach with narrow segments");
  const path=residentialPath??(shuttle&&edge?surveyedCourse(p,edge):null);
  if(path)report.course={layout:residentialPath?"Nanpura residential approach":"arterial",
    narrowMeters:residentialPath?residentialPath.reduce((sum,point,i)=>sum+(i&&point.width<8?point.d-residentialPath[i-1].d:0),0):null,
    distance:path.at(-1).d,start:[path[0].x,path[0].z],end:[path.at(-1).x,path.at(-1).z]};
  let recovery=0, stalled=0, move=0, resetCooldown=0;
  let lastProgress={...p}, progressAt=performance.now();
  const origin={...p};
  let lastTravel={...p};
  let lastSector="";
  const detours=new Set();
  let laneVariation=0;
  const cells=new Set();
  let control=[0,.46,0],stateAt=performance.now(),profileAt=0;
  let captured=false;
  const start=stateAt;
  let suspendedMs=0;
  const activeSeconds=now=>(now-start-suspendedMs)/1000;
  async function restartRoute(reason){
    const from=[p.x,p.z];
    await readState();
    await page.keyboard.press("r");
    await page.waitForTimeout(1300);
    p=await readState();
    if(Math.hypot(p.x-from[0],p.z-from[1])<30)throw Error("The simulator did not perform the requested test reset");
    report.resets++;
    report.tour.restarts.push({reason,from,to:[p.x,p.z],seconds:Math.round(activeSeconds(performance.now()))});
    console.log(JSON.stringify({restart:report.tour.restarts.at(-1)}));
    banned.clear();for(const id of rampExclusions)banned.add(id);
    destination=report.resets%2===1?1:0;
    detour=null;route=plan(goals[destination])??alternateGoal();
    if(!route){destination=0;route=plan(goals[0]);}
    escape=0;blockedAt=0;lastGoodProgress=performance.now();lastTravel={...p};
    progressAt=performance.now();lastProgress={...p};follow.index=0;follow.passingUntil=0;
    return [0,.38,0,false];
  }
  while(true){
    const previous=p;
    p=await readState(control);
    report.automaticRecoveries=p.vehicleRecoveryVersion-initialVehicleRecoveryVersion;
    report.resets=p.resetVersion-initialResetVersion;
    report.watchdogStops=p.watchdogStops-initialWatchdogStops;
    const now=performance.now(),gap=now-stateAt;
    if(gap>8000){
      suspendedMs+=gap;
      report.hostGaps.push({atActiveSeconds:Math.round(activeSeconds(now)),seconds:gap/1000});
      console.log(JSON.stringify({hostPause:report.hostGaps.at(-1)}));
      progressAt+=gap;
      if(lastGoodProgress)lastGoodProgress+=gap;
      if(blockedAt)blockedAt+=gap;
      if(resetCooldown)resetCooldown+=gap;
      if(recovery)recovery+=gap;
      await page.evaluate(()=>{window.suratSoak.frames.length=0;window.suratSoak.draws.length=0;});
    }
    stateAt=now;
    if(p.gear===undefined){
      report.actualSeconds=activeSeconds(now);
      report.wallSeconds=(now-start)/1000;
      report.sectors=[...cells];
      report.modeExit={position:[p.x,p.z,p.y],notice:p.notice,reason:"The simulator left driving mode"};
      throw new Error(report.modeExit.reason);
    }
    if(activeSeconds(now)>=seconds)break;
    const elapsed=gap>8000?0:Math.min(.4,gap/1000);
    const movement=dist(p,previous);
    if(movement<25)report.meters+=movement;
    if(dist(p,lastTravel)>55){lastGoodProgress=now;lastTravel={...p};}
    if(p.speed>5){report.movingSeconds+=elapsed;stalled=0;}else stalled+=elapsed;
    const cell=`${Math.floor(p.x/256)}_${Math.floor(p.z/256)}`;
    if(dist(p,lastProgress)>7){lastProgress={...p};progressAt=now;}
    cells.add(cell);
    if(tour&&!allowRestart&&now-lastGoodProgress>120_000){
      report.actualSeconds=activeSeconds(now);
      report.wallSeconds=(now-start)/1000;
      report.sectors=[...cells];
      report.stall={position:[p.x,p.z],gear:p.gear,nearby:p.traffic,control,reason:"No sustained route progress for 120 active seconds"};
      throw new Error(report.stall.reason);
    }
    if(process.env.SOAK_CAPTURE&&!captured&&path&&dist(p,origin)>68){
      captured=true;
      await page.screenshot({path:process.env.SOAK_CAPTURE});
    }
    if(cell!==lastSector){console.log(JSON.stringify({entered:cell,at:[Math.round(p.x),Math.round(p.z)]}));lastSector=cell;}
    if(!path&&!tour&&now-progressAt>17_000&&now>=resetCooldown){
      if(edge)detours.add(edge.b);
      for(const node of detours)visits.set(node,Math.max(12,visits.get(node)??0));
      console.log(JSON.stringify({recovery:[Math.round(p.x),Math.round(p.z)],yaw:p.yaw,edge}));
      if(!process.env.SOAK_BRIDGE){await page.keyboard.press("r");report.resets++;}
      else{
        await page.keyboard.down("Space");await page.waitForTimeout(160);await page.keyboard.up("Space");
        const side=report.recoveries%2===0?-.86:.86;
        await driveFor([side,0,.87],2200);
        await driveFor([-side,.48,0],1250);
        laneVariation=(laneVariation+1)%3;
      }
      report.recoveries++;stalled=0;progressAt=now;resetCooldown=now+12_000;
      edge=null;control=[0,0,0];
      await page.waitForTimeout(400);
      continue;
    }
    if(tour&&!route){
      blockedAt||=now;
      if(allowRestart&&now-blockedAt>28_000){
        control=await restartRoute("No reachable path after gamepad recovery");
      }else if(now>=resetCooldown){
        // Work back onto a connected road through normal driving controls.
        // This intentionally never calls a reset, teleports, or disables traffic.
        const side=escape%4===0?.72:escape%4===1?-.72:escape%4===2?.35:-.35;
        escape++;
        await driveFor([0,0,0,true],220);
        await driveFor([0,0,.67],2350);
        await driveFor([side,0,.66],1150);
        await driveFor([0,0,0,true],190);
        p=await readState();
        route=plan(goals[destination])??alternateGoal();
        if(!route){
          await driveFor([-side,.49,0],1650);
          p=await readState();route=plan(goals[destination])??alternateGoal();
        }
        resetCooldown=performance.now()+1_500;
        report.recoveries++;
        report.tour.recoveries.push({seconds:activeSeconds(now),x:p.x,z:p.z,y:p.y,yaw:p.yaw,reason:"Looked for a connected lane using gamepad recovery"});
        progressAt=performance.now();lastProgress={...p};follow.index=0;follow.passingUntil=0;
        control=[0,0,0,true];
      }
    }else if(tour&&route){
      blockedAt=0;
      const turn=followTour(route,p,follow,clearance);
      control=turn.control;
      if(allowRestart&&turn.offset>13&&now-progressAt>3200){
        control=[0,0,0,true];
        route=plan(detour??goals[destination])??alternateGoal();
        follow.index=0;follow.passingUntil=0;progressAt=now;
      }else if(allowRestart&&lastGoodProgress&&now-lastGoodProgress>62_000){
        control=await restartRoute("Repeated route obstruction with no sustained progress");
      }else if(turn.remaining<6&&Math.hypot(p.x-route.end.x,p.z-route.end.z)<13){
        await readState([0,0,0,true]);
        control=[0,0,0,true];
        if(!detour){
          report.tour.completed.push(goals[destination].label);
          destination=(destination+1)%goals.length;
        }
        const reached=detour?"traffic detour":report.tour.completed.at(-1);
        detour=null;
        route=plan(goals[destination])??alternateGoal();
        follow.index=0;follow.passingUntil=0;progressAt=now;
        console.log(JSON.stringify({reached,at:[p.x,p.z],route:route?.length,goal:goals[destination]}));
      }else if(now-progressAt>(turn.leader?28_000:18_000)){
        const obstruction={seconds:activeSeconds(now),x:p.x,z:p.z,y:p.y,edge:turn.edge,offset:turn.offset,remaining:turn.remaining,yaw:p.yaw,leader:turn.leader??null,passing:turn.passing,gear:p.gear,notice:p.notice,nearby:p.traffic};
        report.recoveries++; report.tour.recoveries.push(obstruction);
        console.log(JSON.stringify({obstruction}));
        await driveFor([0,0,0,true],300);
        if(process.env.SOAK_CAPTURE&&report.recoveries===1)await page.screenshot({path:process.env.SOAK_CAPTURE});
        const direction=report.recoveries%3===1?.64:report.recoveries%3===2?-.64:0;
        await driveFor([arterial&&report.recoveries%3===1?0:direction,0,.73],arterial?3400:2200);
        await driveFor([0,0,0,true],260);
        p=await readState();
        if(report.recoveries%2===0)banned.add(turn.edge);
        route=plan(detour??goals[destination]);
        if(!route){banned.delete(turn.edge);route=alternateGoal()??plan(goals[destination]);}
        follow.index=0;follow.passingUntil=0;
        progressAt=performance.now();lastProgress={...p};
      }
      if(!route){
        console.log(JSON.stringify({routeBlocked:[p.x,p.z],destination:goals[destination]}));
        control=[0,0,0,true];
      }
    }else if(path){
      const legs=course.legs;
      control=followCourse(path,p,course);
      report.courseLegs=course.legs;
      if(course.legs>legs){
        progressAt=now;
        console.log(JSON.stringify({courseLeg:course.legs,at:[Math.round(p.x),Math.round(p.z)]}));
      }
      if(now-progressAt>(report.traffic?60_000:20_000)){
        report.actualSeconds=activeSeconds(now);
        report.wallSeconds=(now-start)/1000;
        report.sectors=[...cells];
        report.stall={player:p,index:course.index,reverse:course.reverse,control,reason:"The shuttle stopped making progress on the mapped course."};
        await writeReport();
        await page.screenshot({path:out.replace(/\.json$/,"-stall.png")});
        throw new Error(report.stall.reason);
      }
    }else{
    if(!edge)edge=closest(p);
    if(edge){
      const a=nodes.get(edge.a),b=nodes.get(edge.b);
      const next=nextLane(edge);
      const length=dist(a,b);
      const forwardX=(b.x-a.x)/length,forwardZ=(b.z-a.z)/length;
      const t=((p.x-a.x)*forwardX+(p.z-a.z)*forwardZ)/length;
      const turn=next?Math.abs(shortestAngle(next.yaw-edge.yaw)):0;
      if(t>=1||dist(p,b)<(turn>.3?7:5)){
        visits.set(edge.b,(visits.get(edge.b)??0)+1);
        edge=next??closest(p,edge);
      }else if((t>1.7||t<-.8||dist(p,b)>length+24)&&recovery<=0)edge=closest(p,edge);
    }
    if(edge){
      const a=nodes.get(edge.a),b=nodes.get(edge.b),len=dist(a,b);
      const dx=(b.x-a.x)/len,dz=(b.z-a.z)/len;
      const base=((p.x-a.x)*dx+(p.z-a.z)*dz);
      const at=Math.min(len,Math.max(2,base+4+p.speed*.16));
      const laneOffset=[.22,.045,-.12][laneVariation];
      const offset=Math.min(3.5,edge.width*laneOffset)*Math.min(1,Math.max(.25,(len-at)/10));
      const target={x:a.x+dx*at+dz*offset,z:a.z+dz*at-dx*offset};
      const difference=shortestAngle(Math.atan2(target.x-p.x,target.z-p.z)-p.yaw);
      move=Math.abs(difference);
      const steer=Math.max(-1,Math.min(1,difference*1.8));
      const targetSpeed=move>.7?12:move>.32?21:34;
      control=[steer,p.speed<targetSpeed?Math.max(.28,Math.min(.75,(targetSpeed-p.speed)*.10)):0,p.speed>targetSpeed+3?.44:0];
      if(stalled>2.1&&recovery<=0)recovery=now+1450;
      if(recovery>0&&now<recovery)control=[steer>=0?-.92:.92,0,.76];
      else if(recovery>0){recovery=0;stalled=0;edge=closest(p,edge);}
    }
    }
    if(activeSeconds(now)>=profileAt){
      profileAt+=30;
      const sample=await page.evaluate(()=>{
        const profile=window.suratSoak;
        const n=profile.frames.length;
        const ordered=profile.frames.splice(0,n).slice(2).sort((a,b)=>a-b);
        const draws=profile.draws.splice(0,n).slice(2).sort((a,b)=>a-b);
        const heap=performance.memory?.usedJSHeapSize/1048576;
        window.gc?.();
        const afterGc=performance.memory?.usedJSHeapSize/1048576;
        return {heapMiB:heap,afterGcMiB:afterGc,renderer:profile.renderer,resources:{...profile.resources},
          fps:ordered.length?1000*ordered.length/ordered.reduce((a,b)=>a+b,0):null,
          medianMs:ordered[Math.floor(ordered.length*.5)],p95Ms:ordered[Math.floor(ordered.length*.95)],draws:draws[Math.floor(draws.length*.5)]};
      });
      report.samples.push({seconds:Math.round(activeSeconds(now)),position:[p.x,p.z],speed:p.speed,nearbyVehicles:p.traffic.length,...sample});
      report.sectors=[...cells];report.actualSeconds=activeSeconds(now);
      report.distanceFromStart=dist(p,origin);
      report.chunkRequests=chunkTimes.length;
      const times=[...chunkTimes].sort((a,b)=>a-b);
      report.sectorMedianMs=times[Math.floor(times.length*.5)];report.sectorP95Ms=times[Math.floor(times.length*.95)];
      await writeReport();
      console.log(JSON.stringify({seconds:Math.round(report.actualSeconds),sectors:cells.size,meters:Math.round(report.meters),speed:p.speed,resets:report.resets,recoveries:report.recoveries,afterGc:sample.afterGcMiB}));
    }
    await page.waitForTimeout(115);
  }
  p=await readState();
  report.automaticRecoveries=p.vehicleRecoveryVersion-initialVehicleRecoveryVersion;
  report.resets=p.resetVersion-initialResetVersion;
  report.watchdogStops=p.watchdogStops-initialWatchdogStops;
  report.actualSeconds=activeSeconds(performance.now());
  report.wallSeconds=(performance.now()-start)/1000;
  report.sectors=[...cells];
  const rendered=report.samples.some(sample=>sample.renderer&&sample.draws>0&&sample.fps>0);
  if(!rendered||report.actualSeconds<seconds||report.meters<seconds*.8||report.sectors.length<3||report.errors.length||report.automaticRecoveries||
    (path&&(report.movingSeconds<seconds*.70||course.legs<2))||
    (tour&&seconds>=1800&&(!allowRestart&&report.resets!==0||report.movingSeconds<seconds*.60||cells.size<12||new Set(report.tour.completed).size<3)))
    throw new Error("The lap did not meet the driving, streaming or correctness thresholds. See the report.");
  report.status="passed";
  await writeReport();
} catch(error){
  report.status="failed";
  report.failure=error instanceof Error?error.message:String(error);
  await writeReport();
  throw error;
} finally{await browser.close();}
