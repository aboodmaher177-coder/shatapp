const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e6 });
// ---------- البحث العشوائي ----------
let waiting = null;

io.use(async (socket, next) => {
try {
const token = socket.handshake.auth && socket.handshake.auth.token;
const id = jwt.verify(token, JWT_SECRET).id;
const user = await User.findById(id);
if (!user) return next(new Error('no user'));
socket.user = publicUser(user);
next();
} catch (e) {
next(new Error('unauthorized'));
}
});

function brief(u) {
return { name: u.name, age: u.age, photo: u.photo };
}

function leavePartner(socket) {
const p = socket.partner;
if (p) {
p.partner = null;
p.accepted = false;
p.emit('partner-left');
}
socket.partner = null;
socket.accepted = false;
}

function pairUp(socket) {
if (waiting && waiting.id !== socket.id && waiting.connected && waiting.user.id !== socket.user.id) {
const other = waiting;
waiting = null;
socket.partner = other;
other.partner = socket;
socket.accepted = false;
other.accepted = false;
socket.emit('found', brief(other.user));
other.emit('found', brief(socket.user));
} else {
waiting = socket;
socket.emit('searching');
}
}

io.on('connection', (socket) => {
socket.on('start', () => {
leavePartner(socket);
if (waiting === socket) waiting = null;
pairUp(socket);
});

socket.on('skip', () => {
leavePartner(socket);
if (waiting === socket) waiting = null;
pairUp(socket);
});

socket.on('accept', () => {
const p = socket.partner;
if (!p) return;
socket.accepted = true;
if (p.accepted) {
socket.emit('connected');
p.emit('connected');
} else {
socket.emit('waiting-partner');
}
});

socket.on('stop', () => {
leavePartner(socket);
if (waiting === socket) waiting = null;
socket.emit('stopped');
});

socket.on('disconnect', () => {
leavePartner(socket);
if (waiting === socket) waiting = null;
});
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Server running on port ' + PORT));
