const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const MONGODB_URI = process.env.MONGODB_URI;
const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret';

mongoose
  .connect(MONGODB_URI)
  .then(() => console.log('Connected to MongoDB'))
  .catch((err) => console.error('MongoDB error:', err.message));

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  age: { type: Number, required: true, min: 18, max: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  photo: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', userSchema);

function makeToken(user) {
  return jwt.sign({ id: user._id }, JWT_SECRET, { expiresIn: '30d' });
}

function publicUser(user) {
  return { id: user._id, name: user.name, age: user.age, email: user.email, photo: user.photo };
}

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.replace('Bearer ', '');
  try {
    req.userId = jwt.verify(token, JWT_SECRET).id;
    next();
  } catch (e) {
    res.status(401).json({ error: 'غير مسجل الدخول' });
  }
}

app.post('/api/register', async (req, res) => {
  try {
    const { name, age, email, password, photo } = req.body;
    if (!name || !age || !email || !password) {
      return res.status(400).json({ error: 'عبّي كل الخانات' });
    }
    const ageNum = Number(age);
    if (!Number.isInteger(ageNum) || ageNum < 18 || ageNum > 100) {
      return res.status(400).json({ error: 'العمر لازم يكون من 18 إلى 100' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'الباسورد قصير، 6 حروف على الأقل' });
    }
    const exists = await User.findOne({ email: email.toLowerCase().trim() });
    if (exists) {
      return res.status(400).json({ error: 'الإيميل مستعمل من قبل' });
    }
    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({ name, age: ageNum, email, password: hashed, photo: photo || '' });
    res.json({ token: makeToken(user), user: publicUser(user) });
  } catch (err) {
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: (email || '').toLowerCase().trim() });
    if (!user) return res.status(400).json({ error: 'الإيميل أو الباسورد غلط' });
    const ok = await bcrypt.compare(password || '', user.password);
    if (!ok) return res.status(400).json({ error: 'الإيميل أو الباسورد غلط' });
    res.json({ token: makeToken(user), user: publicUser(user) });
  } catch (err) {
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

app.get('/api/me', auth, async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(404).json({ error: 'المستخدم غير موجود' });
  res.json({ user: publicUser(user) });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Server running on port ' + PORT));
