const socket = io({ autoConnect: false, transports: ["websocket"] });
const connexion = parId("connexion");
const connexionEtat = parId("connexion-etat");
const formPseudo = parId("form-pseudo");
const pseudo = parId("pseudo");
const salon = parId("salon");
const salles = parId("salles");
const salleEtat = parId("salle-etat");
const panneauSalle = parId("salle");
const invites = parId("presents");
const titre = parId("titre-sondage");
const sondageEtat = parId("sondage-etat");
const resultats = parId("resultats");
const voteEtat = parId("vote-etat");
const messages = parId("messages");
const listeMessages = parId("message-liste");

let salle = null;
let sondage = null;
let monChoix = null;
let rejointSalle = false;
let voteEnCours = false;
let reprise;

formPseudo.addEventListener("submit", (event) => {
  event.preventDefault();
  clearTimeout(reprise);
  socket.disconnect();
  socket.auth = { pseudo: pseudo.value };
  afficherEtat(connexionEtat, "Connexion en cours…");
  socket.connect();
});

parId("quitter").addEventListener("click", () => {
  clearTimeout(reprise);
  socket.disconnect();
  socket.auth = {};
  connexion.hidden = false;
  salon.hidden = true;
  changerSalle(null);
  listeMessages.replaceChildren();
  messages.hidden = true;
  afficherEtat(connexionEtat);
  pseudo.focus();
});

socket.on("connect", () => {
  clearTimeout(reprise);
  connexion.hidden = true;
  salon.hidden = false;
  afficherEtat(connexionEtat, `Connecté en tant que ${socket.auth.pseudo.trim()}.`);
});

socket.on("connect_error", (erreur) => {
  if (socket.auth.resumeToken && erreur.message === "Ce pseudo est déjà utilisé.") {
    afficherEtat(connexionEtat, "Reconnexion en cours…");
    clearTimeout(reprise);
    reprise = setTimeout(() => socket.connect(), 1200);
    return;
  }
  afficherEtat(connexionEtat, erreur.message, true);
  if (!socket.active) {
    connexion.hidden = false;
    salon.hidden = true;
  }
});

socket.on("disconnect", (raison) => {
  if (raison === "io client disconnect") return;
  afficherEtat(connexionEtat, "Connexion perdue. Reconnexion en cours…", true);
  mettreAJourSalles();
  afficherSondage();
  if (!socket.active) {
    connexion.hidden = false;
    salon.hidden = true;
    afficherEtat(connexionEtat, "Connexion interrompue. Reconnectez-vous.", true);
  }
});

socket.on("session", (session) => {
  socket.auth.resumeToken = session.resumeToken;
  salles.replaceChildren(...session.rooms.map((nom) => {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.textContent = nom;
    bouton.dataset.salle = nom;
    bouton.addEventListener("click", () => rejoindre(nom));
    return bouton;
  }));
  changerSalle(session.room);
});

socket.on("room:presence", ({ room, participants }) => {
  if (room !== salle) return;
  invites.replaceChildren(...participants.map((nom) => {
    const ligne = document.createElement("li");
    ligne.textContent = nom;
    return ligne;
  }));
});

socket.on("room:poll", ({ room, poll }) => {
  if (room !== salle) return;
  if (sondage?.id !== poll?.id) {
    monChoix = null;
    afficherEtat(voteEtat);
  }
  sondage = poll;
  afficherSondage();
});

socket.on("poll:choice", ({ pollId, choice }) => {
  if (pollId !== sondage?.id) return;
  monChoix = choice;
  if (choice !== null) afficherEtat(voteEtat, `Votre vote : ${choice}`);
  afficherSondage();
});

socket.on("participant:message", ({ room, message }) => {
  const ligne = document.createElement("li");
  ligne.textContent = `${room} · ${message}`;
  listeMessages.append(ligne);
  messages.hidden = false;
});

function rejoindre(nom) {
  rejointSalle = true;
  mettreAJourSalles();
  afficherSondage();
  envoyer(socket, "room:join", { room: nom }, (reponse) => {
    rejointSalle = false;
    if (reponse.ok) {
      changerSalle(reponse.room);
    } else {
      afficherEtat(salleEtat, reponse.error, true);
      mettreAJourSalles();
      afficherSondage();
    }
  });
}

function changerSalle(nom) {
  salle = nom;
  sondage = null;
  monChoix = null;
  invites.replaceChildren();
  panneauSalle.hidden = nom === null;
  afficherEtat(salleEtat, nom === null ? "Choisissez une salle." : `Salle : ${nom}`);
  afficherEtat(voteEtat);
  mettreAJourSalles();
  afficherSondage();
}

function mettreAJourSalles() {
  for (const bouton of salles.children) {
    const selectionne = bouton.dataset.salle === salle;
    bouton.classList.toggle("secondaire", !selectionne);
    bouton.setAttribute("aria-pressed", selectionne);
    bouton.disabled = selectionne || rejointSalle || !socket.connected;
  }
}

function libelleChoix(choix) {
  const id = sondage.id;
  const element = document.createElement(sondage.open ? "button" : "span");
  element.textContent = choix;
  if (sondage.open) {
    element.type = "button";
    element.addEventListener("click", () => voter(id, choix));
  }
  return element;
}

function afficherSondage() {
  titre.textContent = sondage?.question ?? "Sondage";
  sondageEtat.textContent = sondage ? texteSondage(sondage) : "Aucun sondage dans cette salle.";
  if (sondage) {
    afficherResultats(resultats, sondage, libelleChoix);
    for (const bouton of resultats.querySelectorAll("button")) {
      bouton.disabled = monChoix !== null || voteEnCours || rejointSalle || !socket.connected;
    }
  } else {
    resultats.replaceChildren();
  }
}

function voter(id, choix) {
  voteEnCours = true;
  afficherSondage();
  envoyer(socket, "poll:vote", { pollId: id, choice: choix }, (reponse) => {
    voteEnCours = false;
    if (sondage?.id === id) {
      if (reponse.ok) monChoix = choix;
      afficherEtat(voteEtat, reponse.ok ? `Votre vote : ${choix}` : reponse.error, !reponse.ok);
    }
    afficherSondage();
  });
}

setInterval(() => {
  if (sondage?.open && sondage.endsAt !== null) sondageEtat.textContent = texteSondage(sondage);
}, 250);
