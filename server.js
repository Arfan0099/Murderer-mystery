const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static(__dirname));

const rooms = new Map();
const maps = ["Kota", "Sekolah", "Rumah Besar"];

function publicRoom(room) {
  return {
    code: room.code,
    map: room.map,
    started: room.started,
    players: [...room.players.values()].map(p => ({
      id: p.id, name: p.name, role: room.started ? p.role : null,
      x: p.x, y: p.y, alive: p.alive
    }))
  };
}
function emitRoom(room) { io.to(room.code).emit("roomUpdate", publicRoom(room)); }
function endRound(room) {
  room.started = false;
  for (const p of room.players.values()) { p.role = null; p.alive = true; p.x = 50; p.y = 50; }
}
io.on("connection", socket => {
  socket.on("createRoom", ({name}, cb) => {
    name = String(name || "").trim().slice(0,16);
    if (name.length < 2) return cb({error:"Nama harus 2–16 karakter."});
    const code = Math.random().toString(36).slice(2,7).toUpperCase();
    const room = {code, map:maps[0], started:false, host:socket.id, players:new Map()};
    rooms.set(code, room);
    room.players.set(socket.id, {id:socket.id, name, x:50, y:50, alive:true, role:null});
    socket.join(code); socket.data.room = code;
    cb({code}); emitRoom(room);
  });
  socket.on("joinRoom", ({name, code}, cb) => {
    name = String(name || "").trim().slice(0,16); code = String(code || "").trim().toUpperCase();
    const room = rooms.get(code);
    if (name.length < 2) return cb({error:"Nama harus 2–16 karakter."});
    if (!room) return cb({error:"Kode lobi tidak ditemukan."});
    if (room.started) return cb({error:"Permainan sudah dimulai."});
    if (room.players.size >= 4) return cb({error:"Lobi sudah penuh."});
    room.players.set(socket.id, {id:socket.id, name, x:50, y:50, alive:true, role:null});
    socket.join(code); socket.data.room = code; cb({code}); emitRoom(room);
  });
  socket.on("chooseMap", map => {
    const room = rooms.get(socket.data.room);
    if (room && room.host === socket.id && maps.includes(map) && !room.started) { room.map = map; emitRoom(room); }
  });
  socket.on("startRound", () => {
    const room = rooms.get(socket.data.room);
    if (!room || room.host !== socket.id || room.players.size !== 4) return;
    const players = [...room.players.values()];
    players.sort(() => Math.random() - 0.5);
    players[0].role = "Murderer"; players[1].role = "Sheriff";
    players[2].role = "Innocent"; players[3].role = "Innocent";
    room.started = true; emitRoom(room);
  });
  socket.on("move", ({x,y}) => {
    const room = rooms.get(socket.data.room), p = room && room.players.get(socket.id);
    if (!p || !room.started || !p.alive) return;
    p.x = Math.max(4, Math.min(96, Number(x)||50));
    p.y = Math.max(8, Math.min(92, Number(y)||50));
    emitRoom(room);
  });
  socket.on("disconnect", () => {
    const code = socket.data.room, room = rooms.get(code);
    if (!room) return;
    room.players.delete(socket.id);
    if (!room.players.size) rooms.delete(code);
    else {
      if (room.host === socket.id) room.host = room.players.keys().next().value;
      if (room.started) endRound(room);
      emitRoom(room);
    }
  });
});
const port = process.env.PORT || 3000;
server.listen(port, () => console.log("Server running on " + port));
