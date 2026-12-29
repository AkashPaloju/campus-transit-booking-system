import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { after, before, describe, it } from 'node:test';
import { seedCampusFixtures } from '../scripts/seedSampleCampus.js';
import { startTestStack } from './support/local-stack.js';

const fixturePath = new URL('../fixtures/sample-campus.json', import.meta.url);
const { campuses } = JSON.parse(await readFile(fixturePath, 'utf8'));
const groups = [];
let stack;
let db;

async function request(method, path, expected, token, body) {
  const res = await fetch(`${stack.apiUrl}${path}`, {
    method,
    headers: { ...(token && {Authorization: `Bearer ${token}`}), ...(body && {'Content-Type': 'application/json'}) },
    body: body && JSON.stringify(body),
  });
  const json = await res.json();
  assert.equal(res.status, expected, `${method} ${path} expected ${expected}, got ${res.status}: ${JSON.stringify(json)}`);
  return json;
}

const snapshot = async (collections) => Object.fromEntries(await Promise.all(collections.map(async name =>
  [name, await db.collection(name).find().sort({_id: 1}).toArray()]
)));
const protectedCollections = ['shuttles', 'users', 'bookings', 'transactions', 'routes', 'stops'];
const id = String;

describe('Campus authorization and booking integration', {timeout: 60000}, () => {
  before(async () => {
    stack = await startTestStack(async (mongoUri) => {
      await mongoose.connect(mongoUri, {autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000});
      await seedCampusFixtures(campuses);
    });
    db = mongoose.connection.db;
  });

  after(async () => {
    try {
      await mongoose.disconnect();
    } finally {
      await stack?.stop();
    }
  });

  it('returns the correct stops, routes, shuttles, students, and wallets for each campus', async () => {
    for (const [index, campus] of campuses.entries()) {
      const university = await db.collection('universities').findOne({universityId: campus.university.universityId});
      const universityId = university._id;
      const students = campus.users.filter(user => user.role === 'student');
      async function login({email, password, role}) {
        const session = await request('POST', '/auth/login', 200, undefined, {email, password});
        assert.equal(session.user.role, role);
        return session.token;
      }
      const [rider, peer, admin] = await Promise.all([students[0], students[1], campus.users.find(u => u.role === 'admin')].map(login));
      const user = await db.collection('users').findOne({email: students[0].email});
      const {stops} = await request('GET', '/stop/', 200, rider);
      const cached = await request('GET', '/stop/', 200, rider);
      assert.equal(cached.cached, true);
      assert.deepEqual(cached.stops, stops);
      assert.ok(stops.every(stop => stop.universityId === id(universityId)));
      assert.equal(stops.length, campus.stops.length);
      const trip = index === 0 ? ['Panini Hostel', 'LHTC'] : ['Tech Market', 'Main Building'];
      const [source, destination] = trip.map(name => stops.find(stop => stop.name === name)._id);
      const {bestRoutes} = await request('POST', '/route/best-routes', 200, rider, {source, destination});
      assert.equal(bestRoutes.length, index === 0 ? 4 : 3);
      const route = bestRoutes.find(entry => entry.fare === 10);
      const shuttle = await db.collection('shuttles').findOne({shuttleNumber: route.shuttleNumber});
      assert.equal((await request('GET', `/stop/${source}`, 200, rider)).stop._id, source);
      assert.ok((await request('GET', '/admin/users', 200, admin)).users.every(user => user.email.endsWith(`@${campus.university.universityDomain}`)));
      assert.ok((await request('GET', '/route/', 200, admin)).routes.every(route => route.universityId === id(universityId)));
      assert.ok((await request('GET', '/shuttle/', 200, admin)).shuttles.every(shuttle => shuttle.universityId === id(universityId)));
      const wallets = await request('GET', '/wallet/all', 200, admin);
      assert.equal(wallets.length, campus.users.length);
      assert.ok(wallets.every(user => user.email.endsWith(`@${campus.university.universityDomain}`)));
      groups.push({universityId, rider, peer, admin, user, source, destination, route, shuttle, stops});
    }
  });

  it('preserves each campus booking and refund flow and rejects cross-campus requests without writes', async () => {
    for (const g of groups) {
      const bookingBody = {sourceStopId: g.source, destinationStopId: g.destination, routeId: g.route.routeId};
      const walletBefore = (await request('GET', '/wallet/get', 200, g.rider)).walletBalance;
      const booked = await request('POST', '/booking', 201, g.rider, bookingBody);
      const {bookings: [ticket]} = await request('GET', '/booking/', 200, g.rider);
      assert.equal(ticket.status, 'upcoming');
      assert.equal(ticket.routeId._id, g.route.routeId);
      assert.equal(ticket.shuttleId._id, id(g.shuttle._id));
      assert.equal((await request('GET', `/booking/admin/${g.user._id}`, 200, g.admin)).bookings[0]._id, ticket._id);
      const peerSearch = await request('POST', '/route/best-routes', 200, g.peer, {source: g.source, destination: g.destination});
      assert.equal(peerSearch.bestRoutes.find(route => route.routeId === g.route.routeId).availableSeats, `${g.shuttle.capacity - 1}/${g.shuttle.capacity}`);
      assert.equal((await request('GET', '/wallet/get', 200, g.rider)).walletBalance, walletBefore - booked.fare);
      g.ticket = ticket;
      g.walletBefore = walletBefore;
    }

    const beforeDenied = await snapshot(protectedCollections);
    for (const [own, other] of [groups, [...groups].reverse()]) {
      const foreignBooking = {sourceStopId: other.source, destinationStopId: other.destination, routeId: other.route.routeId};
      await request('POST', '/booking', 404, own.rider, foreignBooking);
      await request('POST', '/booking', 404, own.rider, {...foreignBooking, routeId: own.route.routeId});
      await request('POST', '/route/best-routes', 404, own.rider, {source: other.source, destination: other.destination});
      await request('POST', '/route/best-routes', 404, own.rider, {source: own.source, destination: other.destination});
      await request('GET', `/stop/${other.source}`, 404, own.rider);
      await request('GET', `/booking/admin/${other.user._id}`, 404, own.admin);
      await request('GET', `/booking/admin/${own.user._id}`, 403, own.rider);
      await request('POST', '/booking/cancel', 404, own.rider, {bookingId: other.ticket._id});
      await request('PUT', '/wallet/update', 404, own.admin, {userId: id(other.user._id), amount: 10});
      await request('PUT', '/wallet/update', 403, own.rider, {userId: id(own.user._id), amount: 10});
      await request('PATCH', `/shuttle/${own.shuttle._id}/occupancy`, 403, own.rider, {occupancy: 0});
      await request('PATCH', `/shuttle/${other.shuttle._id}/occupancy`, 404, own.admin, {occupancy: 0});
      await request('POST', '/shuttle', 404, own.admin, {shuttleNumber: 'ISOLATION-REJECTED', capacity: 4, currentRoute: other.route.routeId});
      await request('PUT', `/shuttle/${own.shuttle._id}`, 404, own.admin, {currentRoute: other.route.routeId});
      await request('DELETE', `/route/${other.route.routeId}`, 404, own.admin);
      await request('DELETE', `/route/${own.route.routeId}`, 400, own.admin);
      const routeData = {name: 'Isolation check', stops: [own.source, other.destination], timingSlots: [{startTime: '08:00', endTime: '08:10', days: ['Mon']}]};
      await request('POST', '/route', 400, own.admin, routeData);
      await request('PUT', `/route/${own.route.routeId}`, 400, own.admin, routeData);
    }
    assert.deepEqual(await snapshot(protectedCollections), beforeDenied, 'rejected requests must leave stored documents intact');

    for (const g of groups) {
      await request('POST', '/booking/cancel', 200, g.rider, {bookingId: g.ticket._id});
      await request('POST', '/booking/cancel', 400, g.rider, {bookingId: g.ticket._id});
      const {walletBalance, transactions} = await request('GET', '/wallet/get', 200, g.rider);
      assert.equal(walletBalance, g.walletBefore);
      assert.equal(transactions.filter(tx => tx.bookingId === g.ticket._id && tx.type === 'credit').length, 1);
      assert.equal((await db.collection('shuttles').findOne({_id: g.shuttle._id})).occupancy, 0);
      assert.equal((await request('GET', '/booking/', 200, g.rider)).bookings[0].status, 'cancelled');
    }
  });

  it('allows same-campus shuttle administration and isolates wallet updates and cache invalidation', async () => {
    for (const g of groups) {
      const created = await request('POST', '/shuttle', 201, g.admin, {
        shuttleNumber: `ISOLATION-${g.shuttle.shuttleNumber}`, capacity: 3, currentRoute: g.route.routeId,
      });
      const s = created.shuttle._id;
      await request('PATCH', `/shuttle/${s}/occupancy`, 200, g.admin, {occupancy: 1});
      const updated = await request('PUT', `/shuttle/${s}`, 200, g.admin, {currentRoute: g.route.routeId, occupancy: 0});
      assert.equal(updated.shuttle.currentRoute._id, g.route.routeId);
      assert.equal((await request('GET', `/shuttle/${s}`, 200, g.admin)).shuttle.currentRoute.stops.length, 2);
      await request('DELETE', `/shuttle/${s}`, 200, g.admin);
    }

    const [a, b] = groups;
    const foreignLocation = b.stops.find(s => s._id === b.source).location;
    const foreignCache = await request('GET', '/stop/', 200, b.rider);
    await request('POST', '/stop', 201, a.admin, {name: 'Shared coordinate check', location: foreignLocation, campusZone: 'Audit'});
    const changed = await request('GET', '/stop/', 200, a.rider);
    assert.equal(changed.cached, false);
    assert.ok(changed.stops.some(s => s.name === 'Shared coordinate check'));
    assert.deepEqual(await request('GET', '/stop/', 200, b.rider), foreignCache);
    await request('PUT', '/wallet/update', 200, a.admin, {userId: id(a.user._id), amount: 7});
    await request('PUT', '/wallet/update-all', 200, a.admin, {amount: 3});
    assert.equal((await request('GET', '/wallet/get', 200, a.rider)).walletBalance, a.walletBefore + 10);
    assert.equal((await request('GET', '/wallet/get', 200, b.rider)).walletBalance, b.walletBefore);
  });

  it('hides legacy cross-campus references and rejects bookings and refunds on those records', async () => {
    const [a, b] = groups;
    // Represent legacy records directly in the disposable database.
    const oid = value => new mongoose.Types.ObjectId(value);
    await db.collection('shuttles').updateOne({_id: a.shuttle._id}, {$set: {currentRoute: oid(b.route.routeId)}});
    assert.equal((await request('GET', `/shuttle/${a.shuttle._id}`, 200, a.admin)).shuttle.currentRoute, null);
    assert.equal((await request('GET', '/shuttle/', 200, a.admin)).shuttles.find(s => s._id === id(a.shuttle._id)).currentRoute, null);
    assert.ok((await request('POST', '/route/best-routes', 200, b.rider, {source: b.source, destination: b.destination})).bestRoutes.every(route => route.shuttleNumber !== a.shuttle.shuttleNumber));

    const mixedRoute = await db.collection('routes').findOne({_id: oid(a.route.routeId)});
    await db.collection('routes').updateOne({_id: mixedRoute._id}, {$set: {stops: [oid(a.source), oid(b.source), oid(a.destination)]}});
    await db.collection('shuttles').updateOne({_id: a.shuttle._id}, {$set: {currentRoute: mixedRoute._id}});
    assert.ok((await request('GET', `/route/${mixedRoute._id}`, 200, a.admin)).route.stops.every(s => s._id !== b.source));
    assert.ok((await request('GET', `/shuttle/${a.shuttle._id}`, 200, a.admin)).shuttle.currentRoute.stops.every(stop => stop !== b.source));
    assert.ok((await request('POST', '/route/best-routes', 200, a.rider, {source: a.source, destination: a.destination})).bestRoutes.every(route => route.routeId !== a.route.routeId));
    const {insertedId: legacyTicket} = await db.collection('bookings').insertOne({
      userId: a.user._id, shuttleId: b.shuttle._id, routeId: oid(b.route.routeId),
      sourceStopId: oid(b.source), destinationStopId: oid(b.destination), status: 'upcoming', fare: 10,
  });
  await db.collection('shuttles').updateOne({_id: b.shuttle._id}, {$set: {occupancy: 1}});
  const legacyBefore = await snapshot(protectedCollections);
  for (const [endpoint, token] of [['/booking/', a.rider], [`/booking/admin/${a.user._id}`, a.admin]]) {
    const {bookings} = await request('GET', endpoint, 200, token);
    const legacy = bookings.find(ticket => ticket._id === id(legacyTicket));
    for (const name of ['shuttleId', 'routeId', 'sourceStopId', 'destinationStopId']) assert.equal(legacy[name], null);
  }
  await request('POST', '/booking/cancel', 409, a.rider, {bookingId: id(legacyTicket)});
  await request('POST', '/booking', 404, a.rider, {sourceStopId: a.source, destinationStopId: a.destination, routeId: a.route.routeId});
  assert.deepEqual(await snapshot(protectedCollections), legacyBefore, 'legacy rejects must leave stored documents intact');

  });

  it('commits one booking and one debit when two riders compete for the last seat', async () => {
    const [, b] = groups;
    await db.collection('shuttles').updateOne({_id: b.shuttle._id}, {$set: {occupancy: 0, capacity: 1}});
    const raceBefore = await snapshot(['shuttles', 'users', 'bookings', 'transactions']);
    const raceBody = {sourceStopId: b.source, destinationStopId: b.destination, routeId: b.route.routeId};
    const pair = await Promise.all([b.rider, b.peer].map(token => fetch(`${stack.apiUrl}/booking`, {
      method: 'POST', headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'}, body: JSON.stringify(raceBody),
    })));
    assert.deepEqual(pair.map(res => res.status).sort(), [201, 409]);
    const raceAfter = await snapshot(['shuttles', 'users', 'bookings', 'transactions']);
    assert.equal(raceAfter.bookings.length, raceBefore.bookings.length + 1);
    assert.equal(raceAfter.transactions.length, raceBefore.transactions.length + 1);
    assert.equal(raceBefore.users.reduce((n, u) => n + u.walletBalance, 0) - raceAfter.users.reduce((n, u) => n + u.walletBalance, 0), 10);
    assert.equal(raceAfter.shuttles.find(s => s._id.equals(b.shuttle._id)).occupancy, 1);
  });
});
