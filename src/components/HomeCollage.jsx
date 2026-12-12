import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import images from '../data/images.json';
import { selectContactPhotos } from '../data/contactSheet';

const photos = selectContactPhotos();
const assemblyDuration = 850;
const waveDelay = 50;
// Print centre (%), rotation, width (%), height/width and stacking order.
const placements = [
  [47, 46, -6, 37, 1.11, 20], [44, 82, -7, 34, .76, 17],
  [23, 51, -7, 27, 1, 3], [20, 64, 9, 31, 1.06, 19],
  [71, 26, 10, 31, 1.2, 16], [26, 24, -13, 36, .92, 15],
  [79, 45, -8, 25, .9, 4], [77, 64, 8, 37, .86, 18],
  [33, 37, 7, 28, 1.1, 6], [69, 75, 17, 27, 1, 7],
  [34, 62, -15, 31, .8, 5], [47, 23, 5, 27, .87, 10],
  [61, 45, 10, 27, 1, 2], [63, 47, -8, 25, 1.15, 8],
  [27, 26, 4, 25, 1, 1], [28, 73, -14, 26, 1, 9],
  [72, 60, -17, 27, 1, 1], [52, 67, 15, 30, .82, 11],
  [16, 42, -7, 23, 1.12, 12], [83, 49, -7, 24, 1.04, 13],
];
const roaming = {
  2: [4, 51, -11], 6: [45, 9, 12], 10: [5, 91, -8],
  12: [95, 27, 9], 14: [5, 9, 8], 16: [93, 87, -9],
};

// Five small stacks keep the portrait in the middle of a shallow phone layout.
const stripStacks = [
  [1, 5, 8, 14], [3, 2, 10, 18], [0, 6, 11, 17],
  [7, 9, 12, 19], [4, 13, 15, 16],
];

function stripPosition(index, size) {
  const column = stripStacks.findIndex(stack => stack.includes(index));
  const depth = stripStacks[column].indexOf(index);
  const [, , , , ratio] = placements[index];
  const tilt = [-10, 6, -4, 9, -6][column] + depth * 3;
  const width = Math.min(size.width * (size.width < 200 ? .37 : .235), size.height * .65);
  const spacing = Math.min((size.width - width * 1.2) / 4, width * .89);
  const cx = size.width / 2 + (column - 2) * spacing;
  const cy = size.height * (column % 2 ? .55 : .47);
  const scale = width * (index === 0 ? 1.08 : 1 - depth * .05) / 100;
  return new DOMMatrix().translate(cx, cy).rotate(tilt).scale(scale).translate(-50, -50 * ratio).toString();
}

function printPosition(index, size, bounds) {
  const [x, y, tilt, width, ratio] = placements[index];
  const free = window.innerWidth >= 1000 && roaming[index];
  const spread = Math.min(size.width, size.height * 1.08);
  const scale = (free ? Math.min(86, window.innerWidth * .054) : spread * width / 100) / 100;
  const cx = free ? window.innerWidth * free[0] / 100 - bounds.left : size.width / 2 + (x - 50) * spread / 100;
  const cy = free ? window.innerHeight * free[1] / 100 - bounds.top : size.height * y / 100;
  return new DOMMatrix().translate(cx, cy).rotate(free ? free[2] : tilt).scale(scale).translate(-50, -50 * ratio).toString();
}
function setDriftBounds(tile, frame, drift, canvas) {
  const matrix = new DOMMatrix(tile.style.transform), inverse = matrix.inverse();
  const width = parseFloat(frame.style.width), height = parseFloat(frame.style.height);
  const bounds = canvas.getBoundingClientRect();
  const wide = tile.classList.contains('contact-tile--roaming');
  const area = wide ? {left:0,top:0,right:window.innerWidth,bottom:window.innerHeight} : bounds;
  const inset = Math.min(12, bounds.height * .055);
  const desiredX = parseFloat(drift.style.getPropertyValue('--drift-x'));
  const desiredY = parseFloat(drift.style.getPropertyValue('--drift-y'));
  const fit = (x,y) => {
    const translated = matrix.translate(x,y);
    const corners = [[0,0],[width,0],[0,height],[width,height]].map(([px,py])=>translated.transformPoint({x:px,y:py}));
    const left = Math.min(...corners.map(point=>point.x))+bounds.left;
    const right = Math.max(...corners.map(point=>point.x))+bounds.left;
    const top = Math.min(...corners.map(point=>point.y))+bounds.top;
    const bottom = Math.max(...corners.map(point=>point.y))+bounds.top;
    const dx = left<area.left+inset ? area.left+inset-left : right>area.right-inset ? area.right-inset-right : 0;
    const dy = top<area.top+inset ? area.top+inset-top : bottom>area.bottom-inset ? area.bottom-inset-bottom : 0;
    return [x+inverse.a*dx+inverse.c*dy,y+inverse.b*dx+inverse.d*dy];
  };
  for (const [name,point] of [['start',fit(0,0)],['from',fit(-desiredX*.65,-desiredY*.65)],['to',fit(desiredX,desiredY)]]) {
    drift.style.setProperty('--bounded-'+name+'-x',point[0]+'px');
    drift.style.setProperty('--bounded-'+name+'-y',point[1]+'px');
  }
}
export default function HomeCollage() {
  const board = useRef(null);
  const tiles = useRef([]);
  const animations = useRef([]);
  const touch = useRef(false);
  const firstTouch = useRef(false);
  const previousSize = useRef(null);
  const drag = useRef(null);
  const manualTransforms = useRef({});
  const [draggingIndex,setDraggingIndex] = useState(null);
  const [selectedPhoto,setSelectedPhoto] = useState(null);
  const [size,setSize] = useState({width:600,height:650});
  const [assembled,setAssembled] = useState(false);
  const [ready,setReady] = useState(false);
  const [paused,setPaused] = useState(false);
  const [hidden,setHidden] = useState(document.hidden);
  useEffect(()=>{const update=()=>setHidden(document.hidden);document.addEventListener('visibilitychange',update);return ()=>document.removeEventListener('visibilitychange',update);},[]);
  const [reduced,setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({width:entry.contentRect.width,height:entry.contentRect.height}));
    observer.observe(board.current);
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(media.matches);
    media.addEventListener('change',change);
    return () => {observer.disconnect(); media.removeEventListener('change',change);};
  },[]);
  useLayoutEffect(() => {
    const resized = !previousSize.current || previousSize.current.width !== size.width || previousSize.current.height !== size.height;
    previousSize.current = size;
    if (resized) manualTransforms.current = {};
    const compact = assembled || reduced;
    const strip = window.innerWidth < 1000 && (size.width > size.height * 1.75 || size.height < 120);
    const cols = strip && size.width > 200 ? Math.ceil(photos.length / 2) : Math.ceil(Math.sqrt(photos.length));
    const rows = Math.ceil(photos.length / cols);
    const sheet = strip ? Math.min(size.width, size.height * cols / rows) : Math.min(size.width * .64, size.height * 1.06);
    const bounds = board.current.getBoundingClientRect();
    const cell = sheet / cols;
    const gap = strip ? 2 : Math.max(3,size.width * .007);
    const waveCount = cols + rows - 2;
    const timer = setTimeout(() => setReady(compact),reduced ? 0 : compact ? assemblyDuration + waveCount * waveDelay : 0);
    if (!compact) setReady(false);
    tiles.current.forEach((tile,index) => {
      if (!tile) return;
      const col = index % cols, row = Math.floor(index / cols);
      const transform = compact
        ? `translate3d(${(size.width-sheet)/2+col*cell}px,${(size.height-rows*cell)/2+row*cell}px,0) rotate(0deg) scale(${(cell-gap)/100})`
        : strip ? stripPosition(index, size) : manualTransforms.current[index] || printPosition(index, size, bounds);
      const frameSize = {width:'100px',height:compact ? '100px' : placements[index][4] * 100 + 'px'};
      const drift = tile.querySelector('.contact-drift');
      const frame = tile.querySelector('.contact-frame');
      // Preserve the visible position, including drift, on interrupted assembly.
      const visibleTransform = new DOMMatrix(getComputedStyle(tile).transform)
        .multiply(new DOMMatrix(getComputedStyle(drift).transform));
      const previousFrame = {width:getComputedStyle(frame).width,height:getComputedStyle(frame).height};
      animations.current[index]?.forEach(animation => animation.cancel());
      drift.style.animationName = compact ? 'none' : '';
      drift.style.transform = compact ? 'none' : '';
      tile.style.transform = transform;
      frame.style.width = frameSize.width;
      frame.style.height = frameSize.height;
      if (!compact) setDriftBounds(tile,frame,drift,board.current);
      const fromTransform = visibleTransform.multiply(new DOMMatrix(getComputedStyle(drift).transform).inverse()).toString();
      if (reduced || resized || !tile.dataset.initialized) tile.dataset.initialized='true';
      else {
        const timing = { duration:assemblyDuration,delay:(compact ? row+col : waveCount-row-col)*waveDelay,
          easing:'cubic-bezier(.35,0,.25,1)',fill:'backwards' };
        animations.current[index] = [
          tile.animate([{transform:fromTransform},{transform}],timing),
          frame.animate([previousFrame,frameSize],timing),
        ];
      }
    });
    return () => clearTimeout(timer);
  },[assembled,reduced,size]);
  const movePhoto = (index,x,y) => {
    const tile = tiles.current[index];
    const matrix = new DOMMatrix(tile.style.transform);
    const bounds = tile.querySelector('.contact-frame').getBoundingClientRect();
    const left = bounds.left - matrix.e, top = bounds.top - matrix.f;
    x = Math.max(10-left,Math.min(window.innerWidth-left-bounds.width-10,x));
    y = Math.max(10-top,Math.min(window.innerHeight-top-bounds.height-10,y));
    matrix.e = x; matrix.f = y;
    tile.style.transform = matrix.toString();
    manualTransforms.current[index] = tile.style.transform;
  };
  const beginDrag = (event,index) => {
    if (event.button !== 0 || assembled || reduced) return;
    event.preventDefault(); event.stopPropagation();
    const tile = tiles.current[index], drift = tile.querySelector('.contact-drift');
    const matrix = new DOMMatrix(getComputedStyle(tile).transform).multiply(new DOMMatrix(getComputedStyle(drift).transform));
    const frame = tile.querySelector('.contact-frame');
    const frameSize = {width:getComputedStyle(frame).width,height:getComputedStyle(frame).height};
    animations.current[index]?.forEach(animation=>animation.cancel());
    Object.assign(frame.style,frameSize);
    drift.style.animationName='none'; drift.style.transform='none';
    tile.style.transform=matrix.toString();
    drag.current={index,x:event.clientX,y:event.clientY,matrix};
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggingIndex(index);
  };
  const endDrag = event => {
    if (!drag.current) return;
    const index=drag.current.index;
    if(Math.hypot(event.clientX-drag.current.x,event.clientY-drag.current.y)<5)setSelectedPhoto(index);
    else setSelectedPhoto(null);
    const tile=tiles.current[index], drift=tile.querySelector('.contact-drift');
    const droppedTransform=new DOMMatrix(tile.style.transform);
    setDriftBounds(tile,tile.querySelector('.contact-frame'),drift,board.current);
    drift.style.animationDelay='0s';
    drift.style.animationName=''; drift.style.transform='';
    // Resume at the drop location without jumping to the drift animation's phase.
    const resumedDrift=new DOMMatrix(getComputedStyle(drift).transform);
    tile.style.transform=droppedTransform.multiply(resumedDrift.inverse()).toString();
    manualTransforms.current[index]=tile.style.transform;
    drag.current=null; setDraggingIndex(null);
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  };
  useEffect(()=>{
    if(selectedPhoto===null)return;
    const place=event=>{
      if(event.target.closest('a,button,.contact-tile'))return;
      const bounds=board.current.getBoundingClientRect();
      movePhoto(selectedPhoto,event.clientX-bounds.left,event.clientY-bounds.top);
      const tile=tiles.current[selectedPhoto];
      setDriftBounds(tile,tile.querySelector('.contact-frame'),tile.querySelector('.contact-drift'),board.current);
      setSelectedPhoto(null);
    };
    const cancel=event=>{if(event.key==='Escape')setSelectedPhoto(null);};
    window.addEventListener('pointerdown',place);window.addEventListener('keydown',cancel);
    return ()=>{window.removeEventListener('pointerdown',place);window.removeEventListener('keydown',cancel);};
  },[selectedPhoto,size]);
  const renderPhoto = (photo,index) => {
    const movable = window.innerWidth >= 1000 && Boolean(roaming[index]);
    const info=images[photo.src],variants=info?.variants||[];
    return <span className={'contact-tile'+(index===0?' contact-tile--portrait':'')+(movable?' contact-tile--roaming':'')+(draggingIndex===index?' is-dragging':'')+(selectedPhoto===index?' is-selected':'')}
      key={photo.src} ref={node=>{tiles.current[index]=node;}} style={{zIndex:movable?1:placements[index][5]}}
      role={movable?'button':undefined} tabIndex={movable&&!assembled&&!reduced?0:undefined}
      aria-label={movable?'Move photograph: '+photo.alt:undefined} aria-describedby={movable?'photo-drag-help':undefined}
      onPointerDown={movable?event=>beginDrag(event,index):undefined}
      onPointerMove={movable?event=>{if(drag.current?.index!==index)return;event.preventDefault();const current=drag.current;movePhoto(index,current.matrix.e+event.clientX-current.x,current.matrix.f+event.clientY-current.y);}:undefined}
      onPointerUp={movable?endDrag:undefined} onPointerCancel={movable?endDrag:undefined} onLostPointerCapture={movable?endDrag:undefined}
      onKeyDown={movable?event=>{
        const steps={ArrowLeft:[-20,0],ArrowRight:[20,0],ArrowUp:[0,-20],ArrowDown:[0,20]};
        if(steps[event.key]){event.preventDefault();const matrix=new DOMMatrix(tiles.current[index].style.transform);movePhoto(index,matrix.e+steps[event.key][0],matrix.f+steps[event.key][1]);}
        if(event.key==='Enter'||event.key===' '){event.preventDefault();board.current.focus();setAssembled(true);}
      }:undefined}>
      <span className="contact-drift" style={{
        animationDuration: (8+index%5*1.25)+'s',
        animationDelay: (-index*2.1)+'s',
        '--drift-x': (movable ? (roaming[index][0] < 10 ? 32 : -76) : (index%2?-1:1)*(6+index%3*3))+'px',
        '--drift-y': (movable ? (roaming[index][1] < 35 ? 170 : -170) : (index%3?-1:1)*(5+index%4*2))+'px',
      }}>
        <span className="contact-frame"><img src={variants[0]?.src||photo.src} srcSet={variants.map(v=>`${v.src} ${v.width}w`).join(", ")} sizes="(max-width: 700px) 135px, 215px" width="100" height="100" alt="" draggable="false" decoding="async" loading="eager" onError={event=>{if(event.currentTarget.dataset.originalFallback)return;event.currentTarget.dataset.originalFallback='true';event.currentTarget.srcset='';event.currentTarget.src=photo.src;}}/></span>
      </span>
    </span>;
  };
  const wide = window.innerWidth >= 1000;
  return <div className={'contact-sheet-wrap'+((assembled||reduced)?' is-assembled':'')+(paused||hidden?' is-paused':'')}>
    <span className="sr-only" id="photo-drag-help">Drag to move this photograph, or click it and then click an empty area to place it. Use arrow keys to move it with the keyboard, or Enter to return to the contact sheet.</span>
    {selectedPhoto!==null&&<p className="photo-place-hint" role="status">Click an empty area to place the photo. Escape to cancel.</p>}
    <Link ref={board} to="/more-about-me" className={'contact-canvas'+((assembled||reduced)?' is-assembled':'')+(ready?' is-ready':'')+(paused||hidden?' is-paused':'')}
      aria-label="More about me: travel, music, fitness, and life outside work"
      onPointerEnter={event=>{if(event.pointerType!=='touch'&&!drag.current)setAssembled(true);}}
      onPointerLeave={event=>{if(event.pointerType!=='touch')setAssembled(false);}}
      onPointerDown={event=>{touch.current=event.pointerType==='touch';firstTouch.current=touch.current&&!assembled&&!reduced;}}
      onFocus={()=>setAssembled(true)} onBlur={()=>setAssembled(false)}
      onClick={event=>{if(firstTouch.current){event.preventDefault();firstTouch.current=false;setAssembled(true);}}}>
      {photos.map((photo,index)=>wide&&roaming[index]?null:renderPhoto(photo,index))}
      <svg className="print-rays" viewBox="0 0 65 62" aria-hidden="true">
        <path d="M12 36 2 12M27 29Q31 17 36 3M39 42Q49 33 62 30"/>
      </svg>
      <span className="contact-overlay">More About Me <span aria-hidden="true">&#8599;</span></span>
    </Link>
    {wide&&photos.map((photo,index)=>roaming[index]?renderPhoto(photo,index):null)}
    <div className="contact-caption">
      <Link className="contact-explore" to="/more-about-me">
        <svg aria-hidden="true" viewBox="0 0 79 66"><path d="M74 59C45 65 6 47 14 7M3 25Q9 13 14 6L28 20"/></svg>
        More About Me <span aria-hidden="true">&#8599;</span>
      </Link>
      <span className="touch-caption">{assembled||reduced?"Tap the contact sheet to explore":"Tap to arrange the photographs"}</span>
      <button onClick={()=>setPaused(value=>!value)} aria-pressed={paused}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d={paused?'M4 2 14 8 4 14Z':'M4 2h2.6v12H4zM10 2h2.6v12H10z'}/></svg>
        <span>{paused?'Resume motion':'Pause motion'}</span>
      </button>
    </div>
  </div>;
}
