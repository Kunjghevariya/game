import { announce, cycleCamera, setPhoto, toggleOverlay, useGame } from "./store";

export const keys = new Set<string>();
export const look = { x:0, y:0, interact:false, horn:0, shift:0 };
export const pressed = (...codes: string[]) => codes.some(code=>keys.has(code));

const movement = new Set(["KeyW","KeyA","KeyS","KeyD","ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space","ShiftLeft","ShiftRight","KeyQ"]);
export function act(code: string) {
  const state=useGame.getState();
  if (code==="Escape") { if(state.photo)setPhoto(false);else toggleOverlay(state.overlay ?? "pause"); return; }
  if (code==="KeyP"&&(!state.overlay||state.photo)){setPhoto(!state.photo);return;}
  if (state.photo)return;
  if (code==="KeyG"&&!state.paused){toggleOverlay("services");return;}
  if (code==="KeyM") { toggleOverlay("map"); return; }
  if (state.paused) return;
  if (code==="KeyE") look.interact=true;
  if (code==="KeyC") cycleCamera();
  if (code==="KeyH" && state.mode==="drive") look.horn++;
  if (code==="Period")look.shift+=1;
  if (code==="Comma")look.shift-=1;
  if (code==="KeyL") useGame.setState({headlights:!state.headlights});
  if (code==="KeyZ") useGame.setState({indicator:state.indicator===-1?0:-1});
  if (code==="KeyX") useGame.setState({indicator:state.indicator===1?0:1});
  if (code==="KeyR") useGame.setState({resetVersion:state.resetVersion+1});
  if (code==="KeyF") toggleDrone();
}
export function toggleDrone() {
  const state=useGame.getState();
  if(state.interior){announce("Step outside to launch the drone");return;}
  useGame.setState({mode:state.mode==="drone"?"walk":"drone",camera:"Chase"});
  if(state.mode!=="drone")announce("Drone airborne");
}
export function attachInput() {
  const clear=()=>keys.clear();
  const down=(e: KeyboardEvent)=>{
    const target=e.target as HTMLElement|null;
    if(e.code==="Escape") {e.preventDefault();if(!e.repeat)act(e.code);return;}
    if(target?.matches("input,textarea,select,[contenteditable=true]"))return;
    if(target?.matches("button,a") && ["Space","Enter"].includes(e.code))return;
    if(!useGame.getState().paused && target?.matches("button,a") && (movement.has(e.code)||["KeyE","KeyF","KeyR"].includes(e.code)))target.blur();
    if(movement.has(e.code))e.preventDefault();
    if(!e.repeat)act(e.code);
    if(!useGame.getState().paused)keys.add(e.code);
  };
  const up=(e:KeyboardEvent)=>{keys.delete(e.code);};
  window.addEventListener("keydown",down);
  window.addEventListener("keyup",up);
  window.addEventListener("blur",clear);
  return ()=>{ window.removeEventListener("keydown",down);window.removeEventListener("keyup",up);window.removeEventListener("blur",clear);clear(); };
}
