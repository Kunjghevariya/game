import { test } from "node:test";
import assert from "node:assert/strict";
import { canCross, canEnterJunction, followingSpeed, junctionAspect, leftHandOffset, needsJunctionReservation, oncomingYieldOffset, overlapsRecovery, protectRecovery, shouldBackUpAtCrossing, throughTrafficLanes, trafficLaneOffset } from "../game/traffic-rules";

test("left-hand lane offset preserves separation and keeps single carriageways nearer the center",()=>{
  assert.ok(leftHandOffset(9,false)>0);
  assert.ok(leftHandOffset(9,true)<leftHandOffset(9,false));
  assert.ok(leftHandOffset(9,false)<4.5);
});
test("conflicting approaches cannot both be green, and pedestrians yield to vehicles",()=>{
  for(let t=0;t<28;t+=.1)assert.ok(junctionAspect(0,0,0,t)!=="green"||junctionAspect(0,0,Math.PI/2,t)!=="green");
  assert.ok(canCross("red",false));
  for(const [aspect,vehicle] of [["green",false],["amber",false],["red",true]] as const)assert.ok(!canCross(aspect,vehicle));
});
test("following speed brakes to a stop behind stationary traffic",()=>{
  assert.equal(followingSpeed(13,3,0),0);
  assert.equal(followingSpeed(13,30,0),13);
  assert.ok(followingSpeed(13,8,6)>followingSpeed(13,8,0));
});

test("junction entry leaves red-light vehicles at the stop line and clears committed turns",()=>{
  assert.equal(canEnterJunction("red",3.2,0),false);
  assert.equal(canEnterJunction("green",3.2,0),true);
  assert.equal(canEnterJunction("red",1.7,2),true);
  assert.equal(canEnterJunction("amber",3.2,6),true);
  assert.equal(canEnterJunction("amber",3.2,2),false);
});

test("two one-way carriageways merging into a single lane reserve the junction",()=>{
  assert.equal(needsJunctionReservation(2,1),true);
  assert.equal(needsJunctionReservation(1,1),false);
  assert.equal(needsJunctionReservation(2,2),false);
  assert.equal(needsJunctionReservation(3,3),true);
});

test("through traffic avoids streets that end in an involuntary U-turn",()=>{
  type Node={lanes:Lane[]};
  type Lane={from:Node;to:Node};
  const a:Node={lanes:[]},b:Node={lanes:[]},c:Node={lanes:[]},d:Node={lanes:[]},e:Node={lanes:[]};
  const link=(from:Node,to:Node)=>{
    const lane={from,to};
    from.lanes.push(lane);
    return lane;
  };
  const loop=[link(a,b),link(b,c),link(c,a)];
  const spur=[link(b,d),link(d,e),link(e,d),link(d,b)];
  assert.deepEqual(throughTrafficLanes([...loop,...spur]),new Set([...loop,...spur.slice(2)]));
  assert.deepEqual(throughTrafficLanes([...loop,...spur],lane=>lane.to===e),new Set([...loop,...spur]));
});

test("only the approach behind a committed crossing vehicle backs up",()=>{
  assert.equal(shouldBackUpAtCrossing(3.09,.55,1.688),true);
  assert.equal(shouldBackUpAtCrossing(.91,-3, -1.688),false);
  assert.equal(shouldBackUpAtCrossing(3.09,.55,.05),false);
  assert.equal(shouldBackUpAtCrossing(5.10,.55,1.688),false);
});

test("oncoming traffic can yield within its road width without drifting toward a vehicle on its left",()=>{
  assert.ok(oncomingYieldOffset(6,.81,8,-1.5,-.9)!>trafficLaneOffset(6,false,.81));
  assert.ok(oncomingYieldOffset(6,.81,8,-1.5,-.9)!+.81<3);
  assert.equal(oncomingYieldOffset(6,.81,8,.6,-.9),null);
  assert.equal(oncomingYieldOffset(6,.81,8,-1.5,.8),null);
  assert.equal(oncomingYieldOffset(6,.81,-3,-1.5,-.9),null);
});

test("recovery keeps traffic out of a long vehicle's spawn footprint until the grace period ends",()=>{
  protectRecovery(20,15,9,500);
  assert.ok(overlapsRecovery(27,15,615));
  assert.ok(!overlapsRecovery(31,15,615));
  assert.ok(!overlapsRecovery(20,15,1800));
});
