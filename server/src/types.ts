export type Participant = {
  pseudo: string;
  room: string | null;
};

export type Poll = {
  id: number;
  room: string;
  question: string;
  choices: string[];
  open: boolean;
};

export type Vote = {
  pollId: Poll["id"];
  pseudo: Participant["pseudo"];
  choice: string;
};

export type PollView = Poll & {
  counts: number[];
  endsAt: number | null;
};

export type RoomView = {
  room: string;
  participants: string[];
  voted: number;
  poll: PollView | null;
};

type Refusal = { ok: false; error: string };
export type Reply = (response: { ok: true } | Refusal) => void;

export interface ClientEvents {
  "room:join": (data: unknown, ack: (response: { ok: true; room: string } | Refusal) => void) => void;
  "poll:vote": (data: unknown, ack: Reply) => void;
  "poll:open": (data: unknown, ack: Reply) => void;
  "poll:close": (data: unknown, ack: Reply) => void;
  "admin:message": (data: unknown, ack: Reply) => void;
}

export interface ServerEvents {
  session: (data: { rooms: string[]; room: string | null; resumeToken: string }) => void;
  "room:presence": (data: { room: string; participants: string[] }) => void;
  "room:poll": (data: { room: string; poll: PollView | null }) => void;
  "poll:choice": (data: { pollId: number; choice: string | null }) => void;
  "admin:state": (data: { rooms: RoomView[] }) => void;
  "participant:message": (data: { room: string; message: string }) => void;
}
