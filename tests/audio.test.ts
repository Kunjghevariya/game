import test from "node:test";
import assert from "node:assert/strict";
import {audibleMaster,channelDefaults,readChannelLevels,spatialSample} from "../game/audio-model";

test("invalid and legacy audio settings preserve independent volume defaults",()=>{
  assert.deepEqual(readChannelLevels(null),channelDefaults);
  assert.deepEqual(readChannelLevels({master:0,engine:2,radio:-1,traffic:"0",effects:NaN}),{...channelDefaults,engine:1});
  assert.equal(readChannelLevels(JSON.parse(JSON.stringify({...channelDefaults,pedestrian:.21}))).pedestrian,.21);
  assert.equal(audibleMaster(false,false,.8),0);
  assert.equal(audibleMaster(true,true,.8),0);
  assert.equal(audibleMaster(true,false,.8),.8);
});

test("spatial sound follows listener orientation, distance, closing speed and occlusion",()=>{
  const ear={x:0,y:1,z:0,vx:0,vz:0,yaw:0};
  const source={x:7,y:1,z:0,vx:-14,vz:0,level:.8};
  const clear=spatialSample(ear,source,100);
  assert.ok(clear.pan>.9&&clear.rate>1);
  assert.ok(spatialSample({...ear,yaw:Math.PI},source,100).pan<-.9);
  assert.ok(spatialSample(ear,{...source,x:32},100).gain<clear.gain);
  assert.equal(spatialSample(ear,{...source,x:104},100).gain,0);
  const blocked=spatialSample(ear,{...source,blocked:true},100);
  assert.ok(blocked.gain<clear.gain*.32&&blocked.lowPass<clear.lowPass);
});
