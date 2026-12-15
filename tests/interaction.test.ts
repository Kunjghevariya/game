import { test } from "node:test";
import assert from "node:assert/strict";
import { buy, readGarage, rewards, serviceSites, type GarageSave } from "../game/services";
import { nextInstruction } from "../game/gps-instructions";
import { deadzone } from "../game/gamepad";
import { weatherFromSnapshot } from "../game/weather";
import { readFile } from "node:fs/promises";
import type { City } from "../game/geo";

test("legacy saves preserve a starter wallet and damaged vehicles survive a valid V2 reload",()=>{
  assert.deepEqual(readGarage({completed:3,discovered:["fort"]}),{balance:250,fleet:{}});
  assert.deepEqual(readGarage({balance:113,fleet:{sports:{fuel:21.5,condition:73},bus:{fuel:-3,condition:260},unknown:{fuel:1}}}),{
    balance:113,fleet:{sports:{fuel:21.5,condition:73},bus:{fuel:0,condition:100}},
  });
  assert.equal(readGarage(null).balance,250);
});

test("fuel and repair charge only after a valid transaction and preserve the other vehicle state",()=>{
  const garage:GarageSave={balance:90,fleet:{}};
  assert.deepEqual(buy(garage,{fuel:20,condition:44},"fuel"),{outcome:"bought",balance:26,vehicle:{fuel:100,condition:44}});
  assert.deepEqual(buy(garage,{fuel:34,condition:74},"repair"),{outcome:"bought",balance:51,vehicle:{fuel:34,condition:100}});
  assert.deepEqual(buy({...garage,balance:24},{fuel:21,condition:41},"repair"),{outcome:"funds"});
  assert.deepEqual(buy(garage,{fuel:100,condition:100},"repair"),{outcome:"full"});
  assert.ok(rewards.taxi>0&&rewards.delivery>0&&rewards.landmark>0);
});

test("the bundled extract contains both a fuel stop and enterable service destinations",async()=>{
  const city=JSON.parse(await readFile("public/data/city.json","utf8")) as City;
  const sites=serviceSites(city);
  assert.ok(sites.some(site=>site.kind==="fuel"));
  assert.equal(sites.filter(site=>site.indoor).length,2);
});

test("GPS returns a look-ahead turn and then an arrival instruction",()=>{
  const coords:[[number,number],[number,number],[number,number]]=[[0,0],[0,90],[70,90]];
  assert.equal(nextInstruction(coords,[0,4])?.label,"Turn left");
  assert.equal(nextInstruction(coords,[69,90])?.label,"Arrive at destination");
  assert.equal(nextInstruction([], [0,0]),null);
});

test("gamepad analog deadzone removes drift and preserves direction",()=>{
  assert.equal(deadzone(.12),0);
  assert.equal(deadzone(1),1);
  assert.ok(deadzone(-.6)<0);
});

test("observed weather maps strong rain and thunderstorms to Monsoon",()=>{
  assert.equal(weatherFromSnapshot(95,1),"Monsoon");
  assert.equal(weatherFromSnapshot(63,1.2),"Rain");
  assert.equal(weatherFromSnapshot(45,0),"Fog");
  assert.equal(weatherFromSnapshot(0,0),"Clear");
});
