import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { createWorld, deserialize, place, serialize, transfer, at, key as coord } from "../../../src/sim.ts";

const storageKey = "brasswake-save-v1";

test("hotbar placement, inventory, recipe locks and save recovery preserve factory state", async t => {
  const dom = new JSDOM(readFileSync(new URL("../../../index.html", import.meta.url), "utf8"),{
    url:"https://brasswake.test/", pretendToBeVisual:true,
  });
  const {window} = dom;
  t.after(()=>window.close());
  let frame;
  const controls = {
    window,
    document:window.document,
    localStorage:window.localStorage,
    requestAnimationFrame(fn) {frame=fn;return 1;},
  };
  for (const [name, value] of Object.entries(controls)) {
    const old = Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true});
    t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else delete globalThis[name];});
  }
  const q = selector => window.document.querySelector(selector);
  const click = selector => q(selector).click();
  const text = selector => q(selector).textContent;
  const press = (key,type="keydown",extra={}) =>
    window.document.body.dispatchEvent(new window.KeyboardEvent(type,{key,bubbles:true,cancelable:true,...extra}));
  const canvas = q("#world");
  const {width,height} = canvas;
  let painted = 0, wires = 0;
  const labels=[], markers=[];
  canvas.getContext = () => new Proxy({ fillRect() {painted++; if(this.fillStyle==="#f7895e")markers.push("unpowered");}, strokeRect(){if(this.strokeStyle==="#e47e67")markers.push("out of reach");}, quadraticCurveTo(){wires++;}, fillText(text){labels.push(text);} }, {
    get:(target,key)=>Reflect.has(target,key)?Reflect.get(target,key):()=>{},
  });
  canvas.getBoundingClientRect = () => new window.DOMRect(0,0,width,height);
  const guide = q("#guide");
  guide.showModal = () => {guide.open=true;};
  guide.close = () => {guide.open=false;};
  const w = createWorld();
  assert.equal(place(w,"assembler",9,10,1),true);
  assert.equal(place(w,"generator",7,10,1),true);
  assert.equal(place(w,"pole",7,11,1),true);
  assert.equal(transfer(w,at(w,7,10),"coal",5),true);
  w.inventory.plate = 4;
  assert.equal(place(w,"pole",7,12,1),true);
  assert.equal(place(w,"belt",8,13,1),true);
  assert.equal(place(w,"furnace",9,13,1),true);
  assert.equal(place(w,"lab",13,11,1),true);
  at(w,8,13).inv.ore=1;
  at(w,9,13).out.plate=2;
  w.tick=297;
  const hover = (x,y) => canvas.dispatchEvent(new window.MouseEvent("mousemove",{
    clientX: width/2 + (x-w.player.x)*38,
    clientY: height/2 + (y-w.player.y)*38,
    bubbles:true,
  }));
  const current = () => deserialize(window.localStorage.getItem(storageKey));

  await import("../../../src/main.ts");
  let now = performance.now();
  const step = (n=1) => { for(let i=0;i<n;i++) frame(now+=110); };
  assert.match(text("#notice"),/Welcome/);
  click("#load");
  assert.match(text("#notice"),/No local save/);
  window.localStorage.setItem(storageKey,serialize(w));
  click("#load");
  assert.match(text("#notice"),/restored/);
  step(2);
  assert.ok(painted>0);
  assert.ok(wires>0,"neighboring poles draw a cable");
  assert.ok(markers.includes("unpowered"),"the disconnected lab shows the warning marker");
  hover(25,10);
  step();
  assert.ok(markers.includes("out of reach"),"distant cells use the out-of-reach border");
  step(4);
  assert.ok(current().tick>=300,"300th tick autosaves");
  hover(9,13);
  click("#world");
  assert.match(text("#inspection"),/Output: plate 2/);
  click("#take");
  assert.match(text("#inspection"),/Output: empty/);
  hover(9,10);
  click("#world");
  assert.match(text("#inspection"),/assembler/);
  click("#recipe");
  assert.match(text("#recipe"),/survey/);
  click("#recipe");
  assert.match(text("#recipe"),/gear/);
  click('[data-feed="coal"]');
  assert.match(text("#notice"),/Cannot insert/);
  click('[data-feed="plate"]');
  click("#recipe");
  assert.match(text("#notice"),/Empty inputs/);
  click("#rotate");
  click("#take");
  click("#save");
  assert.equal(at(current(),9,10).dir,2);
  hover(9,10);
  press("r");
  click("#save");
  assert.equal(at(current(),9,10).dir,3,"R rotates the machine when no tool is selected");
  hover(8,10);
  press("r");
  click("#save");
  assert.equal(at(current(),9,10).dir,3,"R on an empty tile leaves machines alone");
  assert.ok(at(current(),9,10).inv.plate>0);

  click("#satchel");
  assert.match(text("#inventory"),/handcrafting/);
  click('[data-craft="beacon"]');
  assert.match(text("#notice"),/Missing ingredients/);
  click('[data-craft="belt"]');
  assert.match(text("#notice"),/Crafted|Missing ingredients/);
  press("e");
  assert.ok(q("#satchel"));
  click('[data-kind="drill"]');
  hover(8,11);
  click("#world");
  assert.match(text("#notice"),/Cannot build/);
  step();
  assert.ok(labels.some(label=>label.startsWith("⚒")),"selected construction previews its facing");
  click('[data-kind="drill"]');
  assert.equal(q(".tool.selected"),null);
  press("2");
  hover(8,11);
  click("#world");
  assert.match(text("#notice"),/belt placed/);
  press("r");
  hover(8,12);
  click("#world");
  click("#save");
  assert.equal(at(current(),8,12).dir,2);
  assert.equal(canvas.dispatchEvent(new window.MouseEvent("contextmenu",{bubbles:true,cancelable:true})),false);
  assert.match(text("#notice"),/recovered/);
  canvas.dispatchEvent(new window.MouseEvent("contextmenu",{bubbles:true,cancelable:true}));
  assert.match(text("#notice"),/No reachable/);
  press("q");
  hover(8,12);
  click("#world");
  assert.match(text("#notice"),/Select a machine/);

  click("#help");
  assert.equal(guide.open,true);
  assert.equal(text("#pause"),"Resume");
  press("d");
  step(3);
  click("#closeGuide");
  assert.equal(guide.open,false);
  assert.equal(text("#pause"),"Pause");
  press(" ", "keydown");
  assert.equal(text("#pause"),"Resume");
  press(" ","keyup");
  click("#pause");
  press("d");
  step(3);
  window.dispatchEvent(new window.Event("blur"));
  click("#save");
  assert.ok(current().player.x>8);
  window.localStorage.setItem(storageKey,"{broken");
  click("#load");
  assert.match(text("#notice"),/retained/);
  click("#new");
  assert.equal(current().player.x,8);
  assert.equal(current().entities.length,0);
  hover(6,8);
  click("#world");
  assert.match(text("#notice"),/ore: 70 remaining/);
  const pressed = new window.KeyboardEvent("keydown",{key:"f",bubbles:true,repeat:true});
  q("#save").focus();
  q("#save").dispatchEvent(pressed);
  assert.notEqual(window.document.activeElement,q("#save"));
  step();
  assert.match(text("#notice"),/Mined one resource/);
  step(5);
  press("f","keyup");
  click("#save");
  assert.ok(current().inventory.ore>=2);
  hover(8,10);
  press("f");
  step(6);
  press("f","keyup");
  assert.match(text("#notice"),/Mine bare deposits/);
  const zoom = new window.WheelEvent("wheel",{deltaY:-2000,bubbles:true,cancelable:true});
  assert.equal(canvas.dispatchEvent(zoom),false);
  step();
  assert.match(text("#coordinates"),/168%/);
  click("#help");
  guide.dispatchEvent(new window.Event("cancel"));
  assert.equal(text("#pause"),"Pause");
  guide.close();
  const completion = createWorld();
  completion.research=8;
  window.localStorage.setItem(storageKey,serialize(completion));
  click("#load");
  assert.match(text("#objective"),/Raise a beacon/);
  completion.won=true;
  window.localStorage.setItem(storageKey,serialize(completion));
  click("#load");
  assert.match(text("#objective"),/SIGNAL RECEIVED/);
  window.localStorage.removeItem(storageKey);
  const oldSet=window.Storage.prototype.setItem;
  window.Storage.prototype.setItem=()=>{throw Error("storage unavailable");};
  try {
    click("#save");
    assert.match(text("#notice"),/Storage unavailable/);
  } finally {window.Storage.prototype.setItem=oldSet;}
});
