const socket = io("/animateur", { autoConnect: false, transports: ["websocket"] });
const connexion = parId("connexion");
const connexionEtat = parId("connexion-etat");
const formToken = parId("form-token");
const gestion = parId("gestion");
const listeSalles = parId("salles");
const choixSalle = parId("salle");
const sondageActuel = parId("sondage-en-cours");
const questionActuelle = parId("question-actuelle");
const sondageEtat = parId("sondage-etat");
const resultats = parId("resultats");
const boutonClore = parId("clore");
const formSondage = parId("form-sondage");
const sondageMessage = parId("sondage-message");
const formMessage = parId("form-message");
const destinataire = parId("destinataire");
const messageEtat = parId("message-etat");

let salles = [];
let sondageEnCours = false;
let messageEnCours = false;

formToken.addEventListener("submit", (event) => {
  event.preventDefault();
  socket.disconnect();
  socket.auth = { token: parId("token").value };
  afficherEtat(connexionEtat, "Connexion en cours…");
  socket.connect();
});

parId("quitter").addEventListener("click", () => {
  socket.disconnect();
  socket.auth = {};
  connexion.hidden = false;
  gestion.hidden = true;
  salles = [];
  choixSalle.replaceChildren();
  formSondage.reset();
  formMessage.reset();
  afficherEtat(connexionEtat);
  afficherEtat(sondageMessage);
  afficherEtat(messageEtat);
  parId("token").focus();
});

socket.on("connect", () => {
  gestion.hidden = false;
  connexion.hidden = true;
  formToken.reset();
  afficherEtat(connexionEtat, "Connecté en tant qu’animateur.");
  afficherSalle();
});

socket.on("connect_error", (erreur) => {
  afficherEtat(connexionEtat, erreur.message, true);
  if (!socket.active) {
    connexion.hidden = false;
    gestion.hidden = true;
  }
});

socket.on("disconnect", (raison) => {
  if (raison === "io client disconnect") return;
  afficherEtat(connexionEtat, "Connexion perdue. Reconnexion en cours…", true);
  afficherSalle();
  if (!socket.active) {
    connexion.hidden = false;
    gestion.hidden = true;
    afficherEtat(connexionEtat, "Connexion interrompue. Reconnectez-vous.", true);
  }
});

socket.on("admin:state", (etat) => {
  salles = etat.rooms;
  listeSalles.replaceChildren(...salles.map(({ room, participants, voted }) => {
    const carte = document.createElement("div");
    const nom = document.createElement("strong");
    const effectifs = document.createElement("span");

    nom.textContent = room;
    effectifs.textContent = `${participants.length} présent(s) · ${voted} vote(s)`;
    carte.append(nom, effectifs);
    return carte;
  }));
  mettreAJourOptions(choixSalle, salles.map(({ room }) => room));
  afficherSalle();
});

choixSalle.addEventListener("change", () => {
  afficherEtat(sondageMessage);
  afficherEtat(messageEtat);
  afficherSalle();
});

formSondage.addEventListener("submit", (event) => {
  event.preventDefault();
  const champs = new FormData(formSondage);
  const donnees = {
    room: choixSalle.value,
    question: champs.get("question"),
    choices: champs.getAll("choix").map((choix) => choix.trim()).filter(Boolean),
  };
  if (champs.get("duree")) donnees.duration = Number(champs.get("duree"));

  gererSondage("poll:open", donnees, "Sondage ouvert.");
});

boutonClore.addEventListener("click", () => {
  gererSondage("poll:close", { room: choixSalle.value }, "Sondage clos.");
});

formMessage.addEventListener("submit", (event) => {
  event.preventDefault();
  const salle = choixSalle.value;
  messageEnCours = true;
  afficherSalle();
  envoyer(socket, "admin:message", {
    room: salle,
    pseudo: destinataire.value,
    message: parId("message").value,
  }, (reponse) => {
    messageEnCours = false;
    if (salle === choixSalle.value) {
      afficherEtat(messageEtat, reponse.ok ? "Message envoyé." : reponse.error, !reponse.ok);
      if (reponse.ok) parId("message").value = "";
    }
    afficherSalle();
  });
});

function mettreAJourOptions(select, valeurs, indication) {
  const options = indication === undefined ? valeurs : ["", ...valeurs];
  if (options.length === select.options.length &&
      options.every((valeur, index) => select.options[index].value === valeur) &&
      (indication === undefined || select.options[0]?.text === indication)) return;

  const selection = select.value;
  select.replaceChildren(...options.map((valeur) => {
    return new Option(valeur || indication, valeur);
  }));
  if (options.includes(selection)) select.value = selection;
}

function salleChoisie() {
  return salles.find(({ room }) => room === choixSalle.value);
}

function afficherSalle() {
  const salle = salleChoisie();
  const sondage = salle?.poll;
  sondageActuel.hidden = !sondage;
  formSondage.hidden = Boolean(sondage?.open);
  boutonClore.hidden = !sondage?.open;
  if (sondage) {
    questionActuelle.textContent = sondage.question;
    sondageEtat.textContent = texteSondage(sondage);
    afficherResultats(resultats, sondage, (choix) => {
      const libelle = document.createElement("span");
      libelle.textContent = choix;
      return libelle;
    });
  }

  const participants = salle?.participants ?? [];
  const indication = participants.length > 0 ? "Choisir un participant" : "Personne dans cette salle";
  mettreAJourOptions(destinataire, participants, indication);

  const indisponible = !socket.connected || !salle;
  formSondage.querySelector("button").disabled = indisponible || sondageEnCours;
  boutonClore.disabled = indisponible || sondageEnCours;
  destinataire.disabled = indisponible || participants.length === 0;
  parId("envoyer").disabled = destinataire.disabled || messageEnCours;
}

function gererSondage(evenement, donnees, confirmation) {
  sondageEnCours = true;
  afficherSalle();
  envoyer(socket, evenement, donnees, (reponse) => {
    sondageEnCours = false;
    if (donnees.room === choixSalle.value) {
      afficherEtat(sondageMessage, reponse.ok ? confirmation : reponse.error, !reponse.ok);
      if (reponse.ok && evenement === "poll:open") formSondage.reset();
    }
    afficherSalle();
  });
}

setInterval(() => {
  const sondage = salleChoisie()?.poll;
  if (sondage?.open && sondage.endsAt !== null) sondageEtat.textContent = texteSondage(sondage);
}, 250);
