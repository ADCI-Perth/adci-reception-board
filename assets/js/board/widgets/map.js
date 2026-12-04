/* --- MAP --- Spinning globe with "attack" lines, ripples and city labels.
   Originally an SVG Datamap (ported from Semester_Break_Hubv2.html). Redrawing 177 SVG country
   paths every frame took ~40% of the browser's time and made the ticker stutter on slower PCs,
   so it is now drawn on one <canvas> with the same d3 projection, data, colours and timings.
   Uses the d3 v3, topojson and Datamaps (world data only) globals loaded by index.html. */
const mapEl = document.getElementById('map-viz');
let canvas, ctx, proj, path, width = 0, height = 0;
let countries = null;
let attacks = [];
let ripples = [];

const COUNTRY_FILL = '#d0d6db';
const COUNTRY_BORDER = '#ffffff';
const LABEL_FONT = "700 11px 'JetBrains Mono', monospace";
const LABEL_COLOUR = '#002b55';

const cityLabels = [
  {n:"PERTH", lat:-31.95, lng:115.86}, {n:"SYDNEY", lat:-33.86, lng:151.20}, {n:"TOKYO", lat:35.68, lng:139.69},
  {n:"BEIJING", lat:39.90, lng:116.40}, {n:"SINGAPORE", lat:1.35, lng:103.81}, {n:"LONDON", lat:51.50, lng:-0.12},
  {n:"NEW YORK", lat:40.71, lng:-74.00}, {n:"SAO PAULO", lat:-23.55, lng:-46.63}
];

const isActive = () => document.getElementById('view-map').classList.contains('active-view');

// Country shapes from the Datamaps world file (Antarctica hidden, as Datamaps did by default).
function loadCountries() {
    if (countries) return countries;
    const topo = window.Datamap && Datamap.prototype.worldTopo;
    if (!topo) throw new Error('Datamaps world data not loaded');
    countries = topojson.feature(topo, topo.objects.world).features.filter(f => f.id !== 'ATA');
    return countries;
}

// (Re)build the canvas and projection at the current size. Called by the carousel when the map
// slide comes up, and on resize. Skipped while another slide is showing (the size can't be read).
export function drawMap() {
    if (canvas && !isActive()) return;
    loadCountries();
    attacks = []; ripples = [];
    width = mapEl.offsetWidth; height = mapEl.offsetHeight;
    if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.style.cssText = 'display:block;width:100%;height:100%';
        mapEl.innerHTML = '';
        mapEl.appendChild(canvas);
    }
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const radius = Math.min(height, width) / 2.2;
    // precision 1: curves are resampled to within 1 px (d3's default 0.5 doubles the work, invisibly).
    proj = d3.geo.orthographic().scale(radius).translate([width / 2, height / 2]).clipAngle(90).precision(1);
    path = d3.geo.path().projection(proj).context(ctx);
}

function render(t) {
    ctx.clearRect(0, 0, width, height);
    proj.rotate([t * 0.01, -15]);

    // Countries: one fill pass and one border pass for the whole world.
    ctx.beginPath();
    for (const f of countries) path(f);
    ctx.fillStyle = COUNTRY_FILL;
    ctx.fill();
    ctx.strokeStyle = COUNTRY_BORDER;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Attack lines: great-circle arcs with moving dashes and a soft shadow.
    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.8;
    ctx.shadowColor = 'rgba(0,0,0,.3)';
    ctx.shadowBlur = 4;
    for (const a of attacks) {
        ctx.beginPath();
        path(a);
        ctx.strokeStyle = a.color;
        ctx.lineWidth = a.width;
        ctx.setLineDash(a.dash);
        ctx.lineDashOffset = -(t * a.speed) % 100;
        ctx.stroke();
    }
    ctx.restore();

    // Ripples where an attack lands.
    ctx.save();
    for (const r of ripples) {
        ctx.beginPath();
        path(d3.geo.circle().origin([r.lng, r.lat]).angle(r.radius)());
        ctx.globalAlpha = Math.max(0, r.opacity);
        ctx.strokeStyle = r.color;
        ctx.lineWidth = r.opacity * 2;
        ctx.stroke();
    }
    ctx.restore();

    // City labels on the visible side of the globe, with a white outline.
    const centre = proj.invert([width / 2, height / 2]);
    ctx.font = LABEL_FONT;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    for (const c of cityLabels) {
        if (d3.geo.distance(centre, [c.lng, c.lat]) >= 1.5) continue;
        const p = proj([c.lng, c.lat]);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 4;
        ctx.strokeText(c.n, p[0], p[1] - 8);
        ctx.fillStyle = LABEL_COLOUR;
        ctx.fillText(c.n, p[0], p[1] - 8);
    }
}

export function start() {
    window.addEventListener('resize', function() { clearTimeout(window.resizeTimer); window.resizeTimer = setTimeout(drawMap, 250); });

    const t0 = Date.now();
    const FRAME_MS = 33;   // ~30 fps: the globe turns 10 degrees a second, so this looks the same
    let last = t0;
    d3.timer(function() {
        const now = Date.now();
        if (now - last < FRAME_MS) return;
        const step = Math.min(now - last, 100) / (1000 / 60);   // ripple speed in 60 fps frames, as before
        last = now;
        if (!ctx || !isActive()) return;
        try {
            render(now - t0);
            ripples.forEach(r => { r.radius += 0.2 * step; r.opacity -= 0.02 * step; });
            ripples = ripples.filter(r => r.opacity > 0);
        } catch (e) { console.error('Map frame failed', e); }
    });
    setInterval(launchAttack, 800);
}

function launchAttack() {
    try {
        if (!isActive()) return;
        let s = cityLabels[Math.floor(Math.random()*cityLabels.length)];
        let d = cityLabels[Math.floor(Math.random()*cityLabels.length)];
        if (s !== d) {
            let id = Date.now() + Math.random();
            let rand = Math.random();
            let profile;
            if (rand < 0.4)      profile = {color: "#d32f2f", width: 3, dash: [], speed: 0.15};
            else if (rand < 0.8) profile = {color: "#0056b3", width: 2, dash: [5, 5], speed: 0.12};
            else                 profile = {color: "#6200ea", width: 2, dash: [2, 4], speed: 0.18};
            attacks.push({ type: "Feature", geometry: {type:"LineString", coordinates:[[s.lng,s.lat],[d.lng,d.lat]]}, ...profile, id:id });
            setTimeout(() => { ripples.push({ lat: d.lat, lng: d.lng, radius: 0.5, opacity: 1, color: profile.color }); }, 1000);
            setTimeout(() => attacks = attacks.filter(a => a.id !== id), 2500);
        }
    } catch (e) {}
}
