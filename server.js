const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');

const JWT_SECRET = process.env.JWT_SECRET;
const MONGODB_URI = process.env.MONGODB_URI;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

mongoose.connect(MONGODB_URI)
  .then(() => console.log('Connected to MongoDB'))
  .catch((e) => console.log('MongoDB error:', e.message));

const User = mongoose.model('User', new mongoose.Schema({
  name: { type: String, required: true },
  age: { type: Number, required: true, min: 18, max: 100 },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  photo: { type: String, default: '' }
}));

function publicUser(u) {
  return { id: String(u._id), name: u.name, age: u.age, email: u.email, photo: u.photo };
}

function makeToken(u) {
  return jwt.sign({ id: u._id }, JWT_SECRET, { expiresIn: '30d' });
}

// ---------- التسجيل والدخول ----------
app.post('/api/register', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const age = Number(req.body.age);
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const photo = String(req.body.photo || '');

    if (!name || !email || !password) return res.status(400).json({ error: 'عبي كل الخانات' });
    if (!Number.isInteger(age) || age < 18 || age > 100) return res.status(400).json({ error: 'العمر من 18 إلى 100' });
    if (password.length < 6) return res.status(400).json({ error: 'الباسورد 6 حروف على الأقل' });
    if (await User.findOne({ email })) return res.status(400).json({ error: 'الإيميل مسجل من قبل' });

    const user = await User.create({ name, age, email, photo, password: await bcrypt.hash(password, 10) });
    res.json({ token: makeToken(user), user: publicUser(user) });
  } catch (e) {
    console.log(e.message);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const user = await User.findOne({ email });
    const ok = user && user.password && await bcrypt.compare(String(req.body.password || ''), user.password);
    if (!ok) return res.status(400).json({ error: 'الإيميل أو الباسورد غلط' });
    res.json({ token: makeToken(user), user: publicUser(user) });
  } catch (e) {
    console.log(e.message);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

app.get('/api/me', async (req, res) => {
  try {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    const user = await User.findById(jwt.verify(token, JWT_SECRET).id);
    if (!user) return res.status(401).json({ error: 'غير مسجل' });
    res.json({ user: publicUser(user) });
  } catch (e) {
    res.status(401).json({ error: 'غير مسجل' });
  }
});

// ---------- البحث العشوائي ----------
let waiting = null;

io.use(async (socket, next) => {
  try {
    const id = jwt.verify(socket.handshake.auth.token, JWT_SECRET).id;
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

function leave(socket) {
  if (waiting === socket) waiting = null;
  const p = socket.partner;
  if (p) {
    p.partner = null;
    p.accepted = false;
    p.emit('partner-left');
  }
  socket.partner = null;
  socket
