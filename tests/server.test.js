const request = require('supertest');
const fs = require('fs');
const path = require('path');

const MARKERS_FILE = path.join(__dirname, '..', 'data', 'markers.json');

// Helper to reset markers file
function resetMarkers(){
  fs.writeFileSync(MARKERS_FILE, '[]');
}

let app;
beforeAll(() => {
  resetMarkers();
  app = require('../server');
});

afterEach(() => { resetMarkers(); });

test('GET /api/weather without API key returns 400', async () => {
  // Ensure env var not set for the test
  delete process.env.OPENWEATHERMAP_API_KEY;
  const res = await request(app).get('/api/weather?lat=0&lon=0');
  expect(res.status).toBe(400);
  expect(res.body).toHaveProperty('error');
});

test('Markers CRUD: POST, GET, DELETE', async () => {
  const marker = { lat: 1.23, lng: 4.56, label: 'Test point' };
  const post = await request(app).post('/api/markers').send(marker).set('Content-Type','application/json');
  expect(post.status).toBe(201);
  expect(post.body).toHaveProperty('id');
  const id = post.body.id;

  const get = await request(app).get('/api/markers');
  expect(get.status).toBe(200);
  expect(Array.isArray(get.body)).toBe(true);
  expect(get.body.find(m => m.id === id)).toBeTruthy();

  const del = await request(app).delete(`/api/markers/${id}`);
  expect(del.status).toBe(200);
  const get2 = await request(app).get('/api/markers');
  expect(get2.body.find(m => m.id === id)).toBeFalsy();
});
