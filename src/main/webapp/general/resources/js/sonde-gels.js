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
 *
 * Fiabilite (12/12, reprise des versions Tampermonkey 1.3 a 1.5) :
 *  - page cachee (Firefox reduit, autre onglet, veille) : le navigateur y ralentit lui-meme les minuteurs ; tout ecart
 *    qui touche une periode cachee est ignore, et rien n'est envoye depuis une page cachee (sauf le dernier resume au
 *    moment ou elle se cache, mesure page visible) ;
 *  - gels des 30 premieres secondes : moment « demarrage » (chargement des ecrans), comptes a part ;
 *  - un releve par onglet (identifiant dans sessionStorage, onglet duplique detecte par BroadcastChannel) ;
 *  - chronometrage : mises en page d'ExtJS et gestionnaires inscrits par control() (sans remplacer les methodes des
 *    controleurs : un retrait d'ecouteur fonctionne toujours) ; chaque gel et chaque touche lente disent ou le temps
 *    est passe (noms de fonctions seulement) ;
 *  - le nom du poste (« Ce poste ») part dans l'en-tete X-Poste, comme pour les autres appels.
 */
(function () {
    'use strict';
    if (window.PrestigeSondeGels) {
        return;
    }
    var URL_ETAT = '../api/v1/support/sonde-gels/etat', URL_ENVOI = '../api/v1/support/sonde-gels';
    var CLE_LOCALE = 'prestige.sondeGels.touches', CLE_ONGLET = 'prestige.sondeGels.onglet';
    var SEUIL_GEL = 1000, LENTE = 300, PERIODE = 60000, MAX_LOCAL = 5000, DEMARRAGE = 30000, GARDE_JOURS = 14, SEUIL_F = 20;
    /* endurance (13/12, sanwi : fluide le matin, lent le soir) : compteurs du navigateur toutes les 10 min, premier
       releve 1 min apres le chargement ; numero de chargement de la page dans la session de l'onglet */
    var PERIODE_COMPTEURS = 600000, PREMIER_COMPTEURS = 60000, CLE_CHARGEMENTS = 'prestige.sondeGels.chargements';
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

    /* nom du poste saisi une fois (« Ce poste ») : meme en-tete que les autres appels de Prestige */
    function nomPoste() {
        try {
            return window.PrestigePoste && window.PrestigePoste.lire ? String(window.PrestigePoste.lire() || '') : '';
        } catch (e) {
            return '';
        }
    }

    function installer() {
        var actif = true, sequence = 0, debutPeriode = Date.now(), nAppel = 0, installee = performance.now();
        var touches, parEcran, lentes, gels, operations, operationsLentes, parFonction, compteurs, ventesDepuisChargement = 0;
        var cumul = {total: 0, moins100: 0, de100a300: 0, de300a1000: 0, plus1000: 0, gels: 0, gelsDemarrage: 0, lentes: 0, envois: 0, operations: 0,
            operationsLentes: 0, ecartsCaches: 0};
        /* page cachee : un ecart compte comme gel seulement si la page est restee visible de bout en bout, c'est-a-dire
           si elle n'est pas cachee maintenant et n'est pas redevenue visible apres le debut de l'ecart. Pas de marge :
           un blocage qui commence juste apres le retour au premier plan est un vrai gel (retour de Codex du 12/12). */
        var visibleDepuis = document.hidden ? Infinity : -1;
        var touchePeriodeCachee = function (debut) {
            return document.hidden || visibleDepuis > debut;
        };
        document.addEventListener('visibilitychange', function () {
            visibleDepuis = document.hidden ? Infinity : performance.now();
            /* retour au premier plan : le minuteur repart de cet instant, un blocage qui commence avant son premier
               battement visible est mesure depuis le retour (retour de Codex, seconde passe) */
            if (!document.hidden && typeof repartir === 'function') {
                repartir(visibleDepuis);
            }
        });
        var repartir = null;
        /* un releve par onglet : identifiant garde dans sessionStorage (survit a F5 dans le meme onglet) */
        var nouvelId = function () {
            return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        };
        var onglet;
        try {
            onglet = sessionStorage.getItem(CLE_ONGLET) || nouvelId();
            sessionStorage.setItem(CLE_ONGLET, onglet);
        } catch (e) {
            onglet = nouvelId();
        }
        var cleLocale = function () {
            return CLE_LOCALE + '.' + onglet;
        };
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
            parFonction = {};
            compteurs = [];
        }
        remettre();
        /*
         * ENDURANCE (13/12) : la page s'alourdit-elle au fil des ventes ? Toutes les 10 min : composants ExtJS vivants,
         * magasins, elements en cache d'ExtJS, noeuds du document, memoire JavaScript (Chromium et Edge seulement), ventes
         * encaissees depuis le chargement, minutes depuis le chargement. Aucun texte, que des nombres. Le chargement de la
         * page (type : navigate, reload...), son numero dans la session de l'onglet et une session neuve (navigateur
         * relance ou nouvel onglet) partent avec chaque resume : une relance doit remettre la courbe a zero.
         */
        var chargement = {type: '', numero: 1, sessionNeuve: true, heure: ''};
        try {
            var nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
            chargement.type = nav && /^(navigate|reload|back_forward|prerender)$/.test(nav.type) ? nav.type : '';
            var deja = Number(sessionStorage.getItem(CLE_CHARGEMENTS) || 0) || 0;
            chargement.sessionNeuve = deja === 0;
            chargement.numero = deja + 1;
            sessionStorage.setItem(CLE_CHARGEMENTS, String(chargement.numero));
        } catch (e) {
            /* sessionStorage refuse : chargement inconnu */
        }
        function relever() {
            try {
                var E = window.Ext, mem = performance.memory;
                garder(compteurs, {
                    heure: heure(), ecran: ecranOuvert(),
                    composants: E && E.ComponentManager && E.ComponentManager.all ? E.ComponentManager.all.getCount() : 0,
                    magasins: E && E.data && E.data.StoreManager ? E.data.StoreManager.getCount() : 0,
                    cache: E && E.cache ? Object.keys(E.cache).length : 0,
                    noeuds: document.getElementsByTagName('*').length,
                    memoireKo: mem && mem.usedJSHeapSize ? Math.round(mem.usedJSHeapSize / 1024) : 0,
                    ventes: ventesDepuisChargement,
                    depuisChargementMin: Math.round((performance.now() - installee) / 60000)
                }, 12);
            } catch (e) {
                /* une mesure perdue ne doit jamais gener la caisse */
            }
        }
        /* releves du poste : celui de chaque onglet, et l'ancien releve commun (avant le 12/12) ; plus de 14 jours : supprime */
        var clesReleves = function () {
            var r = [];
            try {
                for (var i = 0; i < localStorage.length; i++) {
                    var k = localStorage.key(i);
                    if (k === CLE_LOCALE || (k && k.indexOf(CLE_LOCALE + '.') === 0)) {
                        r.push(k);
                    }
                }
            } catch (e) {
                /* stockage interdit */
            }
            return r;
        };
        var lireReleve = function (k) {
            try {
                var o = JSON.parse(localStorage.getItem(k) || 'null');
                if (Array.isArray(o)) {
                    var der = o.length ? o[o.length - 1] : null, ms = der && der.date ? Date.parse(der.date) : NaN;
                    return {onglet: 'ancien', sauveMs: isNaN(ms) ? 0 : ms, touches: o};
                }
                return o && typeof o === 'object' ? o : null;
            } catch (e) {
                return null;
            }
        };
        clesReleves().forEach(function (k) {
            var o = lireReleve(k);
            if (!o || !o.sauveMs || Date.now() - o.sauveMs > GARDE_JOURS * 86400000) {
                try {
                    localStorage.removeItem(k);
                } catch (e) {
                    /* sans importance */
                }
            }
        });
        var repris = lireReleve(cleLocale());
        local = repris && Array.isArray(repris.touches) ? repris.touches : [];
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
        /* heure du chargement de la page, pour situer une relance dans la journee (retour de Codex du 13/12 : restait vide) */
        chargement.heure = heure();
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
            /* ventes encaissees depuis le chargement : comptees meme page cachee (compteur d'endurance, pas une duree) */
            if (a.nom === 'validation' && statut === 200) {
                ventesDepuisChargement++;
            }
            var total = Math.round(fin - geste), serveur = Math.round(finServeur - envoi);
            if (!(total >= 0 && total < 600000) || touchePeriodeCachee(geste)) {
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
                    if (!(d >= 0 && d < 600000) || touchePeriodeCachee(appui)) {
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
                        garder(lentes, {heure: h, delaiMs: d, champ: champ, ecran: ecran, ouLeTemps: ouLeTemps(appui, performance.now())}, 200);
                        majPastille();
                    }
                }, 0);
            });
        }, true);

        /* chronometrage : mises en page d'ExtJS et gestionnaires inscrits par control() (specialkey, select, click...).
           Les methodes des controleurs ne sont pas remplacees (un ecouteur pose avec la methode d'origine doit pouvoir
           etre retire avec elle) : on chronometre le fireFn de l'ecouteur, listener.fn reste l'original. Seuls les appels
           de 20 ms ou plus sont notes. Cout : une mesure d'horloge par appel. */
        var pile = [], fonctions = [];
        var noter = function (nom, debut, d) {
            garder(fonctions, {t: debut, fin: debut + d, ms: Math.round(d), f: pile.slice(-2).concat(nom).join(' > ')}, 400);
            var pf = parFonction[nom] = parFonction[nom] || {appels: 0, ms: 0, pireMs: 0};
            pf.appels++;
            pf.ms += Math.round(d);
            pf.pireMs = Math.max(pf.pireMs, Math.round(d));
        };
        var chrono = function (nom, f) {
            var g = function () {
                pile.push(nom);
                var t = performance.now();
                try {
                    return f.apply(this, arguments);
                } finally {
                    var d = performance.now() - t;
                    pile.pop();
                    if (d >= SEUIL_F && actif) {
                        noter(nom, t, d);
                    }
                }
            };
            g.__sondeGels = true;
            return g;
        };
        var nomValide = function (n) {
            return /^[A-Za-z][A-Za-z0-9_]{0,60}$/.test(n) ? n : '';
        };
        var enrober = function () {
            try {
                var Ctx = window.Ext && Ext.layout && Ext.layout.Context;
                if (Ctx && !Ctx.prototype.run.__sondeGels) {
                    Ctx.prototype.run = chrono('mise en page', Ctx.prototype.run);
                }
                var app = window.testextjs && testextjs.app, domaines = window.Ext && Ext.app && Ext.app.EventDomain && Ext.app.EventDomain.instances;
                if (!app || !app.controllers || !domaines) {
                    return;
                }
                Object.keys(domaines).forEach(function (dom) {
                    var bus = domaines[dom] && domaines[dom].bus || {};
                    Object.keys(bus).forEach(function (ev) {
                        Object.keys(bus[ev]).forEach(function (sel) {
                            Object.keys(bus[ev][sel]).forEach(function (idC) {
                                var c = app.controllers.get(idC), nomC = nomValide(String(idC).split('.').pop());
                                var liste = bus[ev][sel][idC];
                                (Array.isArray(liste) ? liste : []).forEach(function (evt) {
                                    (evt && Array.isArray(evt.listeners) ? evt.listeners : []).forEach(function (l) {
                                        if (!l || typeof l.fireFn !== 'function' || l.fireFn.__sondeGels) {
                                            return;
                                        }
                                        var nom = nomValide(ev) || 'evenement';
                                        if (c) {
                                            for (var k in c) {
                                                if (c[k] === l.fn) {
                                                    nom = nomValide(k) || nom;
                                                    break;
                                                }
                                            }
                                        }
                                        l.fireFn = chrono((nomC || 'controleur') + '.' + nom, l.fireFn);
                                    });
                                });
                            });
                        });
                    });
                });
            } catch (e) {
                /* jamais bloquant */
            }
        };
        enrober();
        setInterval(enrober, 5000); /* controleurs et ecrans charges plus tard */
        /* ou est passe le temps entre deux instants : les fonctions les plus longues, et le total des mises en page */
        var ouLeTemps = function (a, b) {
            var dedans = fonctions.filter(function (x) {
                return x.fin >= a && x.t <= b;
            });
            return {
                misesEnPageMs: dedans.filter(function (x) {
                    return /mise en page$/.test(x.f);
                }).reduce(function (s, x) {
                    return s + x.ms;
                }, 0),
                plusLongues: dedans.sort(function (x, y) {
                    return y.ms - x.ms;
                }).slice(0, 6).map(function (x) {
                    return x.ms + ' ms ' + x.f;
                })
            };
        };
        var parFonctionTriee = function () {
            var r = {};
            Object.keys(parFonction).sort(function (a, b) {
                return parFonction[b].ms - parFonction[a].ms;
            }).slice(0, 40).forEach(function (k) {
                r[k] = parFonction[k];
            });
            return r;
        };

        /* gels : minuteur de 100 ms ; un ecart de plus de 1 s = page bloquee, sauf si la page est ou a ete cachee entre-temps
           (le navigateur ralentit alors lui-meme les minuteurs : ce n'est pas un gel) */
        var prec = performance.now();
        repartir = function (t) {
            prec = t;
        };
        setInterval(function () {
            var t = performance.now(), ecart = t - prec;
            if (actif && ecart > SEUIL_GEL && touchePeriodeCachee(prec)) {
                cumul.ecartsCaches++;
            } else if (actif && ecart > SEUIL_GEL) {
                /* moment du debut du gel : un gel commence a 29,5 s reste un gel du demarrage */
                var moment = prec - installee < DEMARRAGE ? 'demarrage' : 'travail';
                if (moment === 'demarrage') {
                    cumul.gelsDemarrage++;
                } else {
                    cumul.gels++;
                }
                garder(gels, {
                    heure: heure(), dureeMs: Math.round(ecart), moment: moment, ecran: ecranOuvert(), champActif: idDe(document.activeElement),
                    appelsAvant: appels.filter(function (a) {
                        return a.fin >= prec - 3000;
                    }).map(function (a) {
                        return {m: a.m, u: a.u, ms: a.ms, statut: a.statut};
                    }),
                    appelsEnCours: Object.keys(enCours).slice(-20).map(function (k) {
                        return {m: enCours[k].m, u: enCours[k].u, depuisMs: Math.round(t - enCours[k].debut)};
                    }),
                    noeudsDom: document.getElementsByTagName('*').length,
                    ouLeTemps: ouLeTemps(prec - 200, t)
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
            texte.textContent = 'gels ' + cumul.gels + (cumul.gelsDemarrage ? ' (+' + cumul.gelsDemarrage + ' au démarrage)' : '') + ' · lentes ' + cumul.lentes
                    + (cumul.operationsLentes ? ' · op. ' + cumul.operationsLentes : '');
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
            for (var essai = 0; essai < 4; essai++) {
                try {
                    localStorage.setItem(cleLocale(), JSON.stringify({onglet: onglet, sauveMs: Date.now(), touches: local}));
                    return;
                } catch (e) {
                    /* stockage plein : on garde moins de touches ; interdit : le releve reste dans l'onglet */
                    local.splice(0, Math.ceil(local.length / 2));
                }
            }
        }
        /* tous les releves du poste : cet onglet (a jour) et les autres onglets, ouverts ou anciens */
        function tousLesReleves() {
            var r = [{onglet: onglet, cumul: cumul, touches: local}];
            clesReleves().forEach(function (k) {
                if (k !== cleLocale()) {
                    var o = lireReleve(k);
                    if (o) {
                        r.push({onglet: o.onglet || 'ancien', touches: o.touches || []});
                    }
                }
            });
            return r;
        }
        function telecharger() {
            localModifie = true;
            sauverLocal();
            var corps = JSON.stringify({navigateur: navigator.userAgent, onglet: onglet, cumul: cumul, touches: local, onglets: tousLesReleves()}, null, 1);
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
            return {sequence: ++sequence, periodeMs: Date.now() - debutPeriode, onglet: onglet, ecran: ecranOuvert(), touches: touches,
                parEcran: parEcran, lentes: lentes, gels: gels, operations: operations, operationsLentes: operationsLentes,
                parFonction: parFonctionTriee(), compteurs: compteurs, chargement: chargement};
        }
        function envoyerResume(fermeture) {
            sauverLocal();
            /* page cachee : rien n'est envoye (sauf le resume de fermeture, au moment ou elle se cache) */
            if (!actif || (document.hidden && !fermeture) || (!touches.total && !gels.length && !Object.keys(operations).length && !compteurs.length)) {
                return null;
            }
            var r = resume(), corps = JSON.stringify(r);
            remettre();
            debutPeriode = Date.now();
            cumul.envois++;
            var poste = nomPoste();
            try {
                /* fermeture : fetch keepalive garde l'en-tete du poste (corps de moins de 64 Ko) ; sinon sendBeacon */
                if (fermeture && window.fetch && corps.length < 60000) {
                    var entetes = {'Content-Type': 'application/json'};
                    if (poste) {
                        entetes['X-Poste'] = encodeURIComponent(poste);
                    }
                    window.fetch(URL_ENVOI, {method: 'POST', keepalive: true, credentials: 'same-origin', headers: entetes, body: corps})['catch'](function () {
                        /* fetch refuse (quota keepalive) : sendBeacon en secours, sans le nom du poste */
                        try {
                            if (navigator.sendBeacon) {
                                navigator.sendBeacon(URL_ENVOI, new Blob([corps], {type: 'application/json'}));
                            }
                        } catch (e) {
                            /* une mesure perdue ne doit jamais gener la caisse */
                        }
                    });
                    return r;
                }
                if (fermeture && navigator.sendBeacon) {
                    navigator.sendBeacon(URL_ENVOI, new Blob([corps], {type: 'application/json'}));
                    return r;
                }
                var x = new XMLHttpRequest();
                ouvrir.call(x, 'POST', URL_ENVOI);
                x.setRequestHeader('Content-Type', 'application/json');
                if (poste) {
                    x.setRequestHeader('X-Poste', encodeURIComponent(poste));
                }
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
        setTimeout(function () {
            relever();
            setInterval(relever, PERIODE_COMPTEURS);
        }, PREMIER_COMPTEURS);
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'hidden') {
                envoyerResume(true);
            }
        });
        window.addEventListener('pagehide', function () {
            envoyerResume(true);
        });

        /* onglet duplique : il recoit une copie du sessionStorage, donc le meme identifiant qu'un onglet ouvert ; le nouveau
           le demande aux autres et, si l'identifiant est deja pris, en prend un neuf avec un releve vide */
        try {
            /* seul le plus ancien des deux garde l'identifiant (deux demarrages simultanes ne changent pas tous les deux) */
            var moi = nouvelId(), canal = new BroadcastChannel('prestige.sondeGels'), ne = Date.now();
            var plusAncien = function (x) {
                return ne < x.ne || (ne === x.ne && moi < x.de);
            };
            canal.onmessage = function (m) {
                var x = m.data || {};
                if (x.qui === onglet && x.de !== moi && plusAncien(x)) {
                    canal.postMessage({deja: onglet, pour: x.de});
                } else if (x.deja === onglet && x.pour === moi) {
                    onglet = nouvelId();
                    try {
                        sessionStorage.setItem(CLE_ONGLET, onglet);
                    } catch (e) {
                        /* sans importance */
                    }
                    local = [];
                    localModifie = true;
                    window.PrestigeSondeGels.onglet = onglet;
                    sauverLocal();
                }
            };
            canal.postMessage({qui: onglet, de: moi, ne: ne});
        } catch (e) {
            /* BroadcastChannel absent : un seul releve pour les onglets dupliques */
        }

        window.PrestigeSondeGels.actif = true;
        window.PrestigeSondeGels.onglet = onglet;
        /* pour les tests : envoi immediat (rend le resume envoye) et compteurs depuis le chargement */
        window.PrestigeSondeGels.envoyer = function () {
            return envoyerResume(false);
        };
        window.PrestigeSondeGels.relever = function () {
            relever();
            return compteurs[compteurs.length - 1];
        };
        window.PrestigeSondeGels.chargement = chargement;
        window.PrestigeSondeGels.cumul = function () {
            return JSON.parse(JSON.stringify(cumul));
        };
    }

    window.PrestigeSondeGels = {actif: false};
    demarrer();
})();
