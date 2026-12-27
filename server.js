const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

let waiting = null;

function pairUp(socket) {
  if (waiting && waiting.id !== socket.id && waiting.connected) {
    const partner = waiting;
    waiting = null;
    socket.partner = partner;
    partner.partner = socket;
    socket.emit('matched');
    partner.emit('matched');
  } else {
    waiting = socket;
    socket.emit('waiting');
  }
}

function leave(socket) {
  if (waiting === socket) waiting = null;
  const partner = socket.partner;
  if (partner) {
    partner.partner = null;
    partner.emit('partner-left');
  }
  socket.partner = null;
}

io.on('connection', (socket) => {
  socket.on('find', () => {
    leave(socket);
    pairUp(socket);
  });

  socket.on('message', (text) => {
    if (socket.partner && typeof text === 'string') {
      socket.partner.emit('message', text.slice(0, 500));
    }
  });

  // نمرر الصورة للطرف الثاني من غير ما نخزنها
  socket.on('image', (data) => {
    if (socket.partner && typeof data === 'string' &&
        data.startsWith('data:image/jpeg;base64,') && data.length < 900000) {
      socket.partner.emit('image', data);
    }
  });

  // تمرير إشارات المكالمة للطرف الثاني
  socket.on('signal', (data) => {
    if (socket.partner && data) socket.partner.emit('signal', data);
  });

  socket.on('report', () => {
    if (socket.partner) console.log('بلاغ على:', socket.partner.handshake.address);
  });

  socket.on('skip', () => {
    leave(socket);
    pairUp(socket);
  });

  socket.on('disconnect', () => leave(socket));
});

server.listen(process.env.PORT || 3000, () => {
  console.log('Server running');
});
