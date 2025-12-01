// ShoreSquad app.js - Leaflet map + backend integration for weather and markers
// Progressive enhancement: falls back to localStorage if backend is unavailable.

/* Contract
 - Inputs: browser geolocation (optional), user map clicks and dialog form.
 - Outputs: visual markers on the map, crew events in localStorage, weather info from /api/weather.
 - Error modes: server unavailable (falls back to localStorage/mock), missing API key (server returns 400).
*/

document.addEventListener('DOMContentLoaded', () => {
  const planBtn = document.getElementById('planBtn');
  const planDialog = document.getElementById('planDialog');
  const cancelBtn = document.getElementById('cancelBtn');
  const planForm = document.getElementById('planForm');
  const eventLatInput = document.getElementById('eventLat');
  const eventLonInput = document.getElementById('eventLon');
  const crewList = document.getElementById('crewList');
  const searchInput = document.getElementById('searchInput');
  const searchResults = document.getElementById('searchResults');
  const weatherContent = document.getElementById('weatherContent');
  const weatherRefresh = document.getElementById('weatherRefresh');
  const weatherLocation = document.getElementById('weatherLocation');
  const weatherMeta = document.getElementById('weatherMeta');

  const STORAGE_EVENTS = 'shoresquad.events';
  const STORAGE_WEATHER = 'shoresquad.weather.cache';
  const STORAGE_MARKERS = 'shoresquad.markers.cache';

  // --- Events (crew planning) ---
  function loadEvents(){
    try{ return JSON.parse(localStorage.getItem(STORAGE_EVENTS) || '[]'); }
    catch(e){ console.error(e); return []; }
  }
  function saveEvents(events){ localStorage.setItem(STORAGE_EVENTS, JSON.stringify(events)); }
  function escapeHtml(str){ return String(str).replace(/[&<>"'`]/g, s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;','`':'&#96;'}[s])); }
  function renderCrew(){
    const events = loadEvents();
    crewList.innerHTML = '';
    if(events.length === 0){
      const li = document.createElement('li'); li.className='muted'; li.textContent='No scheduled cleanups yet — plan one!'; crewList.appendChild(li); return;
    }
    events.forEach((evt, idx)=>{
      const li = document.createElement('li'); li.className='crew-item';
      // provide open-on-map and share buttons; show time/attendees and notes
      const openBtn = `<button class="btn" data-open-idx="${idx}">Open</button>`;
      const shareBtn = `<button class="btn" data-share-idx="${idx}">Share</button>`;
      const meta = [];
      if(evt.time) meta.push(escapeHtml(evt.time));
      if(evt.attendees) meta.push(`${escapeHtml(evt.attendees)} expected`);
      const notes = evt.notes?`<div class="muted" style="margin-top:6px">${escapeHtml(evt.notes)}</div>`:'';
      li.innerHTML = `<div><strong>${escapeHtml(evt.name)}</strong><div class="muted">${evt.date || ''} ${meta.length?('• '+meta.join(' • ')) : ''}</div>${notes}</div><div>${openBtn} ${shareBtn} <button data-idx="${idx}" class="btn">Remove</button></div>`;
      crewList.appendChild(li);
    });
  }

  // handle open and share clicks
  crewList.addEventListener('click', (e)=>{
    const open = e.target.closest('button[data-open-idx]');
    if(open){ const idx = Number(open.dataset.openIdx); const events = loadEvents(); const ev = events[idx]; if(ev && ev.lat && ev.lon){ map.setView([ev.lat, ev.lon], 14); } return; }
    const share = e.target.closest('button[data-share-idx]');
    if(share){ const idx = Number(share.dataset.shareIdx); const events = loadEvents(); const ev = events[idx]; if(ev){ const url = makeShareUrl(ev); navigator.clipboard?.writeText(url).then(()=>alert('Invite link copied to clipboard')); } return; }
  });

  function makeShareUrl(ev){
    const base = location.origin + location.pathname;
    const q = new URLSearchParams();
    if(ev.name) q.set('name', ev.name);
    if(ev.date) q.set('date', ev.date);
    if(ev.lat) q.set('lat', ev.lat);
    if(ev.lon) q.set('lon', ev.lon);
    return base + '?' + q.toString();
  }

  planBtn.addEventListener('click', ()=>{
    // prefill hidden coord fields with map center when opening planner
    try{
      if(typeof map !== 'undefined' && eventLatInput && eventLonInput){
        const c = map.getCenter();
        eventLatInput.value = c.lat.toFixed(6);
        eventLonInput.value = c.lng.toFixed(6);
      }
    }catch(e){/* ignore */}
    if(typeof planDialog.showModal === 'function') planDialog.showModal(); else alert('Planning dialog is not supported in this browser.');
  });
  cancelBtn.addEventListener('click', ()=>planDialog.close());
  planForm.addEventListener('submit', async (e)=>{
    e.preventDefault();
    const fd = new FormData(planForm);
    const name = fd.get('eventName');
    const date = fd.get('eventDate');
    const lat = Number(fd.get('eventLat')) || null;
    const lon = Number(fd.get('eventLon')) || null;
    const attendees = fd.get('eventAttendees') || '';
    const time = fd.get('eventTime') || '';
    const notes = fd.get('eventNotes') || '';

    // create marker if location provided, persist and get marker id
    let markerId = null;
    if(lat && lon){
      const saved = await persistMarker({ lat, lng: lon, label: name });
      markerId = saved && saved.id;
      addMarkerToMap(saved);
    }

    const events = loadEvents();
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2,8);
    const evt = { id, name, date, lat, lon, markerId, attendees, time, notes, created: Date.now() };
    events.push(evt);
    saveEvents(events);
    renderCrew();
    planDialog.close();
    planForm.reset();

    // clear hidden coords
    if(eventLatInput) eventLatInput.value = '';
    if(eventLonInput) eventLonInput.value = '';
  });
  crewList.addEventListener('click', (e)=>{ const btn = e.target.closest('button'); if(!btn) return; const idx = Number(btn.dataset.idx); if(Number.isFinite(idx)){ const events = loadEvents(); events.splice(idx,1); saveEvents(events); renderCrew(); } });

  // --- Search (Nominatim) ---
  function debounce(fn, wait=300){ let t; return (...args)=>{ clearTimeout(t); t = setTimeout(()=>fn(...args), wait); }; }

  async function performSearch(q){
    if(!q || q.trim().length < 2){ searchResults.innerHTML = ''; return; }
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=6&q=${encodeURIComponent(q)}&addressdetails=1`;
    try{
      const r = await fetch(url, { headers: { 'Accept-Language':'en' } });
      if(!r.ok) throw new Error('search failed');
      const data = await r.json();
      renderSearchResults(data);
    }catch(err){
      console.warn('Search failed', err);
      searchResults.innerHTML = `<li class="muted">Search unavailable</li>`;
    }
  }

  function renderSearchResults(items){
    searchResults.innerHTML = '';
    if(!items || items.length === 0){ searchResults.innerHTML = '<li class="muted">No results</li>'; return; }
    items.forEach((it)=>{
      const li = document.createElement('li'); li.tabIndex = 0;
      const name = it.display_name || (it.address && Object.values(it.address).join(', ')) || 'Result';
      li.innerHTML = `<div><strong>${escapeHtml(name)}</strong><div class="meta">${escapeHtml(it.type || '')}</div></div><div style="margin-top:6px"><button class="btn small" data-lat="${it.lat}" data-lon="${it.lon}" data-name="${escapeHtml(name)}">Plan here</button></div>`;
      li.addEventListener('click', ()=>{
        map.setView([Number(it.lat), Number(it.lon)], 14);
      });
      const planBtnInner = li.querySelector('button');
      planBtnInner.addEventListener('click', (ev)=>{
        ev.stopPropagation();
        // prefill dialog
        const rawName = planBtnInner.dataset.name || '';
        const lat = planBtnInner.dataset.lat; const lon = planBtnInner.dataset.lon;
        document.getElementById('eventName').value = rawName + ' — ShoreSquad';
        document.getElementById('eventDate').value = '';
        if(eventLatInput) eventLatInput.value = lat; if(eventLonInput) eventLonInput.value = lon;
        if(typeof planDialog.showModal === 'function') planDialog.showModal(); else alert('Planning dialog not supported');
      });
      searchResults.appendChild(li);
    });
  }

  const debouncedSearch = debounce((e)=>performSearch(e.target.value), 300);
  if(searchInput){ searchInput.addEventListener('input', debouncedSearch); }

  // --- Weather (via backend proxy) ---
  async function fetchWeatherFromServer(lat, lon){
    try{
      const r = await fetch(`/api/weather?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
      if(!r.ok){
        const text = await r.text();
        throw new Error(`Weather API error: ${r.status} ${text}`);
      }
      const data = await r.json();
      return data;
    }catch(err){
      console.warn('Weather fetch failed', err);
      return null;
    }
  }

  function cacheWeather(data){
    const payload = { ts: Date.now(), data };
    localStorage.setItem(STORAGE_WEATHER, JSON.stringify(payload));
  }

  function readCachedWeather(){
    try{ const raw = JSON.parse(localStorage.getItem(STORAGE_WEATHER)); return raw; } catch(e){ return null; }
  }

  function updateWeatherUIFromOWM(owm){
    if(!owm) return;
    const temp = Math.round(owm.main?.temp);
    const desc = owm.weather?.[0]?.description || '';
    const wind = Math.round(owm.wind?.speed || 0);
    weatherContent.innerHTML = `<div><strong>${temp}°C</strong></div><div class="muted">${desc} • Wind ${wind} m/s</div>`;
    weatherLocation && (weatherLocation.textContent = owm.name || 'Local');
    if(weatherMeta){
      const now = new Date();
      weatherMeta.textContent = `Last updated: ${now.toLocaleTimeString()}`;
    }
  }

  // Attempts to get geolocation, then fetch weather and cache for 10 minutes
  function loadWeather(){
    // display cached if fresh
    const cached = readCachedWeather();
    const TEN_MIN = 10 * 60 * 1000;
    if(cached && (Date.now() - cached.ts) < TEN_MIN){ updateWeatherUIFromOWM(cached.data); }

    // try to fetch fresh using geolocation or map center
    (async ()=>{
      let lat=null, lon=null;
      if('geolocation' in navigator){
        try{
          const pos = await new Promise((resolve, reject)=> navigator.geolocation.getCurrentPosition(resolve, reject, { maximumAge: 60*1000, timeout: 5000 }));
          lat = pos.coords.latitude; lon = pos.coords.longitude;
        }catch(err){ console.warn('Geolocation failed', err); }
      }
      if(lat==null && typeof map !== 'undefined'){ const c = map.getCenter(); lat = c.lat; lon = c.lng; }
      if(lat != null && lon != null){
        const data = await fetchWeatherFromServer(lat, lon);
        if(data){ cacheWeather(data); updateWeatherUIFromOWM(data); }
        else if(cached){ weatherMeta && (weatherMeta.textContent = 'Showing cached weather'); }
      } else {
        if(!cached) weatherContent.innerHTML = '<div class="muted">Weather unavailable</div>';
      }
    })();
  }

  // fetch weather using a chosen coordinate (map center or explicit lat/lon)
  async function fetchAndDisplayWeather(lat, lon){
    if(lat==null || lon==null){
      if(typeof map !== 'undefined'){ const c = map.getCenter(); lat = c.lat; lon = c.lng; }
    }
    if(lat==null || lon==null){ weatherContent.innerHTML = '<div class="muted">No location available for weather</div>'; return; }
    weatherContent.innerHTML = '<div class="muted">Refreshing weather…</div>';
    const data = await fetchWeatherFromServer(lat, lon);
    if(data){ cacheWeather(data); updateWeatherUIFromOWM(data); }
    else {
      const cached = readCachedWeather();
      if(cached){ updateWeatherUIFromOWM(cached.data); weatherMeta && (weatherMeta.textContent = 'Showing cached weather'); }
      else weatherContent.innerHTML = '<div class="muted">Weather unavailable</div>';
    }
  }

  if(weatherRefresh){ weatherRefresh.addEventListener('click', ()=>fetchAndDisplayWeather()); }

  // --- Map & markers (Leaflet) ---
  // Guard: if Leaflet isn't available, show a fallback message and skip map init
  if(typeof window.L === 'undefined'){
    const mapEl = document.getElementById('map');
    mapEl.innerHTML = '<p class="muted">Map library failed to load. Markers are unavailable.</p>';
    console.warn('Leaflet (L) is not available. Map initialization skipped.');
    // still load crew and weather UI
    renderCrew();
    loadWeather();
    return;
  }
  // Fallback center (ocean-facing coordinate)
  const DEFAULT_CENTER = [34.0195, -118.4912]; // Santa Monica (as an example)
  const mapEl = document.getElementById('map');
  mapEl.style.minHeight = '420px';

  const map = L.map('map', { keyboard: true }).setView(DEFAULT_CENTER, 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap contributors'
  }).addTo(map);

  // marker layer group
  const markerLayer = L.layerGroup().addTo(map);

  function addMarkerToMap(marker){
    const m = L.marker([marker.lat, marker.lng]).addTo(markerLayer);
    m.bindPopup(`<strong>${escapeHtml(marker.label||'Meetup point')}</strong>`);
    m.on('click', ()=>{ m.openPopup(); });
    m._ssId = marker.id; // keep track for deletes
    return m;
  }

  async function loadMarkers(){
    // try backend
    try{
      const r = await fetch('/api/markers');
      if(r.ok){
        const markers = await r.json();
        markerLayer.clearLayers();
        markers.forEach(addMarkerToMap);
        // cache locally as fallback
        localStorage.setItem(STORAGE_MARKERS, JSON.stringify(markers));
        return markers;
      }
    }catch(err){ console.warn('Failed to load markers from server', err); }

    // fallback to local cache
    try{ const cached = JSON.parse(localStorage.getItem(STORAGE_MARKERS) || '[]'); cached.forEach(addMarkerToMap); return cached; }catch(e){ return []; }
  }

  async function persistMarker(marker){
    try{
      const r = await fetch('/api/markers', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(marker) });
      if(r.ok || r.status === 201){
        const saved = await r.json();
        // ensure cache updated
        const cur = JSON.parse(localStorage.getItem(STORAGE_MARKERS) || '[]'); cur.push(saved); localStorage.setItem(STORAGE_MARKERS, JSON.stringify(cur));
        return saved;
      }
    }catch(err){ console.warn('Failed to persist marker to server', err); }
    // fallback: save locally with synthetic id
    const locId = Date.now().toString(36) + Math.random().toString(36).slice(2,8);
    const localMarker = Object.assign({ id: locId }, marker);
    const cur = JSON.parse(localStorage.getItem(STORAGE_MARKERS) || '[]'); cur.push(localMarker); localStorage.setItem(STORAGE_MARKERS, JSON.stringify(cur));
    return localMarker;
  }

  // Map click handler: add marker and persist
  map.on('click', async (e)=>{
    const { lat, lng } = e.latlng;
    const marker = { lat, lng, label: 'Meetup point' };
    const saved = await persistMarker(marker);
    addMarkerToMap(saved);
  });

  // keyboard accessibility: Enter on map centers and creates marker
  mapEl.addEventListener('keydown', (e)=>{
    if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); const center = map.getCenter(); persistMarker({ lat:center.lat, lng:center.lng, label: 'Meetup point (keyboard)' }).then(addMarkerToMap); }
  });

  // load initial data
  renderCrew();
  loadWeather();
  loadMarkers();

  // Handle incoming share links (lat/lon/name/date) to auto-add marker and focus
  (function handleQuery(){
    try{
      const params = new URLSearchParams(location.search);
      const lat = params.get('lat'); const lon = params.get('lon'); const name = params.get('name');
      if(lat && lon){
        const marker = { lat: Number(lat), lng: Number(lon), label: name || 'Shared meetup' };
        persistMarker(marker).then((saved)=>{ addMarkerToMap(saved); map.setView([Number(lat), Number(lon)], 14); });
      }
    }catch(e){ /* ignore */ }
  })();

  // expose a function (for tests) to clear caches — helpful for unit tests
  window.__shoreSquad = { clearCaches: ()=>{ localStorage.removeItem(STORAGE_MARKERS); localStorage.removeItem(STORAGE_WEATHER); localStorage.removeItem(STORAGE_EVENTS); markerLayer.clearLayers(); } };

});

/* Notes: performance & progressive enhancements
 - Uses fetch to call backend endpoints; if backend is absent, falls back to localStorage for markers and cached weather.
 - Weather responses cached for 10 minutes to reduce API usage and allow quick reloads.
 - IntersectionObserver could lazy-load map tiles or heavy images in the future.
 - Consider adding a Service Worker to cache tile requests and API responses for offline-first behavior.
*/
