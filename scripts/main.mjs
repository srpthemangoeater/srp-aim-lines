import { AimLine } from "./aim-line.mjs";
import { Areas } from "./areas.mjs";
import { formatDistance } from "./geometry.mjs";
import { TacticsLine, TacticsView } from "./tactics-view.mjs";

const ID = "srp-aim-lines";
const SOCKET = `module.${ID}`;
const opts = { lines: "all", hover: true, areas: true, motion: "full" };

/** Tokens each user aims from (all they have selected): userId -> {scene, tokens}. Targets themselves already sync through core. */
const sources = new Map();
/** Lines on the canvas: "sourceId>targetId" -> AimLine */
const lines = new Map();
let layer = null, tags = null;
let hovered = null;
let painted = false;

const setting = (key, data) => {
  const path = `SRP-AIM-LINES.${key[0].toUpperCase()}${key.slice(1)}`;
  game.settings.register(ID, key, {
    name: `${path}.Name`, hint: `${path}.Hint`, scope: "client", config: true, default: opts[key],
    onChange: (v) => { opts[key] = v; clear(); }, ...data
  });
  opts[key] = game.settings.get(ID, key);
};

Hooks.once("init", () => {
  const P = "SRP-AIM-LINES";
  setting("lines", { type: String, choices: { all: `${P}.Lines.All`, mine: `${P}.Lines.Mine`, off: `${P}.Lines.Off` } });
  setting("hover", { type: Boolean });
  setting("areas", { type: Boolean });
  setting("motion", {
    type: String, choices: { full: `${P}.Motion.Full`, still: `${P}.Motion.Still` },
    default: matchMedia("(prefers-reduced-motion: reduce)").matches ? "still" : "full"
  });
});

Hooks.once("ready", () => {
  game.socket.on(SOCKET, (data, senderId) => {
    const userId = senderId ?? data?.user;
    if (!game.users.has(userId) || userId === game.user.id) return;
    if (data.ask) return share();
    if (Array.isArray(data.tokens)) sources.set(userId, { scene: String(data.scene), tokens: data.tokens.map(String) });
  });
  game.socket.emit(SOCKET, { ask: true, user: game.user.id });
  share();
});

function share() {
  const mine = sources.get(game.user.id);
  if (mine) game.socket.emit(SOCKET, { ...mine, user: game.user.id });
}

/** Aim from everything selected now. Selecting nothing keeps the last group, so its lines stay up. */
function aimFromSelected() {
  const tokens = (canvas.ready ? canvas.tokens.controlled : []).map((t) => t.id);
  if (!tokens.length) return;
  const mine = sources.get(game.user.id);
  if (mine?.scene === canvas.scene.id && mine.tokens.join() === tokens.join()) return;
  sources.set(game.user.id, { scene: canvas.scene.id, tokens });
  if (game.ready) share();
}

// Foundry selects and releases tokens one by one: wait for the whole group before reading it.
const selectionSettled = foundry.utils.debounce(aimFromSelected, 20);
Hooks.on("controlToken", selectionSettled);
// Rutz's Tactics View keeps 2D hover quiet and announces its standees through its own hook.
for (const hook of ["hoverToken", "rutzDioramaHover"]) {
  Hooks.on(hook, (token, on) => {
    if (on) hovered = token;
    else if (hovered === token) hovered = null;
  });
}
Hooks.on("createRegion", (doc, _options, userId) => Areas.placed(doc, userId));
Hooks.on("userConnected", (user, on) => { if (!on) sources.delete(user.id); });

Hooks.on("canvasReady", () => {
  clear();
  layer = canvas.interface.addChild(new PIXI.Container());
  layer.eventMode = "none";
  layer.zIndex = (CONFIG.Canvas.groups.interface.zIndexScrollingText ?? 1100) - 1;
  tags = canvas.interface.addChild(new PIXI.Container());
  tags.eventMode = "none";
  tags.zIndex = layer.zIndex + 0.5;
  aimFromSelected();
  canvas.app.ticker.add(tick);
});
Hooks.on("canvasTearDown", () => {
  canvas.app.ticker.remove(tick);
  clear();
  TacticsView.close();
  layer?.destroy({ children: true });
  tags?.destroy({ children: true });
  layer = tags = hovered = null;
});

function clear() {
  for (const line of lines.values()) line.destroy();
  lines.clear();
  Areas.clear();
}

function sourcesOf(user) {
  const known = sources.get(user.id);
  const tokens = known?.scene === canvas.scene.id ? known.tokens.map((id) => canvas.tokens.get(id)).filter(Boolean) : [];
  if (tokens.length) return tokens;
  const own = user.character && canvas.tokens.placeables.find((t) => t.actor === user.character);
  return own ? [own] : [];
}

/** The colour each person picked for their account. */
const colorOf = (user) => Number(user.color) || 0;

/** Only draw what this client may already see: an arc must never give away a hidden token. */
const canSee = (token) => !!token && !token.destroyed && token.visible && !token.document.isSecret;

/** Every line that should be on screen right now. */
function wanted() {
  const out = new Map();
  if (opts.lines === "off") return out;
  // Own lines first: if two people aim from the same token at the same target, each sees their own colour.
  for (const user of [game.user, ...game.users.filter((u) => u !== game.user)]) {
    if (!user.active || (opts.lines === "mine" && user !== game.user) || !user.targets?.size) continue;
    for (const source of sourcesOf(user).filter(canSee)) {
      for (const target of user.targets) {
        if (target !== source && target.scene === canvas.scene && canSee(target) && !out.has(`${source.id}>${target.id}`)) {
          out.set(`${source.id}>${target.id}`, { user, source, target, preview: false });
        }
      }
    }
  }
  // Not over a token of the selected group itself: it would flash lines on every Shift+click.
  if (opts.hover && canSee(hovered) && !hovered.controlled && !hovered.isPreview && !hovered.hasPreview) {
    for (const source of canvas.tokens.controlled) {
      const key = `${source.id}>${hovered.id}`;
      if (canSee(source) && !out.has(key)) out.set(key, { user: game.user, source, target: hovered, preview: true });
    }
  }
  return out;
}

/**
 * Distance by the system's own rules when it has them (pf2e's Token#distanceTo: reach, size, elevation); otherwise
 * Foundry's grid with the world's diagonal rule: between the nearest squares the two tokens stand on, with elevation.
 */
function distanceBetween(a, b) {
  if (typeof a.distanceTo === "function") {
    try {
      const d = a.distanceTo(b);
      if (Number.isFinite(d)) return d;
    } catch { /* fall through to the grid */ }
  }
  const grid = canvas.grid;
  const ea = a.document.elevation ?? 0, eb = b.document.elevation ?? 0;
  const centres = () => grid.measurePath([{ ...a.center, elevation: ea }, { ...b.center, elevation: eb }]).distance;
  if (grid.isGridless) return centres();
  const cells = (t) => { try { return t.document.getOccupiedGridSpaceOffsets(); } catch { return []; } };
  const ca = cells(a), cb = cells(b);
  if (!ca.length || !cb.length || ca.length * cb.length > 400) return centres();
  let best = Infinity;
  for (const p of ca) {
    const pa = { ...grid.getCenterPoint(p), elevation: ea };
    for (const q of cb) best = Math.min(best, grid.measurePath([pa, { ...grid.getCenterPoint(q), elevation: eb }]).distance);
  }
  return best;
}

/** While a token is dragged, measure from where it would land. */
const livePart = (token) => (token._preview && !token._preview.destroyed ? token._preview : token);
const endOf = (token) => ({ x: token.center.x, y: token.center.y, r: Math.min(token.w, token.h) / 2 });

function tick() {
  if (!layer || !canvas.ready) return;
  const view = TacticsView.current();
  if (view?.canvas.parentElement !== (TacticsView.root ?? undefined) || (TacticsView.layer && !TacticsView.layer.isConnected)) {
    // The Tactics View opened or closed: the lines move over to whichever picture is on screen.
    clear();
    TacticsView.close();
    if (view) TacticsView.open(view);
  }
  const want = wanted();
  if (view) {
    const busy = !!(lines.size || want.size || Areas.busy || Areas.fresh.size);
    if (busy || painted) TacticsView.begin(view);
    painted = busy;
    for (const [key, w] of want) {
      w.a = TacticsView.endOf(view, w.source);
      w.b = TacticsView.endOf(view, w.target);
      if (!w.a || !w.b) want.delete(key);
    }
  }
  for (const [key, line] of lines) if (!want.has(key)) line.leave();
  for (const [key, { user, source, target, preview, a, b }] of want) {
    const color = colorOf(user);
    let line = lines.get(key);
    if (line && (line.leaving !== null || line.color !== color)) {
      line.destroy();
      line = null;
    }
    if (!line) {
      const look = { color, preview, still: opts.motion === "still" };
      line = view ? new TacticsLine(look) : layer.addChild(new AimLine({ ...look, tags }));
      lines.set(key, line);
    }
    line.setPreview(preview);
    const from = livePart(source), to = livePart(target);
    const mirrored = want.has(`${target.id}>${source.id}`) && source.id > target.id;
    if (view) line.place(a, b, TacticsView.square(b, target), mirrored);
    else line.place(endOf(from), endOf(to), canvas.grid.size, mirrored);
    const spots = [from, to].flatMap((t) => [t.document.x, t.document.y, t.document.elevation, t.w, t.h]).join();
    if (line.spots !== spots) {
      line.spots = spots;
      line.setLabel(formatDistance(distanceBetween(from, to), canvas.grid.units));
    }
  }
  // Placing an area can stall a frame: never let one long frame swallow the animation.
  const ms = Math.min(50, canvas.app.ticker.elapsedMS), zoom = canvas.stage.scale.x;
  Areas.tick(ms, zoom, view, layer, opts.areas && opts.motion === "full");
  for (const [key, line] of lines) {
    if (line.tick(ms, zoom)) continue;
    line.destroy();
    lines.delete(key);
  }
  if (view) for (const line of lines.values()) line.drawTag(TacticsView.ctx);
}
