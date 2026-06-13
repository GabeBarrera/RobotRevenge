/* ============================================================
   CIRCUIT BREAKER — vertical robot climber
   Plain canvas game. No dependencies. GitHub Pages ready.
   ============================================================ */
(() => {
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const VW = 960, VH = 600;

/* ---------- tunables ---------- */
const GRAV = 0.72;
const MOVE = 3.7;
const AIR_MOVE = 3.2;
const JUMP_V = -16.6;
const PLAYER_W = 30, PLAYER_H = 46;
const ENEMY_W = 30, ENEMY_H = 46;
const MAX_HP = 100;
const START_LIVES = 3;
const ENEMY_HITS = 5;          // punches to break a red bot
const PUNCH_DMG_FRAME = 9;     // frame the punch connects
const PUNCH_LEN = 18;          // total punch frames
const PUNCH_CD = 12;           // frames before next punch
const PUNCH_REACH = 40;

/* ---------- world / level ----------
   Each platform: {x, y, w}  (y = top surface). thickness fixed.
   Enemy flag + type on some platforms. Climbing zig-zag upward. */
const PLAT_T = 16;
// wide solid ground floor at the base of the tower (safe spawn, no instant pit)
const GROUND = { x: 20, y: 4180, w: 920, ground: true };
const V_STEP = 156;          // vertical gap between platforms (clears one jump)
const FIRST_Y = 4030;        // top surface of first platform above the ground
const SUMMIT_Y = 700;        // top of the climb
const FALL_HURT = 320;       // px of free-fall before landing damage kicks in

let platforms = [];
let enemies = [];
const WORLD_BOTTOM = GROUND.y + 240;
const WORLD_TOP = SUMMIT_Y - 160;

// Build a deterministic, reachable zig-zag of platforms + enemy placements.
// Returns {platforms, enemySpecs}. Centers alternate L/R with small gaps so
// every gap is clearable with one running jump.
function buildLevel(){
  const plats = [ { ...GROUND } ];
  const specs = [];
  const centers = [320, 560];          // alternating column centers
  let idx = 0;
  for (let y = FIRST_Y; y >= SUMMIT_Y; y -= V_STEP, idx++){
    const wide = (idx % 3 === 2);        // every 3rd platform is a combat arena
    const w = wide ? 280 : 200;
    const center = centers[idx % 2];
    let x = center - w/2;
    x = Math.max(30, Math.min(VW - 30 - w, x));
    plats.push({ x, y, w });
    // enemies: none on the first two (ramp-up); then most platforms get one
    if (idx >= 2){
      const top = (y <= SUMMIT_Y);
      let type = null;
      if (top || wide) type = 'knocker';
      else if (idx % 2 === 0) type = 'patrol';
      else if (idx % 4 === 1) type = 'patrol';
      if (type) specs.push({ x, y, w, type });
    }
  }
  return { plats, specs };
}

/* ---------- parallax city ---------- */
function makeRng(seed){ let s = seed>>>0; return () => { s = (s*1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
let bgLayers = [];
function buildCity(){
  bgLayers = [];
  const layerDefs = [
    { factor: 0.22, color: '#0c1430', neon: '#1c3a66', glow: 0.10, density: 90, wMin: 46, wMax: 92 },
    { factor: 0.42, color: '#111b40', neon: '#2a5fae', glow: 0.16, density: 80, wMin: 40, wMax: 78 },
    { factor: 0.64, color: '#16234f', neon: '#3f7fd6', glow: 0.22, density: 70, wMin: 34, wMax: 64 },
  ];
  layerDefs.forEach((def, li) => {
    const rng = makeRng(9173 + li*577);
    const blds = [];
    for (let i = 0; i < def.density; i++){
      const x = rng() * (VW + 200) - 100;
      const w = def.wMin + rng() * (def.wMax - def.wMin);
      const h = 90 + rng() * 280;
      // world-y of building base, spread across the climb
      const baseY = WORLD_TOP - 200 + rng() * (WORLD_BOTTOM - WORLD_TOP + 400);
      const wins = [];
      const cols = Math.max(1, Math.floor(w / 14));
      const rows = Math.max(2, Math.floor(h / 18));
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++){
        if (rng() < 0.34) wins.push({ wx: 5 + c*14, wy: 8 + r*18, hue: rng() < 0.5 ? '#5ff0ff' : '#ff5e8a' });
      }
      blds.push({ x, w, h, baseY, wins });
    }
    bgLayers.push({ ...def, blds });
  });
}

function drawCity(camY){
  // base sky gradient
  const g = ctx.createLinearGradient(0, 0, 0, VH);
  g.addColorStop(0, '#070a1c');
  g.addColorStop(0.45, '#0a1230');
  g.addColorStop(1, '#0d1840');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VW, VH);

  // distant stars / data motes
  ctx.save();
  for (let i = 0; i < 40; i++){
    const sx = (i * 137.5) % VW;
    const sy = ((i * 311.3) - camY * 0.12) % VH;
    const yy = (sy + VH) % VH;
    ctx.globalAlpha = 0.15 + (i % 5) * 0.05;
    ctx.fillStyle = i % 3 === 0 ? '#7be0ff' : '#3a5a99';
    ctx.fillRect(sx, yy, 2, 2);
  }
  ctx.restore();

  bgLayers.forEach(layer => {
    layer.blds.forEach(b => {
      const sy = b.baseY - camY * layer.factor;
      if (sy < -10 || sy - b.h > VH + 10) return;
      const topY = sy - b.h;
      // body
      ctx.fillStyle = layer.color;
      ctx.fillRect(b.x, topY, b.w, b.h);
      // neon roof edge
      ctx.fillStyle = layer.neon;
      ctx.globalAlpha = 0.55;
      ctx.fillRect(b.x, topY, b.w, 3);
      ctx.globalAlpha = 1;
      // windows
      b.wins.forEach(win => {
        const wy = topY + win.wy;
        if (wy < -4 || wy > VH + 4) return;
        ctx.fillStyle = win.hue;
        ctx.globalAlpha = layer.glow + 0.5;
        ctx.fillRect(b.x + win.wx, wy, 4, 6);
      });
      ctx.globalAlpha = 1;
    });
  });

  // foreground haze
  const fg = ctx.createLinearGradient(0, VH - 160, 0, VH);
  fg.addColorStop(0, 'rgba(10,18,46,0)');
  fg.addColorStop(1, 'rgba(8,12,34,0.55)');
  ctx.fillStyle = fg;
  ctx.fillRect(0, VH - 160, VW, 160);
}

/* ---------- player ---------- */
const player = {};
function resetPlayer(toStart){
  player.x = GROUND.x + GROUND.w/2 - PLAYER_W/2;
  player.y = GROUND.y - PLAYER_H;
  player.vx = 0; player.vy = 0;
  player.facing = 1;
  player.onGround = true;
  player.walk = 0;
  player.punch = -1;       // frame counter while punching, -1 = idle
  player.punchHit = false; // whether current punch already registered
  player.punchCd = 0;
  player.blocking = false;
  player.invuln = 0;
  player.hurtFlash = 0;
  player.peakY = player.y;  // highest point reached while airborne (for fall damage)
  if (toStart){
    player.hp = MAX_HP;
    player.lives = START_LIVES;
    player.lastSafe = { x: player.x, y: player.y };
  }
}

/* ---------- effects ---------- */
let fx = [];
function spawnFx(x, y, type, color){
  if (type === 'impact'){
    fx.push({ type, x, y, t: 0, life: 16, color });
    for (let i = 0; i < 7; i++){
      const a = Math.random()*Math.PI*2, sp = 1.5 + Math.random()*3.5;
      fx.push({ type:'spark', x, y, vx: Math.cos(a)*sp, vy: Math.sin(a)*sp, t:0, life: 14+Math.random()*10, color });
    }
  } else if (type === 'block'){
    fx.push({ type:'block', x, y, t:0, life: 14, color:'#bfe9ff' });
  } else if (type === 'break'){
    for (let i = 0; i < 18; i++){
      const a = Math.random()*Math.PI*2, sp = 2 + Math.random()*5;
      fx.push({ type:'spark', x, y, vx: Math.cos(a)*sp, vy: Math.sin(a)*sp - 2, t:0, life: 22+Math.random()*16, color: Math.random()<0.5?'#ff3b5c':'#ffd23b' });
    }
    fx.push({ type:'impact', x, y, t:0, life: 24, color:'#ff5e7a' });
  } else if (type === 'pop'){
    fx.push({ type:'pop', x, y, t:0, life: 28, color, txt: color });
  }
}
function updateFx(){
  for (let i = fx.length-1; i >= 0; i--){
    const e = fx[i];
    e.t++;
    if (e.type === 'spark'){ e.x += e.vx; e.y += e.vy; e.vy += 0.22; e.vx *= 0.96; }
    if (e.t >= e.life) fx.splice(i,1);
  }
}
function drawFx(camY){
  fx.forEach(e => {
    const sy = e.y - camY;
    const k = e.t / e.life;
    if (e.type === 'impact'){
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = e.color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(e.x, sy, 6 + k*26, 0, Math.PI*2); ctx.stroke();
      ctx.restore();
    } else if (e.type === 'spark'){
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = e.color;
      ctx.fillRect(e.x - 1.5, sy - 1.5, 3.5, 3.5);
      ctx.restore();
    } else if (e.type === 'block'){
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = e.color; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(e.x, sy, 4 + k*16, -0.6, 0.6); ctx.stroke();
      ctx.beginPath(); ctx.arc(e.x, sy, 4 + k*16, Math.PI-0.6, Math.PI+0.6); ctx.stroke();
      ctx.restore();
    } else if (e.type === 'pop'){
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.font = '900 22px Orbitron, sans-serif';
      ctx.fillStyle = '#ffd23b';
      ctx.textAlign = 'center';
      ctx.fillText(e.txt, e.x, sy - k*22 - 6);
      ctx.restore();
    }
  });
}

/* ---------- robot drawing (flat geometric) ---------- */
function rrect(x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.arcTo(x+w, y, x+w, y+h, r);
  ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r);
  ctx.arcTo(x, y, x+w, y, r);
  ctx.closePath();
}

function drawRobot(px, sy, facing, opts){
  // px = world x (left), sy = screen y (top). opts: color, accent, eye, walk, punch, block, attack, hurt, dead
  const w = ENEMY_W, h = ENEMY_H;
  const cx = px + w/2;
  ctx.save();
  ctx.translate(cx, sy);
  ctx.scale(facing, 1);
  ctx.translate(-w/2, 0);

  const col = opts.color, acc = opts.accent, eye = opts.eye;
  const walk = opts.walk || 0;
  const legA = Math.sin(walk) * (opts.moving ? 6 : 0);

  if (opts.hurt) { ctx.globalAlpha = 0.85; }

  // shadow
  ctx.save();
  ctx.globalAlpha = 0.22; ctx.fillStyle = '#000';
  ctx.beginPath(); ctx.ellipse(w/2, h+3, w*0.55, 5, 0, 0, Math.PI*2); ctx.fill();
  ctx.restore();

  // legs
  ctx.fillStyle = opts.dark;
  rrect(7, h-16 + legA*0.2, 7, 16 - Math.abs(legA)*0.4, 2); ctx.fill();
  rrect(w-14, h-16 - legA*0.2, 7, 16 - Math.abs(legA)*0.4, 2); ctx.fill();
  // feet
  ctx.fillStyle = acc;
  rrect(5, h-4 + legA*0.2, 11, 4, 2); ctx.fill();
  rrect(w-16, h-4 - legA*0.2, 11, 4, 2); ctx.fill();

  // back arm
  ctx.fillStyle = opts.dark;
  if (!opts.punch && !opts.attack){
    rrect(w-9, 18, 6, 16, 3); ctx.fill();
  }

  // torso
  ctx.fillStyle = col;
  rrect(4, 16, w-8, h-30, 5); ctx.fill();
  // chest panel
  ctx.fillStyle = acc;
  rrect(9, 20, w-18, 8, 2); ctx.fill();
  ctx.fillStyle = opts.core;
  ctx.beginPath(); ctx.arc(w/2, 31, 3.2, 0, Math.PI*2); ctx.fill();

  // head
  ctx.fillStyle = col;
  rrect(7, 1, w-14, 16, 4); ctx.fill();
  // antenna
  ctx.strokeStyle = opts.dark; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(w/2, 1); ctx.lineTo(w/2, -5); ctx.stroke();
  ctx.fillStyle = opts.core;
  ctx.beginPath(); ctx.arc(w/2, -6, 2.2, 0, Math.PI*2); ctx.fill();
  // visor / eye
  ctx.fillStyle = eye;
  ctx.shadowColor = eye; ctx.shadowBlur = 8;
  rrect(11, 6, w-20, 5, 2); ctx.fill();
  ctx.shadowBlur = 0;

  // front arm — punch / block / attack
  ctx.fillStyle = col;
  if (opts.block){
    // raised shield arm across front
    rrect(w-12, 12, 9, 20, 3); ctx.fill();
    ctx.fillStyle = '#bfe9ff';
    ctx.globalAlpha = 0.85;
    rrect(w-6, 8, 6, 30, 3); ctx.fill();
    ctx.globalAlpha = 1;
  } else if (opts.punch || opts.attack){
    const ext = opts.reach; // 0..1 extension
    const armX = w - 6;
    const len = 10 + ext * 22;
    ctx.fillStyle = opts.dark;
    rrect(armX, 19, len, 7, 3); ctx.fill();
    // fist
    ctx.fillStyle = acc;
    rrect(armX + len - 4, 17, 9, 11, 3); ctx.fill();
  } else {
    rrect(4, 18, 6, 16, 3); ctx.fill();
  }

  ctx.restore();
}

/* ---------- input ---------- */
const keys = {};
let punchQueued = false;
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['w','a','s','d','p',' '].includes(k)) e.preventDefault();
  if (!keys[k]){
    if (k === 'p') punchQueued = true;
    if (k === 'w') jumpQueued = true;
  }
  keys[k] = true;
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
let jumpQueued = false;

/* ---------- game state ---------- */
let state = 'start'; // start | play | over | win
let camY = 0;
let score = 0, combo = 0, bestCombo = 0, comboTimer = 0, kills = 0;
let shake = 0;

function initLevel(){
  const { plats, specs } = buildLevel();
  platforms = plats;
  enemies = [];
  specs.forEach(({ x, y, w, type }) => {
    enemies.push({
      platX: x, platY: y, platW: w,
      x: x + w/2 - ENEMY_W/2,
      y: y - ENEMY_H,
      vx: 0,
      dir: Math.random() < 0.5 ? -1 : 1,
      facing: 1,
      hp: ENEMY_HITS,
      type,
      alive: true,
      aggro: false,
      walk: 0,
      atkCd: 30 + Math.random()*40,
      attack: -1,       // attack anim frame, -1 idle
      attackHit: false,
      hurt: 0,
      knock: 0,
    });
  });
  fx = [];
  score = 0; combo = 0; bestCombo = 0; comboTimer = 0; kills = 0;
  shake = 0;
  resetPlayer(true);
  camY = clampCam(player.y - VH*0.6);
}

function clampCam(y){ return Math.max(WORLD_TOP - 80, Math.min(WORLD_BOTTOM - VH, y)); }

/* ---------- update ---------- */
function update(){
  if (state !== 'play') return;

  /* ----- player input ----- */
  player.blocking = keys['s'] && player.onGround && player.punch < 0;

  let move = 0;
  if (!player.blocking){
    if (keys['a']) move -= 1;
    if (keys['d']) move += 1;
  }
  const sp = player.onGround ? MOVE : AIR_MOVE;
  if (move !== 0){
    player.vx = move * sp;
    player.facing = move;
  } else {
    player.vx *= player.onGround ? 0.6 : 0.85;
    if (Math.abs(player.vx) < 0.2) player.vx = 0;
  }

  if (jumpQueued && player.onGround && !player.blocking){
    player.vy = JUMP_V;
    player.onGround = false;
  }
  jumpQueued = false;

  // punch
  if (punchQueued && player.punch < 0 && player.punchCd <= 0 && !player.blocking){
    player.punch = 0; player.punchHit = false;
  }
  punchQueued = false;
  if (player.punch >= 0){
    player.punch++;
    if (player.punch >= PUNCH_LEN){ player.punch = -1; player.punchCd = PUNCH_CD; }
  }
  if (player.punchCd > 0) player.punchCd--;

  /* ----- player physics ----- */
  player.vy += GRAV;
  if (player.vy > 18) player.vy = 18;
  const prevBottom = player.y + PLAYER_H;
  player.x += player.vx;
  player.y += player.vy;
  if (player.x < -20) player.x = -20;
  if (player.x > VW - PLAYER_W + 20) player.x = VW - PLAYER_W + 20;

  player.onGround = false;
  if (player.vy >= 0){
    for (const p of platforms){
      const top = p.y;
      if (prevBottom <= top + 2 && player.y + PLAYER_H >= top &&
          player.x + PLAYER_W > p.x + 4 && player.x < p.x + p.w - 4){
        player.y = top - PLAYER_H;
        player.vy = 0;
        player.onGround = true;
        player.lastSafe = { x: p.x + p.w/2 - PLAYER_W/2, y: top - PLAYER_H };
        // fall damage: distance from airborne apex to this landing
        const fallDist = player.y - player.peakY;
        if (fallDist > FALL_HURT){
          const dmg = Math.min(40, Math.round((fallDist - FALL_HURT) * 0.11));
          if (dmg > 1){
            damagePlayer(dmg);
            spawnFx(player.x + PLAYER_W/2, player.y + PLAYER_H, 'impact', '#ffd23b');
            shake = Math.max(shake, 4);
          }
        }
        player.peakY = player.y;
        break;
      }
    }
  }
  // track apex while airborne (smallest y)
  if (!player.onGround && player.y < player.peakY) player.peakY = player.y;

  // walk anim
  if (player.onGround && Math.abs(player.vx) > 0.5) player.walk += 0.32;
  else player.walk *= 0.8;

  if (player.invuln > 0) player.invuln--;
  if (player.hurtFlash > 0) player.hurtFlash--;

  // fall off the bottom
  if (player.y - camY > VH + 80){
    loseLife('fall');
  }

  /* ----- punch hit detection ----- */
  if (player.punch === PUNCH_DMG_FRAME && !player.punchHit){
    player.punchHit = true;
    const hx = player.facing > 0 ? player.x + PLAYER_W : player.x - PUNCH_REACH;
    const hitBox = { x: hx, y: player.y + 6, w: PUNCH_REACH, h: PLAYER_H - 10 };
    let connected = false;
    for (const e of enemies){
      if (!e.alive) continue;
      if (aabb(hitBox, { x: e.x, y: e.y, w: ENEMY_W, h: ENEMY_H })){
        connected = true;
        e.hp--;
        e.hurt = 8;
        e.aggro = true;
        e.knock = player.facing * 5;
        const ix = player.facing > 0 ? e.x : e.x + ENEMY_W;
        spawnFx(ix, e.y + 20, 'impact', '#ff8da6');
        combo++; comboTimer = 90;
        if (combo > bestCombo) bestCombo = combo;
        const gain = 10 * Math.max(1, Math.floor(combo/3) + 1);
        score += gain;
        if (e.hp <= 0){
          e.alive = false;
          kills++;
          score += 100;
          spawnFx(e.x + ENEMY_W/2, e.y + ENEMY_H/2, 'break');
          spawnFx(e.x + ENEMY_W/2, e.y, 'pop', '+100');
          shake = Math.max(shake, 7);
          checkWin();
        } else {
          shake = Math.max(shake, 3);
        }
      }
    }
    if (connected && combo > 2) spawnFx(player.x + PLAYER_W/2, player.y - 6, 'pop', combo + 'x');
  }

  if (comboTimer > 0){ comboTimer--; if (comboTimer === 0) combo = 0; }

  /* ----- enemies ----- */
  for (const e of enemies){
    if (!e.alive) continue;
    if (e.hurt > 0) e.hurt--;

    // knockback slide
    if (Math.abs(e.knock) > 0.2){
      e.x += e.knock;
      e.knock *= 0.8;
    }

    const pcx = player.x + PLAYER_W/2;
    const ecx = e.x + ENEMY_W/2;
    const dx = pcx - ecx;
    const sameLevel = Math.abs((player.y + PLAYER_H) - (e.y + ENEMY_H)) < 36;
    const near = Math.abs(dx) < 220 && sameLevel;
    if (near) e.aggro = true;

    // facing
    if (Math.abs(dx) > 4 && (e.aggro && sameLevel)) e.facing = dx > 0 ? 1 : -1;

    const minX = e.platX + 4, maxX = e.platX + e.platW - ENEMY_W - 4;

    if (e.attack >= 0){
      // mid-attack: lunge, hold
      e.attack++;
      if (e.attack === 9 && !e.attackHit){
        e.attackHit = true;
        // resolve strike
        const reach = e.facing > 0 ? e.x + ENEMY_W : e.x - 36;
        const atkBox = { x: reach, y: e.y + 6, w: 36, h: ENEMY_H - 10 };
        if (aabb(atkBox, { x: player.x, y: player.y, w: PLAYER_W, h: PLAYER_H }) && player.invuln <= 0){
          const facingAttacker = (Math.sign(dx) === player.facing) || (Math.sign(ecx - pcx) === player.facing);
          if (player.blocking && facingAttacker){
            spawnFx(player.x + (player.facing>0?PLAYER_W:0), player.y + 22, 'block');
            player.vx += e.facing * 2;
            score += 5;
          } else {
            const dmg = e.type === 'knocker' ? 16 : 11;
            damagePlayer(dmg);
            player.vx = e.facing * (e.type === 'knocker' ? 9 : 5);
            if (e.type === 'knocker'){ player.vy = -8; player.onGround = false; }
            spawnFx(player.x + PLAYER_W/2, player.y + 22, 'impact', '#ff3b5c');
          }
        }
      }
      if (e.attack >= 22){ e.attack = -1; e.attackHit = false; e.atkCd = e.type==='knocker'? 70: 55; }
    } else if (e.aggro && sameLevel && Math.abs(dx) < 46 && e.atkCd <= 0){
      e.attack = 0; e.attackHit = false;
    } else if (e.aggro && sameLevel && Math.abs(dx) >= 40){
      // chase
      const cs = e.type === 'knocker' ? 1.7 : 1.4;
      e.x += Math.sign(dx) * cs;
      e.x = Math.max(minX, Math.min(maxX, e.x));
      e.walk += 0.3;
    } else if (!e.aggro){
      // idle patrol until approached
      e.x += e.dir * 0.7;
      if (e.x <= minX){ e.x = minX; e.dir = 1; }
      if (e.x >= maxX){ e.x = maxX; e.dir = -1; }
      e.facing = e.dir;
      e.walk += 0.18;
    } else {
      e.walk *= 0.85;
    }
    if (e.atkCd > 0) e.atkCd--;

    // contact damage if player overlaps an aggro enemy (gentle)
    if (e.attack < 0 && player.invuln <= 0 &&
        aabb({x:player.x,y:player.y,w:PLAYER_W,h:PLAYER_H},{x:e.x,y:e.y,w:ENEMY_W,h:ENEMY_H})){
      // light nudge, no spam damage
      player.vx += Math.sign(player.x - e.x || 1) * 1.2;
    }
  }

  /* ----- camera ----- */
  const target = clampCam(player.y - VH*0.58);
  camY += (target - camY) * 0.12;
  if (shake > 0) shake *= 0.86;
  if (shake < 0.3) shake = 0;

  updateFx();
}

function aabb(a, b){
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function damagePlayer(d){
  if (player.invuln > 0) return;
  player.hp -= d;
  player.invuln = 48;
  player.hurtFlash = 10;
  combo = 0; comboTimer = 0;
  shake = Math.max(shake, 5);
  if (player.hp <= 0){ player.hp = 0; loseLife('hp'); }
}

function loseLife(reason){
  player.lives--;
  if (player.lives <= 0){
    endGame(false);
    return;
  }
  // respawn at last safe platform
  player.hp = MAX_HP;
  player.x = player.lastSafe.x;
  player.y = player.lastSafe.y;
  player.vx = 0; player.vy = 0;
  player.invuln = 70;
  player.hurtFlash = 12;
  player.punch = -1; player.blocking = false;
  player.peakY = player.y;
  combo = 0;
  camY = clampCam(player.y - VH*0.58);
}

function checkWin(){
  if (enemies.every(e => !e.alive)) endGame(true);
}

/* ---------- draw ---------- */
function draw(){
  ctx.clearRect(0, 0, VW, VH);
  const sx = (Math.random()*2 - 1) * shake;
  const sy = (Math.random()*2 - 1) * shake;
  ctx.save();
  ctx.translate(sx, sy);

  drawCity(camY);

  // platforms
  for (const p of platforms){
    const py = p.y - camY;
    if (py > VH + 40 || py < -40) continue;
    if (p.ground){
      // solid floor slab filling to the bottom of the view
      ctx.fillStyle = '#101a36';
      ctx.fillRect(p.x, py, p.w, VH - py + 40);
      // grid texture
      ctx.strokeStyle = 'rgba(70,150,220,0.10)'; ctx.lineWidth = 1;
      for (let gx = p.x; gx < p.x + p.w; gx += 40){ ctx.beginPath(); ctx.moveTo(gx, py); ctx.lineTo(gx, VH); ctx.stroke(); }
      ctx.fillStyle = '#46d6ff'; ctx.globalAlpha = 0.9;
      ctx.fillRect(p.x, py, p.w, 3); ctx.globalAlpha = 1;
      continue;
    }
    // base slab
    ctx.fillStyle = '#1a2546';
    rrect(p.x, py, p.w, PLAT_T, 4); ctx.fill();
    // top neon edge
    ctx.fillStyle = '#46d6ff';
    ctx.globalAlpha = 0.9;
    ctx.fillRect(p.x + 3, py, p.w - 6, 2.5);
    ctx.globalAlpha = 1;
    // under-strip
    ctx.fillStyle = '#0e1730';
    ctx.fillRect(p.x + 4, py + PLAT_T - 3, p.w - 8, 3);
    // support struts
    ctx.fillStyle = 'rgba(70,150,220,0.18)';
    ctx.fillRect(p.x + 8, py + PLAT_T, 4, 16);
    ctx.fillRect(p.x + p.w - 12, py + PLAT_T, 4, 16);
  }

  // enemies
  for (const e of enemies){
    if (!e.alive) continue;
    const ey = e.y - camY;
    if (ey > VH + 60 || ey < -60) continue;
    const attacking = e.attack >= 0;
    let reach = 0;
    if (attacking){
      // lunge ramp: extend 0->1 by frame 9 then retract
      reach = e.attack <= 9 ? e.attack/9 : Math.max(0, 1 - (e.attack-9)/13);
    }
    drawRobot(e.x, ey, e.facing, {
      color: '#e23a52', accent: '#ff6f86', dark: '#a32338', core: '#ffe14d',
      eye: '#ff3b3b', walk: e.walk, moving: Math.abs(e.knock) > 0.3 || e.aggro,
      attack: attacking, reach, hurt: e.hurt > 0,
    });
    // enemy hp pips
    const pipW = 7, gap = 2, total = ENEMY_HITS*(pipW+gap)-gap;
    const bx = e.x + ENEMY_W/2 - total/2, by = ey - 12;
    for (let i = 0; i < ENEMY_HITS; i++){
      ctx.fillStyle = i < e.hp ? '#ff5e7a' : 'rgba(255,94,122,0.18)';
      ctx.fillRect(bx + i*(pipW+gap), by, pipW, 3);
    }
  }

  // player
  const py = player.y - camY;
  const punching = player.punch >= 0;
  let preach = 0;
  if (punching){
    preach = player.punch <= PUNCH_DMG_FRAME ? player.punch/PUNCH_DMG_FRAME
           : Math.max(0, 1 - (player.punch-PUNCH_DMG_FRAME)/(PUNCH_LEN-PUNCH_DMG_FRAME));
  }
  const blink = player.invuln > 0 && Math.floor(player.invuln/4) % 2 === 0;
  if (!blink){
    drawRobot(player.x, py, player.facing, {
      color: player.hurtFlash > 0 ? '#ffd2d2' : '#eef4ff',
      accent: '#9fb8d8', dark: '#aebfd6', core: '#46d6ff',
      eye: player.blocking ? '#46d6ff' : '#5ff0ff',
      walk: player.walk, moving: Math.abs(player.vx) > 0.5 && player.onGround,
      punch: punching, reach: preach, block: player.blocking,
    });
  }

  drawFx(camY);

  ctx.restore();

  drawHUD();
}

/* ---------- HUD ---------- */
function drawHUD(){
  // health bar
  const bx = 20, by = 20, bw = 240, bh = 18;
  ctx.fillStyle = 'rgba(8,14,30,0.7)';
  rrect(bx-4, by-4, bw+8, bh+8, 6); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  rrect(bx, by, bw, bh, 4); ctx.fill();
  const hpFrac = Math.max(0, player.hp) / MAX_HP;
  const grad = ctx.createLinearGradient(bx, 0, bx+bw, 0);
  if (hpFrac > 0.5){ grad.addColorStop(0,'#3affc0'); grad.addColorStop(1,'#46d6ff'); }
  else if (hpFrac > 0.25){ grad.addColorStop(0,'#ffd23b'); grad.addColorStop(1,'#ff9f3b'); }
  else { grad.addColorStop(0,'#ff3b5c'); grad.addColorStop(1,'#ff6f86'); }
  ctx.fillStyle = grad;
  if (hpFrac > 0){ rrect(bx, by, bw*hpFrac, bh, 4); ctx.fill(); }
  ctx.font = '700 11px Chakra Petch, sans-serif';
  ctx.fillStyle = '#04121f'; ctx.textAlign = 'left';
  ctx.fillText('INTEGRITY', bx + 8, by + 13);

  // lives
  ctx.textAlign = 'left';
  for (let i = 0; i < START_LIVES; i++){
    const lx = bx + i*22;
    ctx.fillStyle = i < player.lives ? '#5ff0ff' : 'rgba(95,240,255,0.18)';
    rrect(lx, by + bh + 8, 16, 8, 2); ctx.fill();
  }

  // enemies remaining
  const remain = enemies.filter(e => e.alive).length;
  ctx.textAlign = 'right';
  ctx.font = '700 13px Chakra Petch, sans-serif';
  ctx.fillStyle = '#7fa6c8';
  ctx.fillText('RED UNITS', VW - 20, by + 6);
  ctx.font = '800 30px Orbitron, sans-serif';
  ctx.fillStyle = remain === 0 ? '#3affc0' : '#ff5e7a';
  ctx.fillText(String(remain).padStart(2,'0'), VW - 20, by + 36);

  // score
  ctx.textAlign = 'right';
  ctx.font = '700 13px Chakra Petch, sans-serif';
  ctx.fillStyle = '#7fa6c8';
  ctx.fillText('SCORE', VW - 110, by + 6);
  ctx.font = '800 26px Orbitron, sans-serif';
  ctx.fillStyle = '#eaf6ff';
  ctx.fillText(String(score).padStart(5,'0'), VW - 110, by + 34);

  // combo
  if (combo >= 2){
    const a = Math.min(1, comboTimer/30);
    ctx.save();
    ctx.globalAlpha = 0.55 + a*0.45;
    ctx.textAlign = 'center';
    ctx.font = '900 ' + (26 + Math.min(combo,20)) + 'px Orbitron, sans-serif';
    ctx.fillStyle = '#ffd23b';
    ctx.shadowColor = '#ffae00'; ctx.shadowBlur = 16;
    ctx.fillText(combo + 'x COMBO', VW/2, 70);
    ctx.restore();
  }

  // height / progress indicator (right rail)
  const railX = VW - 8, railTop = 90, railH = VH - 140;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(railX, railTop, 3, railH);
  const prog = 1 - (player.y - WORLD_TOP) / (GROUND.y - WORLD_TOP);
  const pclamp = Math.max(0, Math.min(1, prog));
  ctx.fillStyle = '#46d6ff';
  ctx.beginPath(); ctx.arc(railX + 1.5, railTop + railH*(1-pclamp), 4, 0, Math.PI*2); ctx.fill();
}

/* ---------- loop ---------- */
function loop(){
  update();
  draw();
  requestAnimationFrame(loop);
}

/* ---------- flow / UI ---------- */
const startScreen = document.getElementById('startScreen');
const overScreen = document.getElementById('overScreen');
const winScreen = document.getElementById('winScreen');
const touchEl = document.getElementById('touch');

// touch screens (or small viewports without a fine pointer) get on-screen buttons
const TOUCH_DEVICE = ('ontouchstart' in window) ||
  (navigator.maxTouchPoints > 0) ||
  window.matchMedia('(pointer: coarse)').matches;

function setupTouchControls(){
  if (!touchEl) return;
  touchEl.querySelectorAll('.tbtn').forEach(btn => {
    const key = btn.getAttribute('data-key');
    const press = (e) => { e.preventDefault(); if (btn.classList.contains('active')) return; btn.classList.add('active'); window.dispatchEvent(new KeyboardEvent('keydown', { key })); };
    const release = (e) => { if (e) e.preventDefault(); if (!btn.classList.contains('active')) return; btn.classList.remove('active'); window.dispatchEvent(new KeyboardEvent('keyup', { key })); };
    btn.addEventListener('touchstart', press, { passive: false });
    btn.addEventListener('touchend', release, { passive: false });
    btn.addEventListener('touchcancel', release, { passive: false });
    btn.addEventListener('mousedown', press);
    btn.addEventListener('mouseup', release);
    btn.addEventListener('mouseleave', release);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });
}
function showTouch(on){
  if (!touchEl || !TOUCH_DEVICE) return;
  touchEl.classList.toggle('show', on);
  // release any held buttons when hiding
  if (!on) touchEl.querySelectorAll('.tbtn.active').forEach(b => {
    b.classList.remove('active');
    window.dispatchEvent(new KeyboardEvent('keyup', { key: b.getAttribute('data-key') }));
  });
}

function startGame(){
  startScreen.classList.add('hidden');
  overScreen.classList.add('hidden');
  winScreen.classList.add('hidden');
  initLevel();
  state = 'play';
  showTouch(true);
}
function endGame(won){
  state = won ? 'win' : 'over';
  showTouch(false);
  if (won){
    document.getElementById('winScore').textContent = score;
    document.getElementById('winCombo').textContent = bestCombo + 'x';
    winScreen.classList.remove('hidden');
  } else {
    document.getElementById('overScore').textContent = score;
    document.getElementById('overKills').textContent = kills + '/' + enemies.length;
    overScreen.classList.remove('hidden');
  }
}

document.getElementById('startBtn').addEventListener('click', startGame);
document.getElementById('retryBtn').addEventListener('click', startGame);
document.getElementById('winBtn').addEventListener('click', startGame);

setupTouchControls();
buildCity();
initLevel();
state = 'start';
loop();

})();
