// ==UserScript==
// @name         Prestige - sonde des gels
// @namespace    prestige.diagnostic
// @version      1.5
// @description  Mesure le delai de chaque touche et les gels de la page sur Prestige ; releve sauvegarde dans Firefox, telecharge d'un clic sur la pastille.
// @match        *://*/prestige/*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==
/* Genere a partir de sonde-gels.js : ne modifier que sonde-gels.js, puis regenerer ce fichier.
 * Installe par Tampermonkey, la sonde se lance seule a chaque ouverture de Prestige (F5, reconnexion, redemarrage)
 * et reprend son releve. Clic sur la pastille en bas a gauche : touches lentes et gels ; Maj+clic : releve complet. */
/*
 * SONDE DES GELS DE LA PAGE (caisse 1 de la capitale, 10/12 : horloge figee 3 a 5 s, touches affichees d'un coup).
 *
 * A coller dans la console du navigateur (F12 > Console) sur l'ecran de Prestige, puis Entree. Rien n'est envoye au
 * serveur. Une pastille en bas a gauche compte les gels (page bloquee plus de 1 s).
 *
 * Sauvegarde : le releve est enregistre toutes les 30 s (et a la fermeture de la page) dans le stockage local de
 * Firefox pour Prestige ; il survit a F5, a la fermeture de Firefox et au redemarrage du PC. Apres un rechargement ou
 * un redemarrage, recoller la sonde : elle reprend l'ancien releve et continue (chaque collage = une « seance »).
 * Commandes, dans la console :
 *   sondeGels.telecharger()      enregistre le releve complet dans Telechargements (releve-sonde-AAAA-MM-JJ-HHhMM.txt) ;
 *   sondeGels.telechargerLentes() seulement les touches lentes et les gels (lentes-sonde-AAAA-MM-JJ-HHhMM.txt) ;
 *   copy(sondeGels.releve())     copie le releve (a coller dans le Bloc-notes) ;
 *   sondeGels.effacer()          efface les releves sauvegardes (tous les onglets) et repart a zero.
 * Plusieurs onglets de Prestige : chacun a son releve ; les fichiers telecharges les reprennent tous (rubrique onglets).
 *
 * Delai de chaque touche : temps entre l'appui et l'image suivante affichee (la touche visible a l'ecran). Les touches
 * de plus de 300 ms sont listees (heure, delai, touche, champ) ; les 5 000 dernieres touches sont gardees avec leur delai. La touche est gardee
 * telle quelle, lettres comprises, dans tous les champs (demande de l'utilisateur du 10/12) : le releve peut donc
 * contenir un nom de client ; il reste sur le poste (stockage de Firefox) et n'en sort que par les commandes ci-dessus.
 *
 * Chronometrage : les fonctions des controleurs de Prestige et les mises en page d'ExtJS de 20 ms ou plus sont notees ;
 * chaque gel et chaque touche lente disent ou le temps est passe (ouLeTemps), et parFonction cumule les plus couteuses.
 *
 * Pour chaque gel : heure, duree, ecran ouvert, champ actif (son identifiant seulement, jamais ce qui est tape), les
 * appels au serveur termines juste avant ou en cours (chemin sans parametres), les dernieres actions (touche, clic).
 */
(function () {
    'use strict';
    if (window.sondeGels) {
        return;
    }
    var SEUIL = 1000, LENTE = 300, BASE = 'prestige.sondeGels.releve', gels = [], toutes = [], appels = [], actions = [], enCours = {}, n = 0;
    var touches = {total: 0, moins100: 0, de100a300: 0, de300a1000: 0, plus1000: 0, pireMs: 0}, lentes = [], parEcran = {}, seances = [], sauveParFonction = {};
    var maintenant = function () {
        return new Date().toLocaleString();
    };
    /* Un releve par onglet : deux onglets de Prestige ne s'ecrasent pas. L'identifiant de l'onglet est garde dans
     * sessionStorage (il survit a F5 dans le meme onglet) ; un onglet duplique en recoit une copie : il est detecte par
     * BroadcastChannel et prend alors un identifiant neuf, avec un releve vide. Apres redemarrage, l'onglet est neuf ; les
     * releves des anciens onglets restent et sont tous repris dans les fichiers telecharges. Releves de plus de 14 jours
     * supprimes. */
    var nouvelId = function () {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    };
    var ONGLET;
    try {
        ONGLET = sessionStorage.getItem('prestige.sondeGels.onglet') || nouvelId();
        sessionStorage.setItem('prestige.sondeGels.onglet', ONGLET);
    } catch (e) {
        ONGLET = nouvelId();
    }
    var CLE = BASE + '.' + ONGLET;
    var clesReleves = function () {
        var r = [];
        for (var i = 0; i < localStorage.length; i++) {
            var k = localStorage.key(i);
            if (k === BASE || k.indexOf(BASE + '.') === 0) {
                r.push(k);
            }
        }
        return r;
    };
    try {
        clesReleves().forEach(function (k) {
            var o = JSON.parse(localStorage.getItem(k) || 'null');
            if (!o || (o.sauveMs && Date.now() - o.sauveMs > 14 * 86400000)) {
                localStorage.removeItem(k);
            }
        });
    } catch (e) { /* sans importance */ }
    /* reprise du releve de cet onglet (seance precedente, avant F5) */
    try {
        var ancien = JSON.parse(localStorage.getItem(CLE) || 'null');
        if (ancien) {
            Object.keys(touches).forEach(function (k) {
                touches[k] = ancien.touches && ancien.touches[k] || 0;
            });
            Object.keys(ancien.parEcran || {}).forEach(function (k) {
                parEcran[k] = ancien.parEcran[k];
            });
            [].push.apply(seances, ancien.seances || []);
            sauveParFonction = ancien.parFonction || {};
            [].push.apply(lentes, ancien.touchesLentes || []);
            [].push.apply(gels, ancien.gels || []);
            [].push.apply(toutes, ancien.toutesLesTouches || []);
        }
    } catch (e) { /* releve illisible : on repart a zero */ }
    seances.push({debut: maintenant(), navigateur: navigator.userAgent});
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
    /* ecran ouvert (vente, bons de livraison, fiche article...) : pour savoir si cela arrive ailleurs qu'a la vente */
    var ecranOuvert = function () {
        try {
            var c = window.Ext && Ext.ComponentQuery.query('#contenuCentre, [region=center]')[0];
            var v = c && c.items && c.items.first && c.items.first();
            return v ? (v.xtype || v.title || '') : '';
        } catch (e) {
            return '';
        }
    };
    /* touche gardee telle quelle, lettres comprises, dans tous les champs (demande de l'utilisateur du 10/12) */
    var nomTouche = function (e) {
        /* jamais de mot de passe : champ de type password, caractere remplace par un point */
        var c = e.target || document.activeElement;
        if (c && String(c.type).toLowerCase() === 'password' && (e.key || '').length === 1) {
            return '•';
        }
        var k = e.key || '';
        return k === ' ' ? 'Espace' : k;
    };
    document.addEventListener('keydown', function (e) {
        garder(actions, {t: Math.round(performance.now()), heure: new Date().toLocaleTimeString(), touche: nomTouche(e),
            champ: (document.activeElement && document.activeElement.id) || ''}, 30);
        /* delai de la touche : de l'appui (horodatage du systeme) a l'image qui suit son traitement */
        var appui = e.timeStamp, champ = (document.activeElement && document.activeElement.id) || '', touche = nomTouche(e),
                ecran = ecranOuvert();
        requestAnimationFrame(function () {
            setTimeout(function () {
                var d = Math.round(performance.now() - appui);
                if (!(d >= 0 && d < 600000)) {
                    return;
                }
                touches.total++;
                touches[d < 100 ? 'moins100' : d < 300 ? 'de100a300' : d < 1000 ? 'de300a1000' : 'plus1000']++;
                touches.pireMs = Math.max(touches.pireMs, d);
                var pe = parEcran[ecran || '?'] = parEcran[ecran || '?'] || {touches: 0, lentes: 0, plus1000: 0, pireMs: 0};
                pe.touches++;
                pe.lentes += d >= LENTE ? 1 : 0;
                pe.plus1000 += d >= 1000 ? 1 : 0;
                pe.pireMs = Math.max(pe.pireMs, d);
                garder(toutes, {heure: maintenant(), delaiMs: d, touche: touche, champ: champ, ecran: ecran}, 5000);
                if (d >= LENTE) {
                    garder(lentes, {heure: maintenant(), delaiMs: d, touche: touche, champ: champ, ecran: ecran,
                        ouLeTemps: ouLeTemps(appui, performance.now())}, 500);
                    majPastille();
                }
            }, 0);
        });
    }, true);
    document.addEventListener('mousedown', function (e) {
        garder(actions, {t: Math.round(performance.now()), quoi: 'clic', sur: (e.target && (e.target.id || e.target.className || '').toString().slice(0, 60)) || ''}, 30);
    }, true);
    /* pastille */
    var pastille = document.createElement('div');
    pastille.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99999;background:#1e3a5f;color:#fff;font:12px Arial;padding:3px 8px;border-radius:10px;opacity:.85;pointer-events:none';
    pastille.textContent = 'sonde : 0 gel';
    var majPastille = function () {
        var travail = gels.filter(function (g) {
            return g.moment !== 'demarrage';
        }).length;
        pastille.textContent = 'sonde : ' + travail + ' gel' + (travail > 1 ? 's' : '') + (gels.length > travail ? ' (+' + (gels.length - travail) + ' au demarrage)' : '')
                + ' ; touches lentes ' + lentes.length + '/' + touches.total
                + (touches.pireMs ? ' (pire ' + (touches.pireMs / 1000).toFixed(1) + ' s)' : '');
        if (travail || touches.plus1000) {
            pastille.style.background = '#c0392b';
        }
    };
    document.body.appendChild(pastille);
    /* detecteur : minuteur de 100 ms ; un ecart > 1 s = page bloquee */
    var prec = performance.now(), cacheeDepuis = document.hidden ? prec : -1, installee = prec;
    /* page cachee (Firefox reduit, autre onglet, ecran de veille) : le navigateur ralentit lui-meme les minuteurs ;
     * ce n'est pas un gel. Tout ecart qui touche une periode cachee est ignore. */
    document.addEventListener('visibilitychange', function () {
        cacheeDepuis = performance.now();
    });
    setInterval(function () {
        var t = performance.now(), ecart = t - prec;
        if (ecart > SEUIL && (document.hidden || cacheeDepuis >= prec - 100)) {
            prec = t;
            return;
        }
        if (ecart > SEUIL) {
            var ecran = ecranOuvert();
            garder(gels, {
                heure: maintenant(), dureeMs: Math.round(ecart), ecran: ecran,
                /* les 30 premieres secondes apres le chargement : demarrage de Prestige (ecrans charges), compte a part */
                moment: t - installee < 30000 ? 'demarrage' : 'travail',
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
                noeudsDom: document.getElementsByTagName('*').length,
                ouLeTemps: ouLeTemps(prec - 200, t)
            }, 500);
            majPastille();
            pastille.style.background = '#c0392b';
        }
        prec = t;
    }, 100);
    /* ---------- chronometrage des fonctions de Prestige ----------
     * Les fonctions des controleurs (VenteCtr, ...) et les mises en page d'ExtJS sont chronometrees. Seuls les appels de
     * 20 ms ou plus sont notes, avec la chaine des fonctions appelantes. A chaque gel et a chaque touche lente, le releve
     * dit ou le temps est passe : « fermerTicketMonnaie > mise en page 1 200 ms ». Cout : une mesure d'horloge par appel. */
    var SEUIL_F = 20, pile = [], fonctions = [], parFonction = sauveParFonction;
    var noter = function (nom, debut, d) {
        var chaine = pile.slice(-3).concat(nom).join(' > ');
        garder(fonctions, {t: Math.round(debut), fin: Math.round(debut + d), ms: Math.round(d), f: chaine}, 400);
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
                if (d >= SEUIL_F) {
                    noter(nom, t, d);
                }
            }
        };
        g.__sg = true;
        g.$name = f.$name;
        g.$owner = f.$owner;
        g.$previous = f.$previous;
        g.__orig = f;
        return g;
    };
    var EXCLUES = /^(constructor|init|onLaunch|control|getController|getStore|getModel|getView|getApplication|callParent|callSuper|statics|self|\$)/;
    var enrober = function () {
        try {
            if (window.Ext && Ext.layout && Ext.layout.Context && !Ext.layout.Context.prototype.run.__sg) {
                Ext.layout.Context.prototype.run = chrono('mise en page', Ext.layout.Context.prototype.run);
            }
            var app = window.testextjs && testextjs.app;
            if (!app || !app.controllers) {
                return;
            }
            app.controllers.each(function (c) {
                if (c.__sgEnrobe) {
                    return;
                }
                c.__sgEnrobe = true;
                var nomC = String(c.id || c.$className || '').split('.').pop();
                Object.getOwnPropertyNames(Object.getPrototypeOf(c)).forEach(function (k) {
                    var f = c[k];
                    if (typeof f !== 'function' || f.__sg || EXCLUES.test(k) || /^get[A-Z]/.test(k)) {
                        return;
                    }
                    c[k] = chrono(nomC + '.' + k, f);
                });
            });
            /* Gestionnaires deja inscrits par control() (specialkey, select...) : ExtJS garde la reference d'origine,
             * que l'enrobage de c[k] ne touche pas. On chronometre leur fireFn ; listener.fn reste l'original, donc un
             * retrait d'ecouteur fonctionne toujours. */
            var domaines = Ext.app && Ext.app.EventDomain && Ext.app.EventDomain.instances || {};
            Object.keys(domaines).forEach(function (d) {
                var bus = domaines[d] && domaines[d].bus || {};
                Object.keys(bus).forEach(function (ev) {
                    Object.keys(bus[ev]).forEach(function (sel) {
                        Object.keys(bus[ev][sel]).forEach(function (idC) {
                            var c = app.controllers.get(idC), nomC = String(idC).split('.').pop();
                            (bus[ev][sel][idC] || []).forEach(function (evt) {
                                (evt.listeners || []).forEach(function (l) {
                                    if (!l || !l.fireFn || l.fireFn.__sg) {
                                        return;
                                    }
                                    var nom = ev;
                                    if (c) {
                                        for (var k in c) {
                                            if (c[k] === l.fn || (c[k] && c[k].__orig === l.fn)) {
                                                nom = k;
                                                break;
                                            }
                                        }
                                    }
                                    l.fireFn = chrono(nomC + '.' + nom, l.fireFn);
                                });
                            });
                        });
                    });
                });
            });
        } catch (e) { /* jamais bloquant */ }
    };
    enrober();
    setInterval(enrober, 5000); /* controleurs charges plus tard (ecran ouvert ensuite) */
    /* ou est passe le temps entre deux instants : fonctions les plus externes, plus le total des mises en page */
    var ouLeTemps = function (a, b) {
        var dedans = fonctions.filter(function (x) {
            return x.fin >= a && x.t <= b;
        });
        var mep = dedans.filter(function (x) {
            return /mise en page$/.test(x.f);
        });
        return {
            misesEnPageMs: mep.reduce(function (s, x) {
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
    var objet = function () {
        return {navigateur: navigator.userAgent, seances: seances, sauveLe: maintenant(), touches: touches, parEcran: parEcran,
            touchesLentes: lentes, gels: gels, parFonction: parFonctionTriee(), toutesLesTouches: toutes, onglet: ONGLET, sauveMs: Date.now()};
    };
    /* tous les releves du poste : cet onglet (a jour) et les autres onglets, ouverts ou anciens */
    var tousLesReleves = function () {
        var r = [objet()];
        clesReleves().forEach(function (k) {
            if (k === CLE) {
                return;
            }
            try {
                var o = JSON.parse(localStorage.getItem(k) || 'null');
                if (o) {
                    o.onglet = o.onglet || 'ancien';
                    r.push(o);
                }
            } catch (e) { /* illisible : ignore */ }
        });
        return r;
    };
    /* onglet duplique : meme identifiant qu'un onglet ouvert ; le nouveau prend un identifiant neuf et repart a zero */
    var canal = null;
    try {
        canal = new BroadcastChannel('prestige.sondeGels');
        canal.onmessage = function (m) {
            var x = m.data || {};
            if (x.qui === ONGLET && x.de !== moi) {
                canal.postMessage({deja: ONGLET, pour: x.de});
            } else if (x.deja === ONGLET && x.pour === moi) {
                ONGLET = nouvelId();
                CLE = BASE + '.' + ONGLET;
                try {
                    sessionStorage.setItem('prestige.sondeGels.onglet', ONGLET);
                } catch (e) { /* */ }
                gels.length = 0; toutes.length = 0; lentes.length = 0; seances.length = 0;
                Object.keys(touches).forEach(function (k) {
                    touches[k] = 0;
                });
                Object.keys(parEcran).forEach(function (k) {
                    delete parEcran[k];
                });
                Object.keys(parFonction).forEach(function (k) {
                    delete parFonction[k];
                });
                seances.push({debut: maintenant(), navigateur: navigator.userAgent, onglet: 'duplique'});
                majPastille();
                pastille.style.background = '#1e3a5f';
                sauver();
            }
        };
    } catch (e) { /* BroadcastChannel absent : rien */ }
    var moi = nouvelId();
    /* sauvegarde toutes les 30 s et a la fermeture ; si le stockage est plein, on garde moins de touches */
    var sauver = function () {
        for (var essai = 0; essai < 4; essai++) {
            try {
                localStorage.setItem(CLE, JSON.stringify(objet()));
                return true;
            } catch (e) {
                toutes.splice(0, Math.ceil(toutes.length / 2));
            }
        }
        return false;
    };
    setInterval(sauver, 30000);
    window.addEventListener('pagehide', sauver);
    window.addEventListener('beforeunload', sauver);
    var fichier = function (prefixe, texte) {
        var d = new Date(), z = function (x) {
            return (x < 10 ? '0' : '') + x;
        };
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([texte], {type: 'text/plain;charset=utf-8'}));
        a.download = prefixe + '-' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + '-' + z(d.getHours()) + 'h' + z(d.getMinutes()) + '.txt';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return 'Fichier enregistre dans Telechargements : ' + a.download;
    };
    window.sondeGels = {
        releve: function () {
            return JSON.stringify({onglets: tousLesReleves()}, null, 1);
        },
        telecharger: function () {
            sauver();
            return fichier('releve-sonde', this.releve());
        },
        /* seulement les touches lentes (> 300 ms) et les gels, avec ou le temps est passe : fichier court */
        telechargerLentes: function () {
            sauver();
            return fichier('lentes-sonde', JSON.stringify({onglets: tousLesReleves().map(function (o) {
                return {onglet: o.onglet, navigateur: o.navigateur, seances: o.seances, sauveLe: o.sauveLe, touches: o.touches,
                    parEcran: o.parEcran, touchesLentes: o.touchesLentes, gels: o.gels, parFonction: o.parFonction};
            })}, null, 1));
        },
        /* efface les releves de tous les onglets du poste */
        effacer: function () {
            clesReleves().forEach(function (k) {
                localStorage.removeItem(k);
            });
            gels.length = 0; toutes.length = 0; lentes.length = 0; seances.length = 0;
            Object.keys(touches).forEach(function (k) {
                touches[k] = 0;
            });
            Object.keys(parEcran).forEach(function (k) {
                delete parEcran[k];
            });
            Object.keys(parFonction).forEach(function (k) {
                delete parFonction[k];
            });
            seances.push({debut: maintenant(), navigateur: navigator.userAgent});
            majPastille();
            pastille.style.background = '#1e3a5f';
            return 'Releve efface.';
        },
        gels: gels,
        touches: touches
    };
    majPastille();
    sauver();
    if (canal) {
        canal.postMessage({qui: ONGLET, de: moi});
    }
    console.log('Sonde des gels installee (seance ' + seances.length + (seances.length > 1 ? ', releve precedent repris' : '')
            + '). Sauvegarde toutes les 30 s. Fichier : sondeGels.telecharger()');
})();
/* pastille cliquable : clic = touches lentes et gels ; Maj+clic = releve complet (Telechargements) */
(function () {
    var p = [].slice.call(document.querySelectorAll('body > div')).filter(function (d) {
        return /^sonde/.test(d.textContent || '');
    }).pop();
    if (p && window.sondeGels) {
        p.style.pointerEvents = 'auto';
        p.style.cursor = 'pointer';
        p.title = 'Clic : touches lentes et gels ; Maj+clic : releve complet (dans Telechargements)';
        p.addEventListener('click', function (e) {
            if (e.shiftKey) {
                window.sondeGels.telecharger();
            } else {
                window.sondeGels.telechargerLentes();
            }
        });
    }
})();
