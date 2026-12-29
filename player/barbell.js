import * as THREE from "../vendor/three/three.module.min.js";

// Dimensions are in mm. Keep the 1.31 m grip and both ends in frame even
// for the calculator's largest stack, compressing only the plate widths.
const HALF_GRIP = 655, COLLAR = 32, END = 1100;
const PI = Math.PI;
const clamp = THREE.MathUtils.clamp;

function texture(size, paint) {
  const image = document.createElement("canvas");
  image.width = image.height = size;
  paint(image.getContext("2d"), size);
  const map = new THREE.CanvasTexture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// A studio reflection with long strip lights along the steel cylinders.
function steelFinish() {
  return texture(512, (ctx, n) => {
    const g = ctx.createLinearGradient(0, 0, 0, n);
    for (const [at, color] of [
      [0,"#444455"], [.07,"#e3ecff"], [.17,"#788399"], [.28,"#fafcff"],
      [.36,"#e8ecf4"], [.46,"#8993a8"], [.51,"#353a49"], [.61,"#11121d"],
      [.76,"#686683"], [.84,"#b6bad1"], [.91,"#424258"], [1,"#111421"]
    ]) g.addColorStop(at, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, n, n);
    const rim = ctx.createLinearGradient(0, 0, n, 0);
    for (const [at, alpha] of [[0,.8],[.13,0],[.84,0],[1,.8]]) {
      rim.addColorStop(at, "rgba(32,32,48," + alpha + ")");
    }
    ctx.fillStyle = rim;
    ctx.fillRect(0,0,n,n);
  });
}

function gripFinish() {
  const map = texture(128, (ctx,n) => {
    ctx.fillStyle = "#aaaaaf";
    ctx.fillRect(0,0,n,n);
    for (let x=-n; x<=n; x+=16) {
      for (const dir of [-1,1]) {
        for (const [shift,color] of [[0,"#72727d"],[3,"#ffffff"]]) {
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x+shift,dir>0?0:n);
          ctx.lineTo(x+n+shift,dir>0?n:0);
          ctx.stroke();
        }
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.5, 5);
  return map;
}

function facePrint(plate, unit) {
  return texture(512, (ctx,n) => {
    ctx.translate(n/2,n/2);
    ctx.fillStyle = plate.darkText ? "#202534" : "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let side=0; side<2; side++) {
      ctx.font = "900 49px Arial";
      [..."P-LIFT"].forEach((letter,i) => {
        ctx.save();
        ctx.rotate((i-2.5)*.22);
        ctx.fillText(letter,0,-171);
        ctx.restore();
      });
      ctx.font = "bold 60px Arial";
      ctx.fillText(plate.w,166,-12,105);
      ctx.font = "bold 24px Arial";
      ctx.fillText(unit.toUpperCase(),166,31);
      ctx.rotate(PI);
    }
  });
}

export function createBarbell(stage) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", {antialias:true, alpha:true});
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({canvas,context,alpha:true,antialias:true});
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,1,8000);
  const bar = new THREE.Group();
  scene.add(bar);
  const load = new THREE.Group();
  bar.add(load);
  const chrome = new THREE.MeshMatcapMaterial({matcap:steelFinish()});
  const grip = new THREE.MeshMatcapMaterial({matcap:chrome.matcap,map:gripFinish()});
  const black = new THREE.MeshPhongMaterial({color:0x161624,specular:0x535365});
  const marking = new THREE.MeshBasicMaterial({color:0x292b39});
  const light = (x,y,z,power,color) => {
    const lamp = new THREE.DirectionalLight(color,power);
    lamp.position.set(x,y,z);
    scene.add(lamp);
  };
  scene.add(new THREE.HemisphereLight(0xe6edff,0x665576,1.25));
  light(3,6,4,2.1,0xffffff);
  light(-3,2,1,1.1,0xcbdeff);
  light(-1,3,-5,3.3,0xcbbaff);

  function mesh(parent,geo,mat,x) {
    const item = new THREE.Mesh(geo,mat);
    item.position.x = x;
    parent.add(item);
    return item;
  }
  function cylinder(parent,mat,x,r,length) {
    const item = mesh(parent,new THREE.CylinderGeometry(r,r,length,80),mat,x);
    item.rotation.z = -PI/2;
  }
  function turned(parent,mat,x,profile) {
    const path = profile.map(([along,r])=>new THREE.Vector2(r,along));
    mesh(parent,new THREE.LatheGeometry(path,96),mat,x).rotation.z = -PI/2;
  }
  cylinder(bar,chrome,0,16,HALF_GRIP*2);
  cylinder(bar,grip,0,16.4,145);
  for (const side of [-1,1]) {
    cylinder(bar,grip,side*434,16.45,420);
    for (const x of [405,455]) {
      cylinder(bar,chrome,side*x,16.8,11);
      cylinder(bar,marking,side*x,17,4);
    }
    const end = new THREE.Group();
    end.rotation.y = side === 1 ? 0 : PI;
    bar.add(end);
    turned(end,chrome,HALF_GRIP,[[0,0],[0,34],[4,39],[27,39],[32,35],[32,0]]);
    cylinder(end,black,HALF_GRIP+12,39.5,6);
    cylinder(end,chrome,(END+HALF_GRIP+COLLAR)/2,26,END-HALF_GRIP-COLLAR);
    cylinder(end,black,END-17,26.5,7);
    cylinder(end,black,END+1,21,2);
    cylinder(end,chrome,END+2,13,2);
  }

  let yaw = .42, frame = 0, disposed = false, drag = null;
  function draw() {
    frame = 0;
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h || disposed) return;
    const ratio = clamp(window.devicePixelRatio || 1, 1.5, 2.5);
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    if (canvas.width !== Math.floor(w*ratio) || canvas.height !== Math.floor(h*ratio)) {
      renderer.setSize(w,h,false);
    }
    const pitch = .19;
    camera.position.set(Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(4000);
    camera.lookAt(0,0,0);
    // Project the end caps and outer edges of the largest possible disc.
    const sx = Math.abs(Math.sin(yaw)), cx = Math.cos(yaw);
    const width = Math.max((END+4)*cx+28*sx, (HALF_GRIP+COLLAR+365)*cx+230*sx);
    const height = 230+(HALF_GRIP+COLLAR+365)*sx*Math.sin(pitch);
    const scale = Math.max(width/(w*.458),height/(h*.445));
    camera.left = -w*scale/2; camera.right = -camera.left;
    camera.top = h*scale/2; camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }
  function schedule() {
    if (!frame && !disposed) frame = requestAnimationFrame(draw);
  }
  const observer = new ResizeObserver(schedule);
  observer.observe(stage);
  canvas.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = {x:e.clientX, yaw};
  });
  canvas.addEventListener("pointermove", e => {
    if (!drag || !e.isPrimary) return;
    yaw = clamp(drag.yaw - (e.clientX-drag.x)*2/stage.clientWidth,-.95,.95);
    schedule();
  });
  canvas.addEventListener("lostpointercapture",()=>{drag=null;});
  canvas.addEventListener("dblclick",()=>{yaw=.42; schedule();});
  canvas.addEventListener("webglcontextlost",()=>canvas.hidden=true);
  canvas.addEventListener("webglcontextrestored",()=>{canvas.hidden=false; schedule();});
  stage.append(canvas);

  function release(group) {
    const materials = new Set();
    group.traverse(obj=>{
      obj.geometry?.dispose();
      if (obj.material) materials.add(obj.material);
    });
    for (const material of materials) {
      material.map?.dispose();
      material.dispose();
    }
    group.clear();
  }
  return {
    update(plates, unit, options = {}) {
      const showRimNumbers = options.showRimNumbers !== false;
      release(load);
      const total = plates.reduce((sum,p)=>sum+p.thick*3.6,0);
      const factor = Math.min(1, (365-plates.length*2)/Math.max(1,total));
      let offset = HALF_GRIP+COLLAR;
      for (const p of plates) {
        const r = p.h*2.05, t = p.thick*3.6*factor, b = Math.min(5,t/6);
        const rubber = new THREE.MeshPhongMaterial({color:new THREE.Color(p.color).multiplyScalar(.78),shininess:32,specular:0x494959});
        const hub = new THREE.MeshMatcapMaterial({matcap:chrome.matcap});
        const ink = new THREE.MeshBasicMaterial({map:facePrint(p,unit),transparent:true,depthWrite:false});
        const edge = showRimNumbers ? new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,map:texture(256,(ctx,n)=>{
          ctx.translate(n/2,n/2);
          ctx.rotate(-PI/2);
          ctx.textAlign="center";
          ctx.textBaseline="middle";
          ctx.font="900 170px Arial";
          ctx.fillStyle=p.darkText?"#161a28":"#fff";
          ctx.fillText(p.w,0,6,213);
        })}) : null;
        for (const side of [-1,1]) {
          const x = side*(offset+t/2), half=t/2;
          const profile = [[0,r],[half-b,r],[half-b*.3,r-b*.3],[half,r-b],
            [half,r*.92],[half-b*.25,r*.91],[half,r*.9],[half,r*.88],
            [half-b,r*.85],[half-b,r*.82],[half-b,r*.48],[half-b,r*.45],
            [half,r*.42],[half,r*.4],[half,27]];
          const other = profile.slice(1).reverse().map(([ax,rad])=>[-ax,rad]);
          turned(load,rubber,x,[...other,...profile]);
          cylinder(load,hub,x,Math.min(60,r*.4),t+2);
          for (const sign of [-1,1]) {
            const face = mesh(load,new THREE.RingGeometry(r*.46,r*.84,80),ink,x+sign*(half-b+.6));
            face.rotation.y = sign*PI/2;
            const {position, uv} = face.geometry.attributes;
            for (let i = 0; i < position.count; i++) {
              uv.setXY(i, .5 + position.getX(i)/(2*r), .5 + position.getY(i)/(2*r));
            }
          }
          if (edge) {
            const arc = Math.min(1.1,1.38*t/r);
            const label = mesh(load,new THREE.CylinderGeometry(r+.45,r+.45,t*.89,24,1,true,-arc/2-.17,arc),edge,x);
            label.rotation.z = -PI/2;
          }
        }
        offset+=t+2;
      }
      schedule();
    },
    dispose() {
      disposed=true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      release(bar);
      chrome.matcap.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }
  };
}

