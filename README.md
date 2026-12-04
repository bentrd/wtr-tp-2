# TP 2 — Sondages en direct

Benjamin Tordjman — 5IWB-A

Dépôt Git [bentrd/wtr-tp-2](https://github.com/bentrd/wtr-tp-2).

## Lancement

```sh
docker compose up --build -d
```

- Participants sur [localhost:3000](http://localhost:3000).
- Animateur sur [localhost:3000/animateur.html](http://localhost:3000/animateur.html) avec le token de test `salon-demo`.
- Pour changer le token, copier `.env.example` en `.env` et modifier `ANIMATEUR_TOKEN`.
- Pour arrêter les deux services, lancer `docker compose down`.

Pour tester, ouvrir la page animateur et trois onglets participant avec des pseudos différents. Mettre deux participants dans l’Amphi et le troisième dans le Studio. Ouvrir un sondage dans l’Amphi, voter depuis l’un des deux onglets de cette salle, puis fermer le sondage. Les deux participants de l’Amphi et l’animateur voient les résultats évoluer.

## État du TP

- F1 à F3 terminées — connexion par pseudo, changement de salle et liste des présents.
- F4 à F6 terminées — accès animateur, ouverture et clôture d’un sondage.
- F7 à F10 terminées — sondage à l’arrivée, réponse au vote, diffusion par salle et un vote par pseudo.
- B1 à B4 terminés — reprise de la salle et du choix, durée et clôture automatique, nombre de présents et de votants, message privé.
- Rien de restant dans le cahier des charges. Les sondages et les votes sont conservés en mémoire pendant la vie du serveur.

## Événements Socket.IO

Le participant se connecte à `/` avec `auth: { pseudo, resumeToken? }`. L’animateur se connecte à `/animateur` avec `auth: { token }`. Le serveur refuse la connexion via `connect_error` et le navigateur affiche son `message`. Les deux pages passent par WebSocket.

| Événement | Sens | Données |
| --- | --- | --- |
| `session` | Serveur → participant | `{ rooms, room, resumeToken }` à la connexion. `room` peut être `null`. |
| `room:join` | Participant → serveur | `{ room }`. La confirmation contient aussi `room`. |
| `room:presence` | Serveur → salle | `{ room, participants }`, avec la liste des pseudos présents. |
| `room:poll` | Serveur → salle ou nouvel arrivant | `{ room, poll }`, avec le sondage et les résultats actuels. `poll` peut être `null`. |
| `poll:vote` | Participant → serveur | `{ pollId, choice }`. |
| `poll:choice` | Serveur → participant | `{ pollId, choice }`, avec son choix ou `null`. |
| `poll:open` | Animateur → serveur | `{ room, question, choices, duration? }`. `duration` est en secondes. |
| `poll:close` | Animateur → serveur | `{ room }`. |
| `admin:state` | Serveur → animateur | `{ rooms }`. Chaque salle contient `{ room, participants, voted, poll }`. `voted` compte les présents qui ont voté. |
| `admin:message` | Animateur → serveur | `{ room, pseudo, message }`. |
| `participant:message` | Serveur → participant ciblé | `{ room, message }`. |

Le sondage transmis contient `{ id, room, question, choices, open, counts, endsAt }`. Les compteurs suivent l’ordre des choix. `endsAt` indique l’heure de fin en millisecondes Unix ou vaut `null` pour un sondage sans durée.

Les commandes client reçoivent une confirmation `{ ok: true }` ou un refus `{ ok: false, error }` par le callback Socket.IO.
