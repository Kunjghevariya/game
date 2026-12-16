import { strict as assert } from "node:assert";
import { test } from "node:test";
import { followCourse } from "../scripts/soak-course.mjs";

const path=Array.from({length:6},(_,i)=>({x:0,z:20*i,d:20*i}));

test("the shuttle stops before turning and changes direction only once at the endpoint",()=>{
  const course={index:4,reverse:false,legs:0};
  const sample={x:0,z:98,yaw:0,speed:25};
  assert.deepEqual(followCourse(path,sample,course),[0,0,0,true]);
  assert.equal(course.legs,0);
  assert.deepEqual(followCourse(path,{...sample,speed:0},course),[0,0,0,true]);
  assert.equal(course.legs,1);
  assert.equal(course.reverse,true);
  const reverse=followCourse(path,{...sample,speed:0},course);
  assert.ok(reverse[2]>0);
  assert.equal(reverse[1],0);
  assert.equal(reverse[3],false);
  assert.equal(course.legs,1);
});

test("the shuttle recognizes an overshot endpoint without steering out of the mapped lane",()=>{
  const course={index:4,reverse:false,legs:0};
  assert.deepEqual(followCourse(path,{x:2,z:119,yaw:.51,speed:18},course),[0,0,0,true]);
  assert.deepEqual(followCourse(path,{x:2,z:119,yaw:.51,speed:0},course),[0,0,0,true]);
  assert.equal(course.reverse,true);
});

test("a car in the path of a reversing shuttle holds it without changing direction",()=>{
  const course={index:3,reverse:true,legs:1};
  const sample={x:0,z:57,yaw:0,y:0,speed:0,traffic:[{x:0,z:52,y:.5}]};
  const blocked=followCourse(path,sample,course);
  assert.ok(Math.abs(blocked[0])<1e-6);
  assert.deepEqual(blocked.slice(1),[0,0,true]);
  assert.equal(course.reverse,true);
  assert.ok(followCourse(path,{...sample,traffic:[{x:0,z:52,y:4}]},course)[2]>0);
});
