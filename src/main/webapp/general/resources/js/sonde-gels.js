/*
 * SONDE DES GELS DE PAGE (demande du 10/12 : gels de 1 a 5 s a la caisse 1 de moaye et de la capitale).
 *
 * Active seulement si le parametre SONDE_GELS_ACTIF vaut 1 (lu au chargement par v1/support/sonde-gels/etat) ; a 0,
 * ce fichier ne fait qu'un appel au chargement et n'installe rien.
 *
 * Mesures, dans le navigateur :
 *  - delai de chaque touche : de l'appui a l'image suivante affichee ; nombre de touches par tranche (< 100 ms,
 *    100-300, 300-1 000, > 1 000), par ecran, et les touches de plus de 300 ms (heure, delai, champ, ecran) ;
 *  - gels : la page ne rend pas la main pendant plus de 1 s (minuteur de 100 ms en retard) : heure, duree, ecran,
 *    champ actif, appels au serveur finis juste avant ou en cours (chemin sans parametres).
 * Envoi d'un resume toutes les 60 s et a la fermeture (sendBeacon) a v1/support/sonde-gels, ecrit par le serveur dans
 * logs/sonde-gels-AAAA-MM-JJ.log. Le resume ne contient AUCUNE touche ni aucun texte saisi : identifiants de champ et
 * d'ecran, nombres, heures, chemins d'appel. Le serveur le refiltre de son cote (liste blanche).
 *
 * La touche elle-meme (5 000 dernieres, avec delai, champ, ecran) reste sur le poste, dans le localStorage, et ne se
 * recupere que par le bouton de la pastille (fichier telecharge). Elle n'est jamais envoyee.
 */
(function () {
    'use strict';
    if (window.PrestigeSondeGels) {
        return;
    }
    var URL_ETAT = '../api/v1/support/sonde-gels/etat', URL_ENVOI = '../api/v1/support/sonde-gels';
    var CLE_LOCALE = 'prestige.sondeGels.touches';
    var SEUIL_GEL = 1000, LENTE = 300, PERIODE = 60000, MAX_LOCAL = 5000;
    var ouvrir = XMLHttpRequest.prototype.open, envoyer = XMLHttpRequest.prototype.send;

    function demarrer() {
        var x = new XMLHttpRequest();
        ouvrir.call(x, 'GET', URL_ETAT);
        x.onload = function () {
            try {
                if (x.status === 200 && JSON.parse(x.responseText).actif === true) {
                    installer();
                }
            } catch (e) {
                /* sonde absente : rien ne change pour la caisse */
            }
        };
        envoyer.call(x);
    }

    function installer() {
        var actif = true, sequence = 0, debutPeriode = Date.now(), nAppel = 0;
        var touches, parEcran, lentes, gels, operations, operationsLentes;
        var cumul = {total: 0, moins100: 0, de100a300: 0, de300a1000: 0, plus1000: 0, gels: 0, lentes: 0, envois: 0, operations: 0, operationsLentes: 0};
        /*
         * OPERATIONS DE LA VENTE (demande du 11/12) : du geste (Entree ou clic) a l'ecran a jour, pour chaque appel qui
         * porte une action de la vente ; part du serveur (l'appel) et part du navigateur (avant l'envoi et apres la
         * reponse, jusqu'a l'image suivante). Lente au-dela de 1 s, 2 s pour la validation.
         */
        var ACTIONS = [
            {nom: 'validation', re: /\/vente\/cloturer\//, seuil: 2000},
            {nom: 'ajout', re: /\/vente\/(add\/(vno|item|assurance)\b|kit\/ajouter\b)/, seuil: 1000},
            {nom: 'suppression', re: /\/vente\/remove\//, seuil: 1000},
            {nom: 'modification', re: /\/vente\/update\/item\//, seuil: 1000},
            {nom: 'net', re: /\/vente\/net\//, seuil: 1000},
            {nom: 'attente', re: /\/vente-saisie\/[^/?]+\/attente\b/, seuil: 1000}
        ];
        var actionDe = function (u) {
            for (var i = 0; i < ACTIONS.length; i++) {
                if (ACTIONS[i].re.test(u)) {
                    return ACTIONS[i];
                }
            }
            return null;
        };
        var dernierGeste = -1e9;
        var appels = [], enCours = {}, local = [], localModifie = false;
        function remettre() {
            touches = {total: 0, moins100: 0, de100a300: 0, de300a1000: 0, plus1000: 0, pireMs: 0};
            parEcran = {};
            lentes = [];
            gels = [];
            operations = {};
            operationsLentes = [];
        }
        remettre();
        try {
            local = JSON.parse(localStorage.getItem(CLE_LOCALE) || '[]') || [];
        } catch (e) {
            local = [];
        }
        var garder = function (t, x, max) {
            t.push(x);
            if (t.length > max) {
                t.splice(0, t.length - max);
            }
        };
        /* chemin d'appel : point d'entree et deux segments au plus, en minuscules (sinon :x) ; jamais de parametre ni
           de segment libre qui pourrait porter un texte saisi (meme regle que le serveur) */
        var chemin = function (u) {
            var p = String(u || '').replace(/^(https?:)?\/\/[^/]*/, '').split('?')[0].split('#')[0].split('/'), g = [], i = 0, max = 2;
            for (var k = 0; k < p.length; k++) {
                if (p[k] === 'api' && /^v\d{1,2}$/.test(p[k + 1] || '')) {
                    g.push('api', p[k + 1]);
                    i = k + 2;
                    break;
                }
            }
            if (!g.length) {
                while (i < p.length && (p[i] === '' || p[i] === '..' || p[i] === '.' || p[i] === 'prestige')) {
                    i++;
                }
            }
            for (var n = 0; i < p.length && n < max; i++, n++) {
                g.push(/^[a-z][a-z0-9_-]{0,40}$/.test(p[i]) ? p[i] : ':x');
            }
            return g.join('/');
        };
        /* champ : identifiant de l'element ; quand ExtJS l'a numerote (numberfield-1153-inputEl), le nom donne par
           l'ecran (itemId ou name du composant : montantRecu-inputEl), plus parlant et stable d'une page a l'autre */
        var idDe = function (el) {
            var i = el && el.id;
            if (!i || !/^[A-Za-z0-9_.\-]{1,80}$/.test(i)) {
                return '';
            }
            var m = /^(.+?-\d+)(-[A-Za-z]+)?$/.exec(i);
            if (m && window.Ext && Ext.getCmp) {
                try {
                    var c = Ext.getCmp(m[1]), n = c && (c.itemId || c.name);
                    if (n && /^[A-Za-z][A-Za-z0-9_]{0,60}$/.test(n)) {
                        return n + (m[2] || '-el');
                    }
                } catch (e) {
                    /* identifiant brut */
                }
            }
            return i;
        };
        var heure = function () {
            var d = new Date(), p = function (n) {
                return (n < 10 ? '0' : '') + n;
            };
            return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
        };
        /* ecran ouvert (xtype de la vue du centre), relu au plus une fois par seconde : une recherche dans les
           composants a chaque touche couterait plus que la mesure elle-meme */
        var ecranCache = '', ecranLu = 0;
        var ecranOuvert = function () {
            var t = Date.now();
            if (t - ecranLu < 1000) {
                return ecranCache;
            }
            ecranLu = t;
            try {
                var c = window.Ext && Ext.ComponentQuery && Ext.ComponentQuery.query('#contenuCentre, [region=center]')[0];
                var v = c && c.items && c.items.first && c.items.first();
                var n = v ? String(v.xtype || '') : '';
                ecranCache = /^[A-Za-z0-9_.\-]{1,80}$/.test(n) ? n : '';
            } catch (e) {
                ecranCache = '';
            }
            return ecranCache;
        };

        /* appels au serveur : chemin seulement, pour situer un gel */
        XMLHttpRequest.prototype.open = function (m, u) {
            /* l'adresse brute ne sert qu'a reconnaitre l'action ; seul le chemin reduit est garde */
            var a = actionDe(String(u || '').split('?')[0]);
            this.__sondeGels = {m: String(m || '').toUpperCase(), u: chemin(u), action: a};
            return ouvrir.apply(this, arguments);
        };
        XMLHttpRequest.prototype.send = function () {
            var x = this, s = x.__sondeGels, id = ++nAppel;
            if (s && s.u.indexOf('sonde-gels') < 0 && actif) {
                s.debut = performance.now();
                /* geste a l'origine : l'appui ou le clic des 1,5 s precedentes, sinon l'envoi lui-meme */
                var geste = s.debut - dernierGeste <= 1500 ? dernierGeste : s.debut, ecranOp = s.action ? ecranOuvert() : '';
                enCours[id] = s;
                s.id = id;
                s.geste = geste;
                s.ecranOp = ecranOp;
                /* un seul ecouteur par objet : un XMLHttpRequest reutilise n'est pas compte deux fois (retour de Codex) */
                x.__sondeGelsCourant = s;
                if (!x.__sondeGelsEcoute) {
                    x.__sondeGelsEcoute = true;
                    x.addEventListener('loadend', function () {
                        finAppel(x);
                    });
                }

            }
            try {
                return envoyer.apply(this, arguments);
            } catch (e) {
                delete enCours[id];
                throw e;
            }
        };

        function finAppel(x) {
            var s = x.__sondeGelsCourant, finServeur = performance.now();
            if (!s || s.fini) {
                return;
            }
            s.fini = true;
            delete enCours[s.id];
            garder(appels, {fin: finServeur, ms: Math.round(finServeur - s.debut), m: s.m, u: s.u, statut: x.status}, 40);
            /* operations de la vente seulement sur l'ecran de vente (le devis emprunte les memes routes) */
            if (s.action && actif && s.ecranOp === 'doventemanager') {
                requestAnimationFrame(function () {
                    setTimeout(function () {
                        noterOperation(s.action, s.geste, s.debut, finServeur, performance.now(), x.status, s.ecranOp);
                    }, 0);
                });
            }
        }
        function noterOperation(a, geste, envoi, finServeur, fin, statut, ecran) {
            var total = Math.round(fin - geste), serveur = Math.round(finServeur - envoi);
            if (!(total >= 0 && total < 600000)) {
                return;
            }
            var o = operations[a.nom] = operations[a.nom] || {n: 0, lentes: 0, totalMs: 0, pireMs: 0};
            o.n++;
            o.totalMs += total;
            o.pireMs = Math.max(o.pireMs, total);
            cumul.operations++;
            if (total >= a.seuil) {
                o.lentes++;
                cumul.operationsLentes++;
                garder(operationsLentes, {heure: heure(), action: a.nom, totalMs: total, serveurMs: serveur,
                    navigateurMs: Math.max(0, total - serveur), statut: statut, ecran: ecran}, 100);
                majPastille();
            }
        }
        document.addEventListener('mousedown', function (e) {
            dernierGeste = e.timeStamp;
        }, true);

        /* delai de chaque touche */
        document.addEventListener('keydown', function (e) {
            if (!actif) {
                return;
            }
            if (e.key === 'Enter' || e.key === 'Delete' || e.key === 'F12') {
                dernierGeste = e.timeStamp;
            }
            var appui = e.timeStamp, champ = idDe(document.activeElement), ecran = ecranOuvert(),
                    /* champ mot de passe : aucun caractere garde, meme sur le poste */
                    ae = document.activeElement,
                    touche = ae && String(ae.type || '').toLowerCase() === 'password' ? (String(e.key || '').length === 1 ? '*' : String(e.key || ''))
                            : e.key === ' ' ? 'Espace' : String(e.key || '');
            requestAnimationFrame(function () {
                setTimeout(function () {
                    var d = Math.round(performance.now() - appui);
                    if (!(d >= 0 && d < 600000)) {
                        return;
                    }
                    var tranche = d < 100 ? 'moins100' : d < 300 ? 'de100a300' : d < 1000 ? 'de300a1000' : 'plus1000';
                    touches.total++;
                    touches[tranche]++;
                    cumul.total++;
                    cumul[tranche]++;
                    touches.pireMs = Math.max(touches.pireMs, d);
                    var k = ecran || '?', pe = parEcran[k] = parEcran[k] || {touches: 0, lentes: 0, plus1000: 0, pireMs: 0};
                    pe.touches++;
                    pe.lentes += d >= LENTE ? 1 : 0;
                    pe.plus1000 += d >= 1000 ? 1 : 0;
                    pe.pireMs = Math.max(pe.pireMs, d);
                    var h = heure();
                    /* la touche ne quitte jamais le poste : seulement dans le stockage local */
                    garder(local, {date: new Date().toISOString().slice(0, 10), heure: h, delaiMs: d, touche: touche, champ: champ, ecran: ecran}, MAX_LOCAL);
                    localModifie = true;
                    if (d >= LENTE) {
                        cumul.lentes++;
                        garder(lentes, {heure: h, delaiMs: d, champ: champ, ecran: ecran}, 200);
                        majPastille();
                    }
                }, 0);
            });
        }, true);

        /* gels : minuteur de 100 ms ; un ecart de plus de 1 s = page bloquee */
        var prec = performance.now();
        setInterval(function () {
            var t = performance.now(), ecart = t - prec;
            if (actif && ecart > SEUIL_GEL) {
                cumul.gels++;
                garder(gels, {
                    heure: heure(), dureeMs: Math.round(ecart), ecran: ecranOuvert(), champActif: idDe(document.activeElement),
                    appelsAvant: appels.filter(function (a) {
                        return a.fin >= prec - 3000;
                    }).map(function (a) {
                        return {m: a.m, u: a.u, ms: a.ms, statut: a.statut};
                    }),
                    appelsEnCours: Object.keys(enCours).slice(-20).map(function (k) {
                        return {m: enCours[k].m, u: enCours[k].u, depuisMs: Math.round(t - enCours[k].debut)};
                    }),
                    noeudsDom: document.getElementsByTagName('*').length
                }, 50);
                majPastille();
            }
            prec = t;
        }, 100);

        /* pastille : compte des gels, bouton de telechargement du releve des touches (reste sur le poste) */
        var pastille = document.createElement('div'), texte = document.createElement('span'), bouton = document.createElement('a');
        pastille.id = 'sondeGelsPastille';
        pastille.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:99990;background:#1e3a5f;color:#fff;font:11px Arial,sans-serif;'
                + 'padding:2px 4px 2px 8px;border-radius:9px;opacity:.8;pointer-events:none;white-space:nowrap';
        bouton.id = 'sondeGelsTelecharger';
        bouton.href = '#';
        bouton.title = 'Telecharger le releve des touches de ce poste';
        bouton.textContent = '⤓';
        bouton.style.cssText = 'pointer-events:auto;color:#fff;text-decoration:none;margin-left:6px;padding:0 4px;font-weight:bold;cursor:pointer';
        bouton.addEventListener('click', function (e) {
            e.preventDefault();
            telecharger();
        });
        pastille.appendChild(texte);
        pastille.appendChild(bouton);
        var majPastille = function () {
            texte.textContent = 'gels ' + cumul.gels + ' · lentes ' + cumul.lentes + (cumul.operationsLentes ? ' · op. ' + cumul.operationsLentes : '');
            pastille.style.background = cumul.gels || cumul.plus1000 ? '#a93226' : '#1e3a5f';
        };
        majPastille();
        var poser = function () {
            if (document.body && !pastille.parentNode) {
                document.body.appendChild(pastille);
            }
        };
        poser();
        document.addEventListener('DOMContentLoaded', poser);

        function sauverLocal() {
            if (!localModifie) {
                return;
            }
            localModifie = false;
            try {
                localStorage.setItem(CLE_LOCALE, JSON.stringify(local));
            } catch (e) {
                /* stockage plein ou interdit : le releve reste dans l'onglet */
            }
        }
        function telecharger() {
            sauverLocal();
            var corps = JSON.stringify({navigateur: navigator.userAgent, cumul: cumul, touches: local}, null, 1);
            var a = document.createElement('a'), d = new Date();
            a.href = URL.createObjectURL(new Blob([corps], {type: 'application/json'}));
            a.download = 'sonde-gels-' + d.toISOString().slice(0, 10) + '-' + d.getHours() + 'h' + d.getMinutes() + '.json';
            document.body.appendChild(a);
            a.click();
            setTimeout(function () {
                URL.revokeObjectURL(a.href);
                a.parentNode.removeChild(a);
            }, 1000);
        }

        /* envoi du resume : jamais bloquant (XMLHttpRequest asynchrone, ou sendBeacon a la fermeture) */
        function resume() {
            return {sequence: ++sequence, periodeMs: Date.now() - debutPeriode, ecran: ecranOuvert(), touches: touches,
                parEcran: parEcran, lentes: lentes, gels: gels, operations: operations, operationsLentes: operationsLentes};
        }
        function envoyerResume(fermeture) {
            sauverLocal();
            if (!actif || (!touches.total && !gels.length && !Object.keys(operations).length)) {
                return null;
            }
            var r = resume(), corps = JSON.stringify(r);
            remettre();
            debutPeriode = Date.now();
            cumul.envois++;
            try {
                if (fermeture && navigator.sendBeacon) {
                    navigator.sendBeacon(URL_ENVOI, new Blob([corps], {type: 'application/json'}));
                    return r;
                }
                var x = new XMLHttpRequest();
                ouvrir.call(x, 'POST', URL_ENVOI);
                x.setRequestHeader('Content-Type', 'application/json');
                x.onload = function () {
                    try {
                        if (JSON.parse(x.responseText).actif === false) {
                            actif = false;
                            window.PrestigeSondeGels.actif = false;
                            if (pastille.parentNode) {
                                pastille.parentNode.removeChild(pastille);
                            }
                        }
                    } catch (e) {
                        /* sans importance */
                    }
                };
                envoyer.call(x, corps);
            } catch (e) {
                /* une mesure perdue ne doit jamais gener la caisse */
            }
            return r;
        }
        setInterval(function () {
            envoyerResume(false);
        }, PERIODE);
        setInterval(sauverLocal, 10000);
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'hidden') {
                envoyerResume(true);
            }
        });
        window.addEventListener('pagehide', function () {
            envoyerResume(true);
        });

        window.PrestigeSondeGels.actif = true;
        /* pour les tests : envoi immediat (rend le resume envoye) et compteurs depuis le chargement */
        window.PrestigeSondeGels.envoyer = function () {
            return envoyerResume(false);
        };
        window.PrestigeSondeGels.cumul = function () {
            return JSON.parse(JSON.stringify(cumul));
        };
    }

    window.PrestigeSondeGels = {actif: false};
    demarrer();
})();
