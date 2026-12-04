import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";

const app = express();
app.get("/health", (_req, res) => res.send("ok"));

const http = createServer(app);
const io = new Server(http, { transports: ["websocket"] });

http.listen(3001, "0.0.0.0", () => console.log("Serveur de sondages sur le port 3001"));
