import { test } from "node:test";
import assert from "node:assert/strict";
import { advanceDrive, drivetrain, impactDamage, rideHeight, suspensionVelocity } from "../game/drive";
import { speedBreaker } from "../game/road-detail";
import { vehicles } from "../game/store";

type DriveInput=Parameters<typeof advanceDrive>[2];
const base:DriveInput={dt:1/60,forward:0,lateral:0,throttle:1,brake:0,steer:0,handbrake:false,
  grip:1,grounded:true,transmission:"Automatic",shift:0,condition:100,fuel:100};

test("each vehicle accelerates, the seven drivetrains retain their speed limits and reverse is capped",()=>{
  for(const spec of vehicles){
    let engine=drivetrain(), speed=0;
    for(let i=0;i<200;i++){
      const step=advanceDrive(engine,spec,{...base,forward:speed});
      engine=step.state;speed=step.speed;
    }
    assert.ok(speed>5,`${spec.id} must accelerate`);
    assert.ok(speed<=spec.max/3.6);
    const reverse=advanceDrive(drivetrain(),spec,{...base,throttle:0,brake:1});
    assert.equal(reverse.state.gear,-1);
    assert.ok(reverse.speed<0);
  }
});

test("manual shifting cannot select reverse at speed and automatic transmission changes gear under load",()=>{
  const spec=vehicles[0];
  const atSpeed=advanceDrive({gear:0,rpm:.2,steering:0,shiftTime:0},spec,{...base,forward:8,shift:-1,transmission:"Manual"});
  assert.equal(atSpeed.state.gear,0);
  const up=advanceDrive(drivetrain(),spec,{...base,shift:1,transmission:"Manual"});
  assert.equal(up.state.gear,2);
  assert.ok(up.state.shiftTime>0);
  const automatic=advanceDrive(drivetrain(),spec,{...base,forward:15});
  assert.equal(automatic.state.gear,2);
});

test("monsoon and handbrake retain more lateral slip while braking reduces speed",()=>{
  const spec=vehicles[0], init={...base,forward:15,lateral:2,steer:1};
  const dry=advanceDrive(drivetrain(),spec,init);
  const rain=advanceDrive(drivetrain(),spec,{...init,grip:.60});
  const drift=advanceDrive(drivetrain(),spec,{...init,handbrake:true});
  assert.ok(rain.lateral>dry.lateral);
  assert.ok(drift.slip>dry.slip);
  assert.ok(drift.speed<dry.speed);
  assert.ok(advanceDrive(drivetrain(),spec,{...init,throttle:0,brake:1}).braking);
  assert.ok(!advanceDrive(drivetrain(),spec,{...base,throttle:0,brake:1}).braking);
});

test("suspension balances gravity at ride height and impacts scale with abrupt speed loss",()=>{
  const h=rideHeight(.36);
  assert.equal(suspensionVelocity(0,h,h,1/60),9.81/60);
  assert.ok(suspensionVelocity(0,h-.10,h,1/60)>9.81/60);
  assert.equal(suspensionVelocity(2,h+.5,h,1/60),2);
  assert.equal(impactDamage(10,9),0);
  assert.ok(impactDamage(21,5)>20);
});

test("speed breakers have a smooth rise, raised deck and return to the road",()=>{
  const ramps=speedBreaker([0,0,0,31,7,0,0,2,0]);
  assert.equal(ramps.length,5);
  assert.equal(ramps[0][5],-.14);
  assert.equal(ramps.at(-1)?.[6],-.14);
  assert.ok(ramps[0][5]<ramps[0][6]);
  assert.equal(ramps[0][6],ramps[1][5]);
  assert.equal(ramps[2][5],ramps[2][6]);
  assert.ok(ramps[3][5]>ramps[3][6]);
  assert.deepEqual(speedBreaker([0,0,0,31,7,5.8,5.8,2,0]),[]);
});

test("Real Life braking has a physically plausible dry stopping distance",()=>{
  const car=vehicles[0];
  let engine=drivetrain(),speed=60/3.6, distance=0;
  for(let i=0;i<240&&speed>.02;i++){
    const tick=advanceDrive(engine,car,{dt:1/60,forward:speed,lateral:0,throttle:0,brake:1,steer:0,handbrake:false,
      grip:1,grounded:true,transmission:"Manual",shift:0,condition:100,fuel:100,realistic:true});
    distance+=speed/60;speed=tick.speed;engine=tick.state;
  }
  assert.ok(distance>12&&distance<20,`dry braking took ${distance.toFixed(1)} m`);
});
