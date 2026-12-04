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
  const contenuSondage = JSON.stringify([sondage.id, sondage.open, sondage.choices]);
  if (liste.dataset.sondage !== contenuSondage || liste.childElementCount === 0) {
    liste.dataset.sondage = contenuSondage;
    liste.replaceChildren(...sondage.choices.map((choix) => {
      const ligne = document.createElement("li");
      const contenu = document.createElement("div");
      const nombre = document.createElement("span");
      const barre = document.createElement("progress");

      contenu.className = "resultat-ligne";
      nombre.className = "compte";
      contenu.append(libelle(choix), nombre);
      barre.setAttribute("aria-label", `Votes pour ${choix}`);
      ligne.append(contenu, barre);
      return ligne;
    }));
  }

  const total = sondage.counts.reduce((somme, compte) => somme + compte, 0);
  for (const [index, compte] of sondage.counts.entries()) {
    const ligne = liste.children[index];
    const nombre = ligne.querySelector(".compte");
    const barre = ligne.querySelector("progress");
    nombre.textContent = `${compte} vote${compte > 1 ? "s" : ""}`;
    barre.max = total || 1;
    barre.value = compte;
  }
}
