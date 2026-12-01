// Analyse le stockage Python de la NumWorks et prepare l'ecriture de resultat.py
// SANS toucher aux autres enregistrements (copies octet pour octet).
// Format : 0xBADD0BEE, enregistrements [longueur u16 LE][nom\0][donnees], 0x0000, ..., 0xBADD0BEE final.
(function (racine) {
  "use strict";

  var NOM = "resultat.py";
  var RESERVE = 3072; // place reservee a la creation, pour remplacer ensuite sur place

  function Erreur(msg) { var e = new Error(msg); e.stockage = true; return e; }
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function estMagic(b, o) { return b[o] === 0xBA && b[o + 1] === 0xDD && b[o + 2] === 0x0B && b[o + 3] === 0xEE; }
  var enc = new TextEncoder();
  var decStrict = new TextDecoder("utf-8", { fatal: true });

  // raw : octets lus depuis l'adresse du stockage, longueur >= taille + 8.
  function analyser(raw, taille) {
    if (!(taille > 16 && taille <= 0x40000)) { throw Erreur("Taille du stockage inattendue (" + taille + ")."); }
    if (raw.length < taille + 8) { throw Erreur("Lecture incomplete du stockage (" + raw.length + " octets au lieu de " + (taille + 8) + ")."); }
    if (!estMagic(raw, 0)) { throw Erreur("Debut du stockage non reconnu : format different, rien n'est ecrit."); }
    if (!estMagic(raw, 4 + taille)) { throw Erreur("Fin du stockage non reconnue : format different, rien n'est ecrit."); }

    var fin = 4 + taille, o = 4, records = [], len, z, nom, i, r, donnees;
    for (;;) {
      if (o + 2 > fin) { throw Erreur("Liste des scripts sans fin : format different, rien n'est ecrit."); }
      len = u16(raw, o);
      if (len === 0) { break; }
      if (len < 5 || o + len > fin) { throw Erreur("Enregistrement invalide a l'octet " + o + " : rien n'est ecrit."); }
      z = raw.indexOf(0, o + 2);
      if (z < 0 || z >= o + len) { throw Erreur("Nom invalide a l'octet " + o + " : rien n'est ecrit."); }
      try { nom = decStrict.decode(raw.subarray(o + 2, z)); }
      catch (e) { throw Erreur("Nom illisible a l'octet " + o + " : rien n'est ecrit."); }
      records.push({ debut: o, longueur: len, nom: nom, donnees: z + 1 });
      o += len;
    }

    // Controle du format des scripts .py : [statut 0|1][code UTF-8][0]
    var nbPy = 0, noms = {};
    for (i = 0; i < records.length; i++) {
      r = records[i];
      if (noms[r.nom]) { throw Erreur("Nom en double dans le stockage (" + r.nom + ") : rien n'est ecrit."); }
      noms[r.nom] = true;
      if (!/\.py$/.test(r.nom)) { continue; }
      nbPy++;
      donnees = raw.subarray(r.donnees, r.debut + r.longueur);
      if (donnees.length < 2 || donnees[0] > 1 || donnees[donnees.length - 1] !== 0) {
        throw Erreur("Le script " + r.nom + " n'a pas le format attendu : rien n'est ecrit.");
      }
      try { decStrict.decode(donnees.subarray(1, donnees.length - 1)); }
      catch (e) { throw Erreur("Le script " + r.nom + " n'est pas en UTF-8 : rien n'est ecrit."); }
    }
    if (nbPy === 0) { throw Erreur("Aucun script Python trouve pour verifier le format : rien n'est ecrit."); }

    return { taille: taille, records: records, finListe: o, libre: fin - (o + 2) };
  }

  // Construit l'enregistrement complet de resultat.py.
  // exact : longueur = max(base, capaciteMin) ; sinon arrondie au multiple de 256 superieur,
  // pour que l'octet de poids faible de la longueur soit 0 (ecriture coupee = fin de liste valide).
  function construire(code, capaciteMin, exact) {
    var nomB = enc.encode(NOM);
    if (code.charAt(code.length - 1) !== "\n") { code += "\n"; }
    var codeB = enc.encode(code);
    var base = 2 + nomB.length + 1 + 1 + codeB.length + 1;
    var cible = Math.max(base, capaciteMin || 0);
    if (!exact) { cible = Math.ceil(cible / 256) * 256; }
    var pad = cible - base;
    if (pad === 1) { codeB = enc.encode(code + " "); }
    else if (pad > 1) { codeB = enc.encode(code + "#" + new Array(pad).join(" ")); }
    var total = 2 + nomB.length + 1 + 1 + codeB.length + 1;
    if (total !== cible) { throw Erreur("Erreur interne de taille."); }
    if (total > 0xffff) { throw Erreur("Texte trop long pour un seul script."); }
    var rec = new Uint8Array(total), p = 0;
    rec[p++] = total & 0xff; rec[p++] = total >> 8;
    rec.set(nomB, p); p += nomB.length;
    rec[p++] = 0;      // fin du nom
    rec[p++] = 0;      // statut : pas d'import automatique dans la console
    rec.set(codeB, p); p += codeB.length;
    rec[p++] = 0;      // fin du code
    return rec;
  }

  function concat(a, b) { var c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; }
  var ZERO2 = new Uint8Array([0, 0]);

  // Prepare les etapes d'ecriture. Chaque etape laisse le stockage valide meme si la suivante echoue.
  function planifier(raw, an, code) {
    var fin = 4 + an.taille, r = null, i, rec, etapes, mode;
    for (i = 0; i < an.records.length; i++) { if (an.records[i].nom === NOM) { r = an.records[i]; } }

    if (!r) {
      rec = construire(code, RESERVE);
      if (an.finListe + rec.length + 2 > fin) {
        rec = construire(code, 0);
        if (an.finListe + rec.length + 2 > fin) { throw Erreur("Plus assez de place sur la calculatrice pour resultat.py (" + an.libre + " octets libres)."); }
      }
      mode = "creation";
      etapes = [
        { pos: an.finListe + 2, octets: concat(rec.subarray(2), ZERO2) }, // contenu + nouvelle fin de liste
        { pos: an.finListe, octets: rec.subarray(0, 2) }                  // puis la longueur : le script apparait
      ];
    } else {
      var dernier = (r.debut + r.longueur === an.finListe);
      rec = construire(code, 0, true);
      if (rec.length <= r.longueur) {
        rec = construire(code, r.longueur, true);      // meme taille : remplacement sur place
        mode = "remplacement";
        etapes = [{ pos: r.debut + 2, octets: rec.subarray(2) }];
      } else if (dernier) {
        rec = construire(code, RESERVE);
        if (r.debut + rec.length + 2 > fin) { rec = construire(code, 0); }
        if (r.debut + rec.length + 2 > fin) { throw Erreur("Plus assez de place sur la calculatrice pour ce texte."); }
        mode = "agrandissement";
        etapes = [
          { pos: r.debut, octets: ZERO2 },                               // retire l'ancien resultat.py de la liste
          { pos: r.debut + 2, octets: concat(rec.subarray(2), ZERO2) },  // ecrit le nouveau contenu
          { pos: r.debut, octets: rec.subarray(0, 2) }                   // le rend visible
        ];
      } else {
        throw Erreur("Texte trop long : resultat.py (" + r.longueur + " octets) n'est pas le dernier script et l'agrandir deplacerait les autres. Supprime resultat.py sur la calculatrice, puis reessaie.");
      }
    }

    var attendu = raw.slice(0, an.taille + 8);
    for (i = 0; i < etapes.length; i++) { attendu.set(etapes[i].octets, etapes[i].pos); }
    // Controle : le resultat attendu doit lui-meme etre un stockage valide.
    var an2 = analyser(attendu, an.taille);
    var trouve = false;
    for (i = 0; i < an2.records.length; i++) { if (an2.records[i].nom === NOM) { trouve = true; } }
    if (!trouve || an2.records.length !== an.records.length + (r ? 0 : 1)) { throw Erreur("Erreur interne de preparation : rien n'est ecrit."); }
    return { etapes: etapes, attendu: attendu, mode: mode, octetsRecord: rec.length };
  }

  // Compare la relecture avec l'attendu. Renvoie null si identique, sinon la position de la difference.
  function comparer(relu, attendu) {
    if (relu.length < attendu.length) { return "longueur"; }
    for (var i = 0; i < attendu.length; i++) { if (relu[i] !== attendu[i]) { return i; } }
    return null;
  }

  var api = { analyser: analyser, construire: construire, planifier: planifier, comparer: comparer, NOM: NOM, RESERVE: RESERVE };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; }
  else { racine.Stockage = api; }
})(this);
