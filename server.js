const express = require('express');
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;
const MARKERS_FILE = path.join(__dirname, 'data', 'markers.json');

function readMarkers(){
  try{
    const raw = fs.readFileSync(MARKERS_FILE, 'utf8');
    return JSON.parse(raw || '[]');
  }catch(e){
    return [];
  }
}

function writeMarkers(arr){
  fs.writeFileSync(MARKERS_FILE, JSON.stringify(arr, null, 2));
}

// Proxy to OpenWeatherMap current weather by lat/lon
app.get('/api/weather', async (req, res) => {
  const { lat, lon } = req.query;
  const key = process.env.OPENWEATHERMAP_API_KEY;
  if(!key){
    return res.status(400).json({ error: 'OpenWeatherMap API key is not configured on server.' });
  }
  if(!lat || !lon){
    return res.status(400).json({ error: 'Missing lat and lon query parameters.' });
  }
  try{
    const url = `https://api.openweathermap.org/data/2.5/weather?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&units=metric&appid=${key}`;
    const r = await fetch(url);
    if(!r.ok){
      const body = await r.text();
      return res.status(r.status).send(body);
    }
    const data = await r.json();
    res.json(data);
  }catch(err){
    console.error('Weather proxy error', err);
    res.status(500).json({ error: 'Failed to fetch weather' });
  }
});

// Markers API
app.get('/api/markers', (req,res) => {
  const markers = readMarkers();
  res.json(markers);
});

app.post('/api/markers', (req,res) => {
  const markers = readMarkers();
  const { lat, lng, label } = req.body;
  if(typeof lat !== 'number' || typeof lng !== 'number'){
    return res.status(400).json({ error: 'lat and lng must be numbers' });
  }
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2,8);
  const marker = { id, lat, lng, label: label || 'Meetup point' };
  markers.push(marker);
  writeMarkers(markers);
  res.status(201).json(marker);
});

app.delete('/api/markers/:id', (req,res) => {
  const id = req.params.id;
  let markers = readMarkers();
  const before = markers.length;
  markers = markers.filter(m => m.id !== id);
  writeMarkers(markers);
  if(markers.length === before){
    return res.status(404).json({ error: 'Marker not found' });
  }
  res.json({ ok: true });
});

// Serve static files (optional) to allow opening site via server
app.use(express.static(path.join(__dirname)));

if(require.main === module){
  app.listen(PORT, () => console.log(`ShoreSquad server listening on port ${PORT}`));
}

module.exports = app;
