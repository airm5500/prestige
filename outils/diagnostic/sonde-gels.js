/*
 * SONDE DES GELS DE LA PAGE (caisse 1 de la capitale, 10/12 : horloge figee 3 a 5 s, touches affichees d'un coup).
 *
 * A coller dans la console du navigateur (F12 > Console) sur l'ecran de Prestige, puis Entree. Rien n'est envoye au
 * serveur, rien n'est enregistre sur le poste : la sonde vit dans l'onglet jusqu'a son rechargement.
 * Une pastille en bas a gauche compte les gels (page bloquee plus de 1 s). Pour recuperer le releve :
 *   copy(sondeGels.releve())   puis coller dans un fichier texte (Ctrl+V) et l'envoyer.
 *
 * Pour chaque gel : heure, duree, ecran ouvert, champ actif (son identifiant seulement, jamais ce qui est tape), les
 * appels au serveur termines juste avant ou en cours (chemin sans parametres), les dernieres actions (touche Entree,
 * clic, autre touche : seulement leur nature). Aucun nom, aucun montant, aucun texte saisi.
 */
(function () {
    'use strict';
    if (window.sondeGels) {
        return;
    }
    var SEUIL = 1000, gels = [], appels = [], actions = [], enCours = {}, n = 0;
    var chemin = function (u) {
        return String(u || '').replace(/^https?:\/\/[^/]+/, '').split('?')[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\/\d{3,}/g, '/:n');
    };
    var garder = function (t, x, max) {
        t.push(x);
        if (t.length > max) {
            t.shift();
        }
    };
    /* appels au serveur (XMLHttpRequest : ExtJS) */
    var ouvrir = XMLHttpRequest.prototype.open, envoyer = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) {
        this.__sg = {m: m, u: chemin(u)};
        return ouvrir.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
        var x = this, s = x.__sg, id = ++n;
        if (s) {
            s.debut = performance.now();
            enCours[id] = s;
            x.addEventListener('loadend', function () {
                delete enCours[id];
                garder(appels, {fin: Math.round(performance.now()), ms: Math.round(performance.now() - s.debut), m: s.m, u: s.u,
                    statut: x.status, taille: (x.responseText || '').length}, 40);
            });
        }
        return envoyer.apply(this, arguments);
    };
    /* nature des actions (jamais la touche elle-meme) */
    document.addEventListener('keydown', function (e) {
        garder(actions, {t: Math.round(performance.now()), quoi: e.key === 'Enter' ? 'Entree' : (e.key && e.key.length === 1 ? 'touche' : 'touche speciale'),
            champ: (document.activeElement && document.activeElement.id) || ''}, 30);
    }, true);
    document.addEventListener('mousedown', function (e) {
        garder(actions, {t: Math.round(performance.now()), quoi: 'clic', sur: (e.target && (e.target.id || e.target.className || '').toString().slice(0, 60)) || ''}, 30);
    }, true);
    /* pastille */
    var pastille = document.createElement('div');
    pastille.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99999;background:#1e3a5f;color:#fff;font:12px Arial;padding:3px 8px;border-radius:10px;opacity:.85;pointer-events:none';
    pastille.textContent = 'sonde : 0 gel';
    document.body.appendChild(pastille);
    /* detecteur : minuteur de 100 ms ; un ecart > 1 s = page bloquee */
    var prec = performance.now();
    setInterval(function () {
        var t = performance.now(), ecart = t - prec;
        if (ecart > SEUIL) {
            var ecran = '';
            try {
                var c = window.Ext && Ext.ComponentQuery.query('#contenuCentre, [region=center]')[0];
                var v = c && c.items && c.items.first && c.items.first();
                ecran = v ? (v.xtype || '') : '';
            } catch (e) { /* sans importance */ }
            gels.push({
                heure: new Date().toLocaleTimeString(), dureeMs: Math.round(ecart), ecran: ecran,
                champActif: (document.activeElement && document.activeElement.id) || '',
                appelsAvant: appels.filter(function (a) {
                    return a.fin >= prec - 3000;
                }),
                appelsEnCours: Object.keys(enCours).map(function (k) {
                    return {m: enCours[k].m, u: enCours[k].u, depuisMs: Math.round(t - enCours[k].debut)};
                }),
                actionsAvant: actions.filter(function (a) {
                    return a.t >= prec - 3000;
                }),
                noeudsDom: document.getElementsByTagName('*').length
            });
            pastille.textContent = 'sonde : ' + gels.length + ' gel' + (gels.length > 1 ? 's' : '') + ' (dernier ' + (ecart / 1000).toFixed(1) + ' s)';
            pastille.style.background = '#c0392b';
        }
        prec = t;
    }, 100);
    window.sondeGels = {
        releve: function () {
            return JSON.stringify({navigateur: navigator.userAgent, debut: new Date(performance.timeOrigin).toLocaleString(), gels: gels}, null, 1);
        },
        gels: gels
    };
    console.log('Sonde des gels installee. Releve : copy(sondeGels.releve())');
})();
