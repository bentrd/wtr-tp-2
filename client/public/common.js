const parId = (id) => document.getElementById(id);

function afficherEtat(element, texte = "", erreur = false) {
  element.textContent = texte;
  element.classList.toggle("erreur", erreur);
}

function envoyer(socket, evenement, donnees, retour) {
  if (!socket.connected) {
    retour({ ok: false, error: "Connexion indisponible." });
    return;
  }
  socket.timeout(5000).emit(evenement, donnees, (erreur, reponse) => {
    retour(erreur ? { ok: false, error: "Le serveur ne répond pas." } : reponse);
  });
}

function texteSondage(sondage) {
  if (!sondage.open) return "Sondage clos · résultats finaux";
  if (sondage.endsAt === null) return "Sondage ouvert";
  const secondes = Math.max(0, Math.ceil((sondage.endsAt - Date.now()) / 1000));
  return `Temps restant : ${secondes} s`;
}

function afficherResultats(liste, sondage, libelle) {
  const total = sondage.counts.reduce((somme, compte) => somme + compte, 0);
  liste.replaceChildren(...sondage.choices.map((choix, index) => {
    const ligne = document.createElement("li");
    const contenu = document.createElement("div");
    const nombre = document.createElement("span");
    const barre = document.createElement("progress");
    const compte = sondage.counts[index];

    contenu.className = "resultat-ligne";
    nombre.textContent = `${compte} vote${compte > 1 ? "s" : ""}`;
    contenu.append(libelle(choix), nombre);
    barre.max = total || 1;
    barre.value = compte;
    barre.setAttribute("aria-label", `Votes pour ${choix}`);
    ligne.append(contenu, barre);
    return ligne;
  }));
}
