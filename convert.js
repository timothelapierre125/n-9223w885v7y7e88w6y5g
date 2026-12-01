// Transforme un texte en petit script Python pour NumWorks (que des print).
// Utilisable dans la page et dans Node (tests).
(function (racine) {
  "use strict";

  var LARGEUR = 29; // caracteres par ligne sur l'ecran de la Graphique

  // Symboles courants -> equivalent ASCII
  var SYMBOLES = {
    "×": "x", "÷": "/", "−": "-", "–": "-", "—": "-",
    "‘": "'", "’": "'", "“": '"', "”": '"',
    "«": '"', "»": '"', "…": "...", "•": "-",
    "·": ".", "≤": "<=", "≥": ">=", "≠": "!=",
    "≈": "~", "√": "racine", "π": "pi", "²": "^2",
    "³": "^3", "°": " deg", "€": "EUR", "→": "->",
    "←": "<-", "½": "1/2", "¼": "1/4", "¾": "3/4",
    "æ": "ae", "œ": "oe", "Æ": "AE", "Œ": "OE",
    "ß": "ss", " ": " ", " ": " ", " ": " "
  };

  // Enleve le gras/italique/titres/code Markdown des reponses copiees.
  function nettoyerMarkdown(t) {
    return t
      .replace(/```[a-zA-Z]*\n?/g, "")
      .replace(/`/g, "")
      .replace(/\*\*/g, "")
      .replace(/__/g, "")
      .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
      .replace(/^[ \t]*[-*+][ \t]+/gm, "- ")
      .replace(/^[ \t]*>[ \t]?/gm, "");
  }

  // Remplace accents et symboles ; tout autre caractere non ASCII -> "?"
  function versAscii(t) {
    var s = "";
    var c, i, base;
    for (i = 0; i < t.length; i++) {
      c = t.charAt(i);
      if (SYMBOLES.hasOwnProperty(c)) { s += SYMBOLES[c]; continue; }
      base = c.normalize("NFD").replace(/[̀-ͯ]/g, "");
      if (base.length === 1 && base.charCodeAt(0) < 128) { s += base; continue; }
      if (c.charCodeAt(0) < 128) { s += c; continue; }
      // paire de substitution (emoji) : un seul "?"
      if (c >= "\ud800" && c <= "\udbff") { i++; }
      if (c.charCodeAt(0) >= 0xfe00 && c.charCodeAt(0) <= 0xfe0f) { continue; }
      s += "?";
    }
    return s;
  }

  // Decoupe une ligne en morceaux de "largeur" caracteres, en coupant aux espaces.
  function couper(ligne, largeur) {
    var morceaux = [];
    var mots = ligne.split(" ");
    var courant = "";
    var i, m;
    for (i = 0; i < mots.length; i++) {
      m = mots[i];
      if (m === "") { continue; }
      while (m.length > largeur) {           // mot trop long : on le coupe
        if (courant) { morceaux.push(courant); courant = ""; }
        morceaux.push(m.slice(0, largeur));
        m = m.slice(largeur);
      }
      if (!courant) { courant = m; }
      else if (courant.length + 1 + m.length <= largeur) { courant += " " + m; }
      else { morceaux.push(courant); courant = m; }
    }
    if (courant || morceaux.length === 0) { morceaux.push(courant); }
    return morceaux;
  }

  // Echappement pour une chaine Python entre guillemets doubles.
  function echapper(s) {
    return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  }

  // options : { accents: bool, markdown: bool, pause: nombre de lignes (0 = jamais), largeur }
  function texteVersScript(texte, options) {
    var o = options || {};
    var largeur = o.largeur || LARGEUR;
    var pause = o.pause === undefined ? 10 : o.pause;
    var t = String(texte).replace(/\r\n?/g, "\n").replace(/\t/g, "  ");
    if (o.markdown !== false) { t = nettoyerMarkdown(t); }
    if (!o.accents) { t = versAscii(t); }
    // retire les caracteres de controle (sauf \n)
    t = t.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "");
    t = t.replace(/^(?:[ ]*\n)+/, "").replace(/\s+$/, "");

    var lignes = [];
    var brutes = t.split("\n");
    var i, j, morceaux;
    for (i = 0; i < brutes.length; i++) {
      morceaux = couper(brutes[i].replace(/\s+$/, ""), largeur);
      for (j = 0; j < morceaux.length; j++) { lignes.push(morceaux[j]); }
    }

    var out = ["# resultat.py - texte envoye depuis le telephone"];
    for (i = 0; i < lignes.length; i++) {
      if (pause > 0 && i > 0 && i % pause === 0) {
        out.push('input("-- OK pour la suite --")');
      }
      out.push('print("' + echapper(lignes[i]) + '")');
    }
    return { script: out.join("\n") + "\n", lignes: lignes.length };
  }

  var api = { texteVersScript: texteVersScript, versAscii: versAscii, couper: couper, LARGEUR: LARGEUR };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; }
  else { racine.Convert = api; }
})(this);
