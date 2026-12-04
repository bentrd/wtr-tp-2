import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import express from "express";
import { Server, type Socket } from "socket.io";
import type { ClientEvents, Participant, Poll, PollView, ServerEvents, Vote } from "./types.js";

type Session = Participant & { resumeToken: string };
type LivePoll = {
  poll: Poll;
  votes: Map<Participant["pseudo"], Vote>;
  endsAt: number | null;
  timer?: ReturnType<typeof setTimeout>;
};
type SocketData = { session: Session };
type ParticipantSocket = Socket<ClientEvents, ServerEvents, Record<string, never>, SocketData>;

const app = express();
app.get("/health", (_req, res) => res.send("ok"));

const http = createServer(app);
const io = new Server<ClientEvents, ServerEvents, Record<string, never>, SocketData>(http, {
  transports: ["websocket"],
  pingInterval: 5_000,
  pingTimeout: 4_000,
});

const rooms = ["Amphi", "Atelier", "Studio"];
const sessions = new Map<string, Session>();
const connected = new Map<string, ParticipantSocket>();
const polls = new Map<number, LivePoll>();
const currentPolls = new Map<string, LivePoll>();
let nextPollId = 1;

function fields(raw: unknown): Record<string, unknown> {
  return typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
}

function text(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

function channel(room: string): string {
  return `salle:${room}`;
}

function participants(room: string): string[] {
  return [...connected.values()]
    .filter((socket) => socket.connected && socket.data.session.room === room)
    .map((socket) => socket.data.session.pseudo);
}

function sendPresence(room: string) {
  io.to(channel(room)).emit("room:presence", { room, participants: participants(room) });
}

function pollView(entry: LivePoll | undefined): PollView | null {
  if (!entry) return null;
  const { poll, votes, endsAt } = entry;
  const counts = poll.choices.map(() => 0);
  for (const vote of votes.values()) counts[poll.choices.indexOf(vote.choice)]++;
  return { ...poll, counts, endsAt };
}

function sendRoomPoll(socket: ParticipantSocket, room: string) {
  const entry = currentPolls.get(room);
  socket.emit("room:poll", { room, poll: pollView(entry) });
  if (entry) {
    const choice = entry.votes.get(socket.data.session.pseudo)?.choice ?? null;
    socket.emit("poll:choice", { pollId: entry.poll.id, choice });
  }
}

const admin = io.of("/animateur");

function adminState() {
  return {
    rooms: rooms.map((room) => {
      const present = participants(room);
      const entry = currentPolls.get(room);
      return {
        room,
        participants: present,
        voted: present.filter((pseudo) => entry?.votes.has(pseudo)).length,
        poll: pollView(entry),
      };
    }),
  };
}

function sendPoll(entry: LivePoll) {
  const { room } = entry.poll;
  io.to(channel(room)).emit("room:poll", { room, poll: pollView(entry) });
  admin.emit("admin:state", adminState());
}

function closePoll(entry: LivePoll) {
  if (!entry.poll.open) return;
  entry.poll.open = false;
  clearTimeout(entry.timer);
  sendPoll(entry);
}

admin.use((socket, next) => {
  const { token } = fields(socket.handshake.auth);
  if (!process.env.ANIMATEUR_TOKEN || token !== process.env.ANIMATEUR_TOKEN) {
    return next(new Error("Token animateur incorrect."));
  }
  next();
});

admin.on("connection", (socket) => {
  socket.emit("admin:state", adminState());

  socket.on("poll:open", (raw, ack) => {
    if (typeof ack !== "function") return;
    const data = fields(raw);
    const room = text(data.room);
    const question = text(data.question);
    const choices: string[] = Array.isArray(data.choices) ? data.choices.map(text) : [];
    const duration = data.duration;
    if (!rooms.includes(room)) return ack({ ok: false, error: "Salle inconnue." });
    if (!question || question.length > 200) {
      return ack({ ok: false, error: "Donnez une question de 1 à 200 caractères." });
    }
    if (choices.length < 2 || choices.length > 4 || choices.some((choice) => !choice || choice.length > 100)
      || new Set(choices).size !== choices.length) {
      return ack({ ok: false, error: "Indiquez 2 à 4 choix différents de 1 à 100 caractères." });
    }
    if (duration !== undefined && (typeof duration !== "number" || !Number.isInteger(duration)
      || duration < 1 || duration > 3600)) {
      return ack({ ok: false, error: "La durée doit aller de 1 à 3600 secondes." });
    }
    if (currentPolls.get(room)?.poll.open) {
      return ack({ ok: false, error: "Un sondage est déjà ouvert dans cette salle." });
    }

    const milliseconds = typeof duration === "number" ? duration * 1000 : 0;
    const poll: Poll = { id: nextPollId++, room, question, choices, open: true };
    const entry: LivePoll = {
      poll,
      votes: new Map(),
      endsAt: milliseconds ? Date.now() + milliseconds : null,
    };
    currentPolls.set(room, entry);
    polls.set(poll.id, entry);
    if (milliseconds) entry.timer = setTimeout(() => closePoll(entry), milliseconds);

    ack({ ok: true });
    sendPoll(entry);
  });

  socket.on("poll:close", (raw, ack) => {
    if (typeof ack !== "function") return;
    const room = text(fields(raw).room);
    if (!rooms.includes(room)) return ack({ ok: false, error: "Salle inconnue." });
    const entry = currentPolls.get(room);
    if (!entry?.poll.open) return ack({ ok: false, error: "Aucun sondage ouvert dans cette salle." });
    ack({ ok: true });
    closePoll(entry);
  });

  socket.on("admin:message", (raw, ack) => {
    if (typeof ack !== "function") return;
    const data = fields(raw);
    const room = text(data.room);
    const message = text(data.message);
    const recipient = connected.get(text(data.pseudo));
    if (!recipient?.connected || recipient.data.session.room !== room || !room) {
      return ack({ ok: false, error: "Ce participant n’est plus dans la salle." });
    }
    if (!message || message.length > 280) {
      return ack({ ok: false, error: "Écrivez un message de 1 à 280 caractères." });
    }
    recipient.emit("participant:message", { room, message });
    ack({ ok: true });
  });
});

io.use((socket, next) => {
  const auth = fields(socket.handshake.auth);
  const pseudo = text(auth.pseudo);
  if (!pseudo) return next(new Error("Donnez un pseudo."));
  if (pseudo.length > 40) return next(new Error("Le pseudo est limité à 40 caractères."));
  const previous = connected.get(pseudo);
  if (previous?.conn.readyState === "open") {
    return next(new Error("Ce pseudo est déjà utilisé."));
  }

  const saved = sessions.get(pseudo);
  const session: Session = saved && auth.resumeToken === saved.resumeToken
    ? saved
    : { pseudo, room: null, resumeToken: randomUUID() };
  socket.data.session = session;
  connected.set(pseudo, socket);
  next();
});

io.on("connection", (socket) => {
  const session = socket.data.session;
  sessions.set(session.pseudo, session);
  socket.emit("session", { rooms, room: session.room, resumeToken: session.resumeToken });
  if (session.room) {
    socket.join(channel(session.room));
    sendPresence(session.room);
    sendRoomPoll(socket, session.room);
    admin.emit("admin:state", adminState());
  }

  socket.on("room:join", (raw, ack) => {
    if (typeof ack !== "function") return;
    const room = text(fields(raw).room);
    if (!rooms.includes(room)) return ack({ ok: false, error: "Salle inconnue." });

    const previous = session.room;
    if (previous && previous !== room) socket.leave(channel(previous));
    session.room = room;
    socket.join(channel(room));

    ack({ ok: true, room });
    if (previous && previous !== room) sendPresence(previous);
    sendPresence(room);
    sendRoomPoll(socket, room);
    admin.emit("admin:state", adminState());
  });

  socket.on("poll:vote", (raw, ack) => {
    if (typeof ack !== "function") return;
    const data = fields(raw);
    const entry = typeof data.pollId === "number" ? polls.get(data.pollId) : undefined;
    if (!entry) return ack({ ok: false, error: "Sondage inconnu." });
    const { poll } = entry;
    if (session.room !== poll.room) return ack({ ok: false, error: "Vous n’êtes pas dans cette salle." });
    if (poll.open && entry.endsAt !== null && Date.now() >= entry.endsAt) closePoll(entry);
    if (!poll.open) return ack({ ok: false, error: "Ce sondage est clos." });
    const choice = text(data.choice);
    if (!poll.choices.includes(choice)) return ack({ ok: false, error: "Choix inconnu." });
    if (entry.votes.has(session.pseudo)) return ack({ ok: false, error: "Vous avez déjà voté." });

    entry.votes.set(session.pseudo, { pollId: poll.id, pseudo: session.pseudo, choice });
    ack({ ok: true });
    socket.emit("poll:choice", { pollId: poll.id, choice });
    sendPoll(entry);
  });

  socket.on("disconnect", () => {
    if (connected.get(session.pseudo) === socket) connected.delete(session.pseudo);
    if (session.room) {
      sendPresence(session.room);
      admin.emit("admin:state", adminState());
    }
  });
});

http.listen(3001, "0.0.0.0", () => console.log("Serveur de sondages sur le port 3001"));
