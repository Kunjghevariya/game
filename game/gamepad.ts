import { act, look } from "./input";
import { useGame } from "./store";

export const pad={steering:0,move:0,throttle:0,brake:0,jump:false,sprint:false,descend:false};
const edges:Record<number,string>={1:"KeyE",2:"KeyC",3:"KeyF",4:"KeyL",5:"KeyH",8:"KeyM",9:"Escape",12:"Period",13:"Comma",14:"KeyG",15:"KeyP"};
export function deadzone(value:number,threshold=.19){
  return Math.abs(value)<threshold?0:Math.sign(value)*(Math.abs(value)-threshold)/(1-threshold);
}
export function watchGamepad(){
  let frame=0,connected=false,previous=new Set<number>();
  const loop=()=>{
    const control=navigator.getGamepads?.().find(value=>value?.connected&&value.mapping==="standard");
    const pressed=new Set<number>();
    const status=useGame.getState();
    if(Boolean(control)!==connected){connected=Boolean(control);useGame.setState({padConnected:connected});}
    if(control)for(const [index,code] of Object.entries(edges)){
      const id=Number(index);
      if(control.buttons[id]?.pressed){pressed.add(id);if(!previous.has(id))act(code);}
    }
    if(control&&(!status.paused||status.photo)){
      look.x+=deadzone(control.axes[2]??0)*4.2;look.y+=deadzone(control.axes[3]??0)*3.8;
    }
    const play=control&&!status.paused?control:null;
    pad.steering=play?-deadzone(play.axes[0]??0):0;
    pad.move=play?-deadzone(play.axes[1]??0):0;
    pad.throttle=play?.buttons[7]?.value??0;pad.brake=play?.buttons[6]?.value??0;
    pad.jump=Boolean(play?.buttons[0]?.pressed);pad.sprint=Boolean(play?.buttons[10]?.pressed);
    pad.descend=Boolean(play?.buttons[11]?.pressed);
    previous=pressed;
    frame=requestAnimationFrame(loop);
  };
  frame=requestAnimationFrame(loop);
  return()=>{cancelAnimationFrame(frame);Object.assign(pad,{steering:0,move:0,throttle:0,brake:0,jump:false,sprint:false,descend:false});};
}
