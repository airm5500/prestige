/*
 * Correctifs d'affichage : empecher qu'ExtJS coupe la fin d'un texte.
 *
 * Deux composants sont concernes, pour la meme raison de fond : ExtJS fige une taille
 * calculee a partir d'une mesure du texte, et le conteneur est en overflow:hidden. Quand la
 * mesure est trop courte de quelques pixels (police du poste, zoom du navigateur), la fin du
 * texte existe dans la page mais reste invisible.
 *
 * 1) les info-bulles (QuickTip) ;
 * 2) les boites de message (Ext.MessageBox).
 *
 * =====================================================================================
 * 1) INFO-BULLES
 *
 * Symptome constate : en survolant un bouton de la liste des facturations, on lit
 * "Avoir deja" au lieu de "Avoir deja certifie".
 *
 * Cause : ExtJS mesure le texte de l'info-bulle, arrondit la largeur obtenue au
 * pixel INFERIEUR, puis fige cette largeur. Quand le texte reel fait une fraction
 * de pixel de plus (ce qui depend de la police du poste et du zoom du navigateur),
 * il ne tient plus et passe a la ligne. Or la hauteur de l'info-bulle a, elle, ete
 * calculee pour une seule ligne, et le corps de l'info-bulle est en overflow:hidden
 * dans le theme : la deuxieme ligne existe mais reste invisible. D'ou le texte
 * tronque, sans aucun indice pour l'utilisateur.
 *
 * Correctif : juste apres l'affichage, si le contenu deborde de son cadre :
 *   1. on essaie d'elargir l'info-bulle jusqu'a la largeur naturelle du texte,
 *      sans jamais depasser la largeur maximale d'ExtJS ni une largeur imposee
 *      par l'appelant (data-qwidth, ou config width d'un tip enregistre) ;
 *   2. s'il reste des lignes masquees (texte reellement long, sur plusieurs
 *      lignes), on augmente la hauteur de ce qui manque ;
 *   3. on relance la contrainte d'ExtJS pour que l'info-bulle agrandie reste
 *      entierement dans la fenetre (les boutons concernes sont a droite).
 * Le redimensionnement passe par les methodes d'ExtJS : la mise en page interne
 * (entete, ancre) est recalculee normalement.
 *
 * L'ajustement est fait apres showAt() et non sur l'evenement "show" : a ce
 * moment-la ExtJS n'a pas encore applique la mise en page (le corps mesure
 * encore 34x6 pixels), toute mesure y serait fausse.
 *
 * =====================================================================================
 * 2) BOITES DE MESSAGE
 *
 * Symptome constate : apres l'emission d'un avoir FNE, la boite affiche
 * "Avoir FNE emis. Reference : ... / La facture a ete annulee : les ventes sont a nouveau
 * fact" - la derniere ligne est coupee en deux.
 *
 * Cause : Ext.MessageBox calcule la hauteur de la fenetre a partir d'une mesure du texte.
 * Le conteneur interne de la mise en page (.x-box-inner) recoit cette hauteur en dur et il
 * est en overflow:hidden. Rendre le corps de la fenetre defilable ne suffit donc pas : le
 * corps, lui, ne deborde jamais, c'est le conteneur interne qui rogne.
 *
 * Correctif : apres l'affichage, si un element de la boite masque une partie de son
 * contenu, la fenetre est agrandie d'autant puis recentree. ExtJS efface la hauteur a
 * chaque nouvel appel (delete me.height dans reconfigure) : la hauteur forcee ne reste
 * jamais collee a la boite suivante.
 *
 * =====================================================================================
 * 3) ECRANS DECOLLES DE LEUR ENTETE, ET QUI "DESCENDENT" APRES UNE RECHERCHE
 *
 * Symptome constate : sur la liste des bons par organisme et sur la liste des factures,
 * une large bande de fond d'application separe la barre de titre du panneau central
 * ("Factures") de l'entete de l'ecran ("Gestion des facturations"). Et quand une recherche
 * ramene beaucoup de lignes, il faut faire defiler toute la page pour revoir le titre et la
 * barre de recherche.
 *
 * Cause, verifiee dans le code : a l'ouverture d'un menu, App.centerContent() appelle
 * item.alignTo(corps, 'c-c'). L'ecran est donc positionne en ABSOLU et CENTRE dans le corps
 * du panneau central. Sur un ecran plein page, toute la place inutilisee se repartit moitie
 * au-dessus, moitie en dessous : c'est la bande de fond. Et comme la hauteur de l'ecran est
 * figee (580 px pour la liste des factures) ou automatique, une grille plus haute que cette
 * valeur fait defiler la PAGE ENTIERE - entete et barre de recherche compris - au lieu des
 * seules lignes.
 *
 * Correctif : PrestigeAffichage.collerAuConteneur(panneau)
 *   1. marque l'ecran (collerEnHaut) : App.centerContent() ne le centre plus, il reste en
 *      haut a gauche, colle a la barre de titre du panneau central ;
 *   2. lui donne exactement la place disponible, ni plus ni moins : aucune barre de
 *      defilement de page, ni verticale ni horizontale ; ce sont les lignes de la grille qui
 *      defilent, dans leur propre ascenseur ;
 *   3. masque l'entete de l'ecran : une fois les deux barres collees l'une a l'autre, le
 *      titre etait ecrit deux fois de suite.
 *
 * =====================================================================================
 * 4) MOTEUR DE MISE EN PAGE BLOQUE : L'AFFICHAGE "SE PERD"
 *
 * Symptome constate : de temps en temps, un ecran (le menu principal par exemple) n'occupe
 * plus toute la largeur : le panneau central garde son ancienne taille et une bande vide
 * apparait a droite (ou en bas). Plus aucun redimensionnement n'est pris en compte, et
 * l'ouverture du menu suivant peut echouer, jusqu'au rechargement de la page (F5).
 *
 * Cause, reproduite sur le banc : ExtJS 4.2 execute toutes les mises en page dans un
 * "contexte" unique (Ext.AbstractComponent.flushLayouts). Il note ce contexte comme etant
 * en cours, lance le calcul, et ne le libere qu'a la toute fin du calcul. Si une exception
 * survient AU MILIEU du calcul (un rendu de grille qui plante, une donnee inattendue dans
 * un ecran...), la fin n'est jamais atteinte : le contexte reste marque "en cours" pour
 * toujours. Des lors, chaque demande de mise en page (redimensionnement de la fenetre,
 * ouverture d'un menu, ajustement d'un ecran colle) est simplement mise en attente
 * derriere un calcul qui ne se terminera jamais. L'ecran fige a sa derniere taille connue.
 *
 * Correctif : PrestigeAffichage surveille flushLayouts. Si le calcul leve une exception
 * alors que le contexte est encore marque "en cours" :
 *   1. le contexte est libere, le moteur redevient utilisable immediatement ;
 *   2. l'incident est journalise avec sa pile d'appels, pour retrouver l'ecran fautif :
 *      console du navigateur, fil d'Ariane, et journal du Centre de Support (ecrans
 *      Diagnostic et Historique, message "Mise en page bloquee puis retablie : ...",
 *      colonne ecran = xtype et titre de l'ecran affiche) ;
 *   3. une mise en page complete est relancee juste apres, pour que l'ecran reprenne la
 *      bonne taille sans attendre ; au plus trois relances en cinq secondes, afin qu'une
 *      erreur qui se repete a chaque calcul ne tourne pas en boucle ;
 *   4. l'exception est ensuite relancee telle quelle : rien n'est masque.
 */
/* global Ext */
window.PrestigeAffichage = window.PrestigeAffichage || {};

(function () {
    'use strict';

    var Composant = Ext.AbstractComponent,
        flushOriginal = Composant && Composant.flushLayouts,
        incidents = [],
        relances = [],
        MAX_INCIDENTS = 20,
        MAX_RELANCES = 3,
        FENETRE_RELANCES = 5000;

    if (!flushOriginal || flushOriginal.correctifBlocage) {
        return;
    }

    function journaliser(erreur) {
        var message = 'LAYOUT: exception pendant la mise en page : '
                + (erreur && erreur.message ? erreur.message : String(erreur));
        incidents.push({
            date: new Date(),
            message: message,
            pile: erreur && erreur.stack ? String(erreur.stack) : ''
        });
        if (incidents.length > MAX_INCIDENTS) {
            incidents.shift();
        }
        try {
            if (window.console && console.error) {
                console.error('[Prestige] ' + message + ' - moteur de mise en page libere', erreur);
            }
        } catch (e) {
        }
        try {
            if (window.__prestigeSupport && window.__prestigeSupport.push) {
                window.__prestigeSupport.push(message);
            }
        } catch (e) {
        }
        // Journal du Centre de Support (ecran Diagnostic / Historique) : l'incident y apparait
        // avec l'ecran affiche, la pile d'appels et le fil d'Ariane, comme une erreur JS.
        try {
            if (window.__prestigeSupport && window.__prestigeSupport.signaler) {
                window.__prestigeSupport.signaler({
                    type: 'JS',
                    niveau: 'ERROR',
                    module: 'FRONTEND',
                    messageCourt: ('Mise en page bloquée puis rétablie : '
                            + (erreur && erreur.message ? erreur.message : String(erreur))).substring(0, 500),
                    urlOuEcran: ecranCourant().substring(0, 255),
                    stack: erreur && erreur.stack ? String(erreur.stack).substring(0, 8000) : null
                });
            }
        } catch (e) {
        }
    }

    /** Ecran affiche dans le panneau central au moment de l'incident : "xtype (titre)". */
    function ecranCourant() {
        try {
            var panneau = Ext.getCmp('content-panel'),
                ecran = panneau && panneau.items && panneau.items.getAt(0),
                titre = panneau && panneau.title ? String(panneau.title).replace(/&nbsp;/g, '').trim() : '';
            if (!ecran) {
                return titre || String(window.location.pathname || '');
            }
            return ecran.getXType() + (titre ? ' (' + titre + ')' : '');
        } catch (e) {
            return String(window.location.pathname || '');
        }
    }

    function relancePossible() {
        var maintenant = new Date().getTime();
        relances = Ext.Array.filter(relances, function (t) {
            return maintenant - t < FENETRE_RELANCES;
        });
        if (relances.length >= MAX_RELANCES) {
            return false;
        }
        relances.push(maintenant);
        return true;
    }

    function relancerMiseEnPage() {
        Ext.Function.defer(function () {
            var vues = Ext.ComponentQuery.query('viewport'), i;
            try {
                for (i = 0; i < vues.length; i++) {
                    if (vues[i].rendered && !vues[i].isDestroyed) {
                        vues[i].updateLayout();
                    }
                }
            } catch (e) {
                // deja journalise par flushLayouts ; on ne relance pas indefiniment
            }
        }, 30);
    }

    /**
     * Detache les layouts d'un calcul interrompu, comme le fait ExtJS lui-meme quand un
     * calcul echoue proprement (Ext.layout.Context.handleFailure) : un layout qui garde
     * une reference au contexte mort serait pris pour "deja commence" au calcul suivant,
     * son initialisation serait sautee et ce calcul planterait a son tour.
     */
    function detacher(contexte) {
        var layouts = contexte && contexte.layouts, cle, layout;
        if (!layouts) {
            return;
        }
        for (cle in layouts) {
            if (layouts.hasOwnProperty(cle)) {
                layout = layouts[cle];
                if (layout) {
                    layout.running = false;
                    layout.ownerContext = null;
                }
            }
        }
    }

    Composant.flushLayouts = function () {
        // le contexte en attente est celui que flushLayouts va executer
        var contexte = this.pendingLayouts;
        try {
            return flushOriginal.apply(this, arguments);
        } catch (erreur) {
            if (contexte) {
                if (this.runningLayoutContext === contexte) {
                    this.runningLayoutContext = null;
                }
                detacher(contexte);
                journaliser(erreur);
                if (relancePossible()) {
                    relancerMiseEnPage();
                }
            }
            throw erreur;
        }
    };
    Composant.flushLayouts.correctifBlocage = true;

    /** Derniers incidents de mise en page (pour le diagnostic depuis la console). */
    window.PrestigeAffichage.incidentsMiseEnPage = incidents;
})();

/**
 * 28/12 : seule la derniere demande d'une liste compte. ExtJS applique les reponses dans l'ordre ou elles arrivent :
 * une ancienne demande lente remplacait la liste de la nouvelle (autre bon de livraison, autre ordre de dates).
 */
window.PrestigeDerniereReponse = function (store) {
    var derniere = null, appliquer = store.onProxyLoad;
    store.on('beforeload', function (st, operation) {
        derniere = operation;
    });
    store.onProxyLoad = function (operation) {
        if (derniere && operation !== derniere) {
            return;
        }
        appliquer.apply(this, arguments);
    };
    return store;
};

/*
 * Editions PDF longues : l'onglet doit etre ouvert DANS le clic de l'utilisateur. Ouvert plus
 * tard, a l'arrivee de la reponse du serveur, le navigateur le prend pour une fenetre
 * surgissante et le bloque (Firefox, Chrome) des que l'edition dure plus d'une seconde.
 *   var onglet = PrestigeEditions.ouvrirOnglet();   // au clic : onglet vide « Édition en cours... »
 *   PrestigeEditions.afficher(onglet, url);          // a la reponse : le PDF s'y charge
 *   PrestigeEditions.fermer(onglet);                 // en cas d'echec
 * Si le navigateur refuse malgre tout l'onglet (null), on retombe sur window.open a la reponse.
 */
window.PrestigeEditions = {
    ouvrirOnglet: function () {
        var onglet = null;
        try {
            onglet = window.open('', '_blank');
            if (onglet && onglet.document) {
                onglet.document.write('<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Édition en cours</title>'
                        + '<style>body{font-family:Segoe UI,Arial,sans-serif;background:#f3f5f8;color:#1b2a3a;display:flex;'
                        + 'align-items:center;justify-content:center;height:100vh;margin:0}div{text-align:center}'
                        + 'b{font-size:20px}p{color:#65758a}</style></head><body><div><b>Édition en cours...</b>'
                        + '<p>Le document s\'affichera ici dès qu\'il sera prêt.</p></div></body></html>');
                onglet.document.close();
            }
        } catch (e) {
            onglet = null;
        }
        return onglet;
    },
    afficher: function (onglet, url) {
        if (onglet && !onglet.closed) {
            onglet.location.href = url;
        } else {
            window.open(url, '_blank');
        }
    },
    fermer: function (onglet) {
        try {
            if (onglet && !onglet.closed) {
                onglet.close();
            }
        } catch (e) {
        }
    }
};

/**
 * Colle un ecran plein page a la barre de titre du panneau central.
 *
 * L'ecran n'est plus centre (cf. App.centerContent), il occupe exactement la place
 * disponible et son propre entete est masque : la barre de titre du panneau central le
 * porte deja. Resultat : plus de bande de fond au-dessus, plus de barre de defilement de
 * page ni verticale ni horizontale. Les lignes de la grille, elles, defilent normalement
 * dans leur ascenseur interne.
 *
 * La taille est recalculee a chaque redimensionnement de la fenetre du navigateur, et le
 * calcul est refait une fois apres coup : quand l'ecran cesse de deborder, l'ascenseur du
 * conteneur disparait et rend une quinzaine de pixels de large.
 *
 * @param {Ext.panel.Panel} panneau ecran a ajuster
 * @param {Object} [options] marge (defaut 0 px), hauteurMini (defaut 260 px, en dessous de
 *        laquelle on prefere laisser la page defiler plutot qu'ecraser l'ecran) et
 *        garderEntete (defaut false : l'entete de l'ecran est masque)
 */
/*
 * Retour du 25/10 (videoprojecteur) : l'ecran colle se retractait dans le conteneur du milieu alors que l'en-tete
 * gardait toute la largeur. L'en-tete est dimensionne par la mise en page d'ExtJS a chaque passage : une taille
 * faussee y est corrigee au passage suivant. L'ecran colle l'etait par notre code (ajuster, ci-dessous), sur des
 * evenements de redimensionnement : une mesure prise au mauvais moment, ou un evenement perdu, et il gardait la
 * mauvaise taille jusqu'au suivant. Le panneau central passe donc en disposition « fit » tant qu'il montre un ecran
 * colle : c'est ExtJS qui donne a l'ecran la taille du panneau, a chaque mise en page, comme pour l'en-tete. Les autres
 * ecrans retrouvent la disposition habituelle (centres par App.centerContent).
 */
window.PrestigeAffichage.disposerConteneur = function (conteneur, ecran) {
    'use strict';
    /*
     * Retour du 25/10 (video) : le conteneur interne etait rendu avec display = '' au lieu de sa valeur d'origine.
     * ExtJS le pose en « table » sur une balise span ; sans valeur, la span repasse en « inline » et retrecit a la
     * largeur de son contenu : l'ecran non colle ouvert ensuite (tableau de bord) restait sur un tiers de la
     * largeur. La valeur d'origine est donc retenue avant de le masquer, et remise telle quelle.
     */
    function basculerConteneurInterne(disposition, visible) {
        var element = disposition && disposition.outerCt;
        if (element && element.dom) {
            if (!visible) {
                if (element.dom.style.display !== 'none') {
                    disposition.affichageOrigine = element.dom.style.display;
                }
                element.dom.style.display = 'none';
            } else {
                element.dom.style.display = disposition.affichageOrigine || 'table';
            }
        }
    }
    try {
        var colle = !!(ecran && ecran.collerEnHaut), actuelle = conteneur.getLayout();
        if (colle && actuelle.type !== 'fit') {
            // la disposition d'origine garde ses elements internes (poses au rendu) : on la reprendra telle quelle
            conteneur.dispositionOrigine = actuelle;
            conteneur.dispositionColle = conteneur.dispositionColle || Ext.layout.Layout.create('fit');
            conteneur.setLayout(conteneur.dispositionColle);
            // son conteneur interne resterait sous l'ecran, avec sa hauteur : defilement global en double
            basculerConteneurInterne(actuelle, false);
        } else if (!colle && actuelle.type === 'fit' && conteneur.dispositionOrigine) {
            basculerConteneurInterne(conteneur.dispositionOrigine, true);
            conteneur.setLayout(conteneur.dispositionOrigine);
        }
    } catch (e) {
        // la presentation precedente reste en place : l'ajustement en pixels prend le relais
    }
};

/**
 * Plan du 08/11, point 2 : fenetre a la hauteur de son contenu, sans barre de defilement.
 *
 * Une fenetre a hauteur fixe (460 px pour « Modifier grossiste », 600 px pour sa fiche) coupait le bas de son contenu
 * et le faisait defiler alors que l'ecran avait la place. Apres le premier affichage, la fenetre grandit de ce qui
 * depasse de son panneau, dans la limite de l'ecran (marge de 20 px), puis se recentre. Si l'ecran est vraiment trop
 * petit, le panneau garde son defilement : rien n'est jamais coupe.
 *
 * @param {Ext.window.Window} fenetre fenetre en disposition « fit »
 * @param {Ext.panel.Panel} panneau son contenu (formulaire)
 */
window.PrestigeAffichage.ajusterFenetreAuContenu = function (fenetre, panneau) {
    'use strict';

    function ajuster() {
        try {
            if (!fenetre || fenetre.isDestroyed || !panneau || panneau.isDestroyed || !panneau.body) {
                return;
            }
            var corps = panneau.body.dom,
                    manque = corps.scrollHeight - corps.clientHeight,
                    place = Ext.Element.getViewportHeight() - 20,
                    hauteur;
            if (manque <= 0) {
                return;
            }
            hauteur = Math.min(fenetre.getHeight() + manque + 2, place);
            if (hauteur > fenetre.getHeight()) {
                fenetre.setHeight(hauteur);
                fenetre.center();
            }
        } catch (e) {
            if (window.console && console.error) {
                console.error('[Prestige] ajustement de la fenetre a son contenu impossible', e);
            }
        }
    }

    // autoShow : la fenetre est souvent deja affichee (et mise en page) quand on arrive ici
    if (fenetre.rendered) {
        Ext.defer(ajuster, 50);
    } else {
        fenetre.on('afterlayout', ajuster, null, {single: true, delay: 50});
    }
};

window.PrestigeAffichage.collerAuConteneur = function (panneau, options) {
    'use strict';

    var reglages = options || {},
        marge = reglages.marge === undefined ? 0 : reglages.marge,
        hauteurMini = reglages.hauteurMini === undefined ? 260 : reglages.hauteurMini;

    // Lu par App.centerContent(), qui centrerait sinon l'ecran en absolu dans le corps du
    // panneau central et laisserait la moitie de la place perdue au-dessus.
    panneau.collerEnHaut = true;

    if (!reglages.garderEntete) {
        // Le titre de l'ecran serait affiche juste sous celui du panneau central, qui dit
        // deja la meme chose. header:false doit etre pose AVANT le rendu.
        panneau.header = false;
        panneau.title = undefined;
    }

    function placeDisponible() {
        var conteneur = panneau.ownerCt,
            zone = conteneur && conteneur.body ? conteneur.body.getViewSize()
                    : Ext.getBody().getViewSize();
        return {
            width: Math.max(zone.width - marge, 200),
            height: Math.max(zone.height - marge, hauteurMini)
        };
    }

    function ajuster() {
        var cible, actuelle, element, bornesAvant;
        if (!panneau.rendered || panneau.isDestroyed) {
            return false;
        }
        bornesAvant = panneau.minHeight + '|' + panneau.maxHeight;
        // une hauteur maximale declaree par l'ecran (maxHeight: 800 par exemple) l'emporterait
        // sur la taille demandee et laisserait reapparaitre une bande de fond en bas
        if (panneau.maxHeight) {
            panneau.maxHeight = Math.max(panneau.maxHeight, placeDisponible().height);
        }
        // alignTo() a pu laisser un positionnement absolu derriere lui (ouverture d'un menu
        // avant que le marqueur ne soit lu, ou surcharge tierce) : on le neutralise, faute de
        // quoi l'ecran resterait decale de la moitie de la place perdue.
        element = panneau.getEl();
        if (element && element.dom.style.position === 'absolute') {
            element.dom.style.top = '';
            element.dom.style.left = '';
            element.dom.style.position = '';
        }
        // la hauteur mini de l'ecran l'emporterait sur la taille demandee : on la ramene
        // a la notre, sinon le panneau resterait plus grand que la place disponible
        panneau.minHeight = Math.min(panneau.minHeight || hauteurMini, hauteurMini);
        // panneau central en disposition « fit » (disposerConteneur) : la taille vient de la mise en page d'ExtJS
        if (panneau.ownerCt && panneau.ownerCt.getLayout && panneau.ownerCt.getLayout().type === 'fit') {
            // Plan du 08/11, point 3 : ouvert par le menu, un ecran a hauteur fixe (minHeight et maxHeight a 570)
            // gardait 570 px tant qu'aucune autre mise en page n'avait lieu (« il faut cliquer sur Prestige
            // navigation »). Les bornes viennent de changer : la mise en page du panneau central est relancee.
            if (bornesAvant !== panneau.minHeight + '|' + panneau.maxHeight) {
                panneau.ownerCt.updateLayout();
            }
            return false;
        }
        cible = placeDisponible();
        actuelle = panneau.getSize();
        if (Math.abs(actuelle.height - cible.height) < 2 && Math.abs(actuelle.width - cible.width) < 2) {
            return false;
        }
        panneau.setSize(cible.width, cible.height);
        return true;
    }

    /*
     * Jamais d'exception vers l'appelant : cette fonction est abonnee au redimensionnement de
     * la fenetre, et une exception y empechait le viewport de suivre la fenetre (section 6).
     * Le correctif de la section 6 isole deja les ecouteurs ; on ne compte pas dessus pour
     * autant - un ecran mal en point ne doit pas retracter la page entiere.
     */
    function ajusterPuisVerifier() {
        try {
            if (ajuster()) {
                Ext.Function.defer(function () {
                    try {
                        ajuster();
                    } catch (e) {
                        signalerAjustement(e);
                    }
                }, 50);
            }
        } catch (erreur) {
            signalerAjustement(erreur);
        }
    }

    function signalerAjustement(erreur) {
        try {
            if (window.console && console.error) {
                console.error('[Prestige] ajustement de l\'ecran colle impossible : '
                        + (panneau.getXType ? panneau.getXType() : ''), erreur);
            }
        } catch (e) {
        }
        try {
            if (window.__prestigeSupport && window.__prestigeSupport.signaler) {
                window.__prestigeSupport.signaler({
                    type: 'JS',
                    niveau: 'ERROR',
                    module: 'FRONTEND',
                    messageCourt: ('Ajustement de l\'ecran colle impossible : '
                            + (erreur && erreur.message ? erreur.message : String(erreur))).substring(0, 500),
                    urlOuEcran: (panneau.getXType ? panneau.getXType() : '').substring(0, 255),
                    stack: erreur && erreur.stack ? String(erreur.stack).substring(0, 8000) : null
                });
            }
        } catch (e) {
        }
    }

    panneau.on('afterrender', function () {
        var conteneur = panneau.ownerCt;
        Ext.Function.defer(ajusterPuisVerifier, 1);
        // L'ecran suit aussi le panneau central lui-meme, pas seulement la fenetre du
        // navigateur : quand le panneau central change de taille sans que la fenetre ait
        // bouge (mise en page relancee apres un blocage du moteur, cf. section 4), l'ecran
        // colle reprenait sinon son ancienne taille jusqu'au prochain redimensionnement.
        // Sans boucle possible : la taille du panneau central est fixee par la fenetre,
        // redimensionner l'ecran qu'il contient ne le fait pas changer de taille.
        if (conteneur && conteneur.on) {
            conteneur.on('resize', ajusterPuisVerifier);
            panneau.on('destroy', function () {
                conteneur.un('resize', ajusterPuisVerifier);
            });
        }
    });
    Ext.EventManager.onWindowResize(ajusterPuisVerifier);
    panneau.on('destroy', function () {
        Ext.EventManager.removeResizeListener(ajusterPuisVerifier);
    });
    if (panneau.rendered) {
        ajusterPuisVerifier();
    }
};

/**
 * 5) ECRANS QUI SE RABATTENT SUR LA DROITE APRES UN REDIMENSIONNEMENT
 *
 * Symptome constate : l'ecran occupe bien toute la largeur, puis au premier geste
 * (ajouter un produit a une vente, lancer une recherche...) il se retracte et une bande de
 * fond apparait a droite. Rien n'est journalise : ni erreur JavaScript, ni incident au
 * Centre de Support.
 *
 * Cause, mesuree au banc et non supposee. Fenetre ouverte a 1536 puis agrandie a 1810 :
 *
 *     ouverture 1536 : panneau 1503 | corps 1503 | memoire de mise en page 1503
 *     agrandi   1810 : panneau 1777 | corps 1777 | memoire de mise en page 1503  <-- figee
 *     ajout produit  : panneau 1777 | corps 1503 | memoire de mise en page 1503  <-- reappliquee
 *
 * Quand la fenetre change de taille, le navigateur etire les elements (les largeurs sont en
 * pourcentage) et ExtJS rapporte bien la nouvelle largeur. Mais la taille que le moteur de
 * mise en page a MEMORISEE (lastBox) reste celle d'avant, a tous les etages : viewport,
 * panneau central, ecran. La premiere mise en page declenchee ensuite - n'importe quel geste
 * ordinaire - repart de cette memoire et repose l'ancienne largeur sur le corps du panneau.
 *
 * C'est different du blocage traite en section 4 : ici aucune exception n'est levee et
 * aucune mise en page n'est suspendue. Le moteur fonctionne, il travaille sur une taille
 * perimee. Le correctif de la section 4, qui ne se declenche que sur exception, ne pouvait
 * donc pas voir ce defaut : c'est pourquoi le Centre de Support n'avait rien capture.
 *
 * Pourquoi ExtJS ne se corrige pas seul : sa memoire n'est rafraichie que lorsqu'il calcule
 * lui-meme une taille. Ici c'est le navigateur qui a redimensionne, via les pourcentages CSS ;
 * ExtJS n'a rien calcule, donc rien memorise. Quatre remedes ont ete essayes au banc
 * (updateLayout sur le panneau, updateLayout isRoot sur le viewport, doLayout, appel differe) :
 * aucun ne rafraichit cette memoire, parce qu'ExtJS est convaincu que rien n'a change.
 * Seul le fait d'effacer la memoire perimee, puis de relancer une mise en page, retablit
 * l'affichage - c'est ce que fait la fonction ci-dessous.
 *
 * Elle n'efface QUE les memoires qui contredisent la taille reelle de l'element (ecart de
 * plus d'un pixel), pas toutes : un composant correctement mesure garde la sienne, et le
 * calcul reste incremental partout ailleurs.
 */
window.PrestigeAffichage.resynchroniserMiseEnPage = (function () {
    'use strict';

    var enAttente = null,
        DELAI = 120;

    /** Efface les memoires de mise en page qui ne correspondent plus a la realite. */
    function purgerMemoiresPerimees(composant, compte) {
        var reel, memoire;
        if (!composant || composant.isDestroyed || !composant.rendered) {
            return compte;
        }
        memoire = composant.lastBox;
        if (memoire) {
            try {
                reel = composant.el && composant.el.dom ? composant.el.dom.offsetWidth : null;
                if (reel !== null && typeof memoire.width === 'number' && Math.abs(reel - memoire.width) > 1) {
                    delete composant.lastBox;
                    if (composant.el) {
                        delete composant.el.lastBox;
                    }
                    compte += 1;
                }
            } catch (e) {
                // un composant en cours de destruction : on le laisse tranquille
            }
        }
        if (composant.items && composant.items.each) {
            composant.items.each(function (enfant) {
                compte = purgerMemoiresPerimees(enfant, compte);
            });
        }
        // les panneaux ont aussi des barres d'outils, qui ne sont pas dans items
        if (composant.dockedItems && composant.dockedItems.each) {
            composant.dockedItems.each(function (enfant) {
                compte = purgerMemoiresPerimees(enfant, compte);
            });
        }
        return compte;
    }

    /**
     * Une region repliee est-elle « flottante » (le volet de navigation glisse sur le contenu) ?
     *
     * Retour du 09/09 (point 3) : pendant ce glissement, ExtJS enveloppe le volet dans un element
     * temporaire place AVANT le panneau de contenu. Une mise en page complete a ce moment-la
     * remet le panneau de contenu a sa place dans le DOM, ce qui recharge l'iframe du tableau de
     * bord a chaque clic sur la barre de navigation. Et c'est justement ce que provoquait la
     * resynchronisation : le volet flottant n'a plus la largeur dont ExtJS se souvient, la purge
     * le prenait pour un ecran rabattu. On ne resynchronise donc jamais pendant un glissement.
     */
    function regionFlottante() {
        var panneaux, i;
        try {
            if (document.querySelector('[id*="-anim-wrap-for-"]')) {
                return true;
            }
            panneaux = Ext.ComponentQuery.query('panel');
            for (i = 0; i < panneaux.length; i++) {
                if (panneaux[i].floatedFromCollapse) {
                    return true;
                }
            }
        } catch (e) {
            // dans le doute, on ne resynchronise pas : rien ne casse, l'ecran reste tel quel
            return true;
        }
        return false;
    }

    function resynchroniser() {
        var viewport, purges;
        try {
            viewport = Ext.ComponentQuery.query('viewport')[0];
            if (!viewport || viewport.isDestroyed || !viewport.rendered) {
                return 0;
            }
            if (regionFlottante()) {
                return 0;
            }
            purges = purgerMemoiresPerimees(viewport, 0);
            if (purges > 0) {
                viewport.updateLayout({isRoot: true});
            }
            return purges;
        } catch (e) {
            // Un affichage qui ne se remet pas droit vaut mieux qu'une application qui tombe.
            try {
                if (window.console && console.warn) {
                    console.warn('[Prestige] resynchronisation de la mise en page impossible', e);
                }
            } catch (e2) {
            }
            return 0;
        }
    }

    /** Version groupee : un redimensionnement a la souris envoie des dizaines d'evenements. */
    function planifier() {
        if (enAttente) {
            clearTimeout(enAttente);
        }
        enAttente = setTimeout(function () {
            enAttente = null;
            resynchroniser();
        }, DELAI);
    }

    resynchroniser.planifier = planifier;
    resynchroniser.regionFlottante = regionFlottante;
    return resynchroniser;
}());

/*
 * =====================================================================================
 * 6) LA PAGE "SE REDUIT" ET NE SUIT PLUS LA FENETRE (bande blanche a droite)
 *
 * Symptome constate par l'officine, capture a l'appui : la page entiere se retracte, le
 * contenu garde une ancienne largeur et une large bande blanche apparait a droite. Plus
 * aucun redimensionnement n'est pris en compte, jusqu'au rechargement (F5). C'est le
 * defaut qui revenait "malgre toutes les corrections" des sections 4 et 5.
 *
 * Cause, reproduite et mesuree au banc, dans le source d'ExtJS 4.2 (Ext.util.Event.fire) :
 * tous les ecouteurs de redimensionnement de fenetre sont appeles dans une simple boucle,
 * SANS try/catch. Si l'un d'eux leve une exception, la boucle est abandonnee : les
 * ecouteurs suivants ne sont jamais appeles. Or l'ecouteur du viewport - celui qui donne
 * sa nouvelle taille a toute l'application - est le DERNIER de la liste :
 *
 *     1. masque de chargement   2. resynchronisation (section 5)
 *     3. ecran colle (section 3)   4. VIEWPORT  <-- le seul qui redimensionne la page
 *
 * Mesure, fenetre passee de 1200 a 1700 px avec un ecouteur fautif en tete de liste :
 *
 *     fenetre 1700 | viewport 1700 (etire par le CSS) | panneau de contenu 1167  <-- fige
 *
 * Soit 533 px de bande blanche, exactement la capture recue. Et le defaut est DEFINITIF :
 * Ext.EventManager.fireResize memorise la nouvelle taille (curWidth/curHeight) AVANT de
 * declencher les ecouteurs. La taille etant deja notee, aucun nouvel evenement ne sera
 * emis pour cette largeur ; il faut recharger la page. Le drapeau "firing" de l'evenement
 * reste lui aussi bloque a true.
 *
 * C'est different des sections 4 et 5 : le moteur de mise en page va bien, sa memoire est
 * juste - personne ne lui a simplement DIT que la fenetre avait change de taille. Aucun de
 * nos deux correctifs ne pouvait donc voir ce defaut. Pire : nos propres correctifs y
 * exposent, puisque chaque ecran colle (section 3) ajoute son ecouteur AVANT celui du
 * viewport ; une exception dans l'ajustement d'un seul ecran figeait toute l'application.
 *
 * Correctif : les ecouteurs de redimensionnement sont isoles les uns des autres. Chacun
 * est appele dans son propre try/catch ; celui qui echoue est journalise (console et
 * Centre de Support, avec sa pile d'appels) et les autres - le viewport en premier lieu -
 * recoivent tout de meme la nouvelle taille. Le drapeau "firing" est toujours remis a
 * plat. La semantique d'ExtJS est conservee : un ecouteur qui renvoie false interrompt
 * toujours la chaine, et l'ordre des appels ne change pas.
 *
 * Portee volontairement minuscule : la substitution porte sur le SEUL objet evenement du
 * redimensionnement de fenetre (Ext.EventManager.resizeEvent), pas sur Ext.util.Event.
 * Tout le reste du framework continue de fonctionner a l'identique.
 */
window.PrestigeAffichage.isolerEcouteursRedimensionnement = function () {
    'use strict';

    var EventManager = Ext.EventManager,
        evenement;

    if (!EventManager || !EventManager.onWindowResize) {
        return false;
    }
    // resizeEvent n'est cree qu'au premier abonnement : on s'assure qu'il existe.
    EventManager.onWindowResize(Ext.emptyFn);
    evenement = EventManager.resizeEvent;
    if (!evenement || evenement.fire.isolationPrestige) {
        return false;
    }

    function journaliser(erreur, ecouteur) {
        var origine = '';
        try {
            origine = String(ecouteur && ecouteur.fn ? ecouteur.fn : '').replace(/\s+/g, ' ').substring(0, 120);
        } catch (e) {
        }
        var message = 'LAYOUT: ecouteur de redimensionnement en erreur, ignore : '
                + (erreur && erreur.message ? erreur.message : String(erreur));
        try {
            if (window.console && console.error) {
                console.error('[Prestige] ' + message + ' - les autres ecouteurs ont bien ete appeles',
                        origine, erreur);
            }
        } catch (e) {
        }
        try {
            if (window.__prestigeSupport && window.__prestigeSupport.signaler) {
                window.__prestigeSupport.signaler({
                    type: 'JS',
                    niveau: 'ERROR',
                    module: 'FRONTEND',
                    messageCourt: ('Redimensionnement : ecouteur en erreur, ignore ('
                            + (erreur && erreur.message ? erreur.message : String(erreur))
                            + ')').substring(0, 500),
                    urlOuEcran: origine.substring(0, 255),
                    stack: erreur && erreur.stack ? String(erreur.stack).substring(0, 8000) : null
                });
            }
        } catch (e) {
        }
    }

    evenement.fire = function () {
        var me = this,
            // copie : un ecouteur peut se desabonner pendant l'appel (un ecran detruit)
            ecouteurs = me.listeners ? me.listeners.slice(0) : [],
            nombre = ecouteurs.length,
            args = arguments.length ? Array.prototype.slice.call(arguments, 0) : [],
            longueur = args.length,
            arret = false,
            i,
            ecouteur;

        if (me.suspended || nombre === 0) {
            return true;
        }
        me.firing = true;
        try {
            for (i = 0; i < nombre; i++) {
                ecouteur = ecouteurs[i];
                if (!ecouteur || !ecouteur.fireFn) {
                    continue;
                }
                if (ecouteur.o) {
                    args[longueur] = ecouteur.o;
                }
                try {
                    if (ecouteur.fireFn.apply(ecouteur.scope || me.observable, args) === false) {
                        arret = true;
                        break;
                    }
                } catch (erreur) {
                    journaliser(erreur, ecouteur);
                }
            }
        } finally {
            // Toujours remis a plat : laisse a true, il fait recopier la liste des ecouteurs
            // a chaque abonnement et desabonnement pour le reste de la session.
            me.firing = false;
        }
        return !arret;
    };
    evenement.fire.isolationPrestige = true;
    return true;
};

/*
 * Barre de defilement horizontale flottante (demande du 25/10, option 3) : posee sur toute grille qui deborde en
 * largeur (resources/js/barre-horizontale.js). Une grille a laisser avec la barre native se declare ici, par son xtype
 * ou celui d'un ecran qui la contient.
 */
window.PrestigeAffichage.DEFILEMENT_EXCLUS = [];

/*
 * Themes du menu de navigation (demande du 24/10) : le menu actuel reste le theme par defaut ; A, C et D se choisissent
 * par Options > Affichage du menu. Le code et le style sont dans resources/js/menu-prestige.js et
 * resources/css/menu-prestige.css ; ils lisent les memes entrees que le menu actuel (MENUS_MASQUES compris).
 */
window.PrestigeAffichage.THEMES_MENU = [
    {code: 'actuel', libelle: 'Menu actuel'},
    {code: 'A', libelle: 'A : rail d\'icônes et volet'},
    {code: 'C', libelle: 'C : arbre filtrable'},
    {code: 'D', libelle: 'D : rail et arbre'}
];

/**
 * Entrees de menu masquees (retour du 24/10, valide par l'utilisateur) : actives en base mais leur ecran n'existe plus
 * dans le code (« Impossible d'ouvrir ce menu (vue … introuvable) »). Masquees a l'affichage seulement : la base
 * (entrees, droits, roles) n'est pas modifiee ; retirer une ligne ici les fait revenir.
 */
window.PrestigeAffichage.MENUS_MASQUES = [
    'ventemanagerbis',                  // SERVICE CLIENT > Ventes sans n° de bon
    'vendeurcaissiermanager',           // SERVICE CLIENT > Vendeurs et caissiers
    'corbeillevente',                   // SERVICE CLIENT > Corbeille des ventes
    'statistiquefamillearticlemanager', // ANALYSE DE GESTION > Stats famille article
    /* journal du support du 03/11 (choix de l'utilisateur) : leur liste lit une JSP supprimee (404), l'ecran reste
       vide. Les reprendre en REST les ferait revenir. */
    'warehouseorder',                   // Transaction Commande
    'typesocietemanager',               // Gerer Type Societe
    'menumanager',                      // Menu
    'familleorder',                     // Proposition Commande
    'devisemanager'                     // Gestion des devises
];

/**
 * Menus remplaces par un nouveau menu (par leur ecran) : les anciens ne sont masques que si l'utilisateur a le nouveau,
 * pour que personne ne perde un acces (droit pas encore donne, migration pas encore passee).
 * Plan du 14/11, point 5 : « Ouverture / clôture de caisse » remplace « Ouverture de Caisse » et « Cloture de Caisse ».
 */
window.PrestigeAffichage.MENUS_REMPLACES = {
    'caisseouverturecloture': ['ouverturecaissemanger', 'caissemanger']
};

/** Retire de l'arbre du menu charge les entrees masquees (et un module qui n'aurait plus aucune entree). */
window.PrestigeAffichage.masquerMenus = function (racine) {
    var masques = window.PrestigeAffichage.MENUS_MASQUES.slice(), aRetirer = [], presents = {},
        remplaces = window.PrestigeAffichage.MENUS_REMPLACES || {};
    if (!racine || !racine.cascadeBy) {
        return 0;
    }
    racine.cascadeBy(function (n) {
        presents[n.get('id')] = true;
    });
    Ext.Object.each(remplaces, function (nouveau, anciens) {
        if (presents[nouveau]) {
            masques = masques.concat(anciens);
        }
    });
    racine.cascadeBy(function (n) {
        if (n !== racine && masques.indexOf(n.get('id')) >= 0) {
            aRetirer.push(n);
        }
    });
    Ext.each(aRetirer, function (n) {
        var parent = n.parentNode;
        n.remove();
        if (parent && parent !== racine && !parent.hasChildNodes()) {
            parent.remove();
        }
    });
    return aRetirer.length;
};

/**
 * Ecrans concernes, par leur xtype.
 *
 * La liste est ici, en un seul endroit, plutot que dispersee dans chaque fichier de vue :
 * ajouter un ecran a la presentation "collee" tient alors en une ligne, et on voit d'un coup
 * d'oeil lesquels sont concernes. App.onLoadNewComponent la consulte a l'ouverture d'un menu.
 */
window.PrestigeAffichage.ECRANS_COLLES = [
    // 13/12/2026 : menu « Fusion de produits » (GESTION DU STOCK, V9.2.4, droit P_FUSION_PRODUIT)
    'fusionproduits',
    // retour du 22/11 (lot 9) : menus « Liste des Reglements » (FACTURATION) et « Vente dépôt »
    'reglementmanager', 'ventedepot',
    // menu « Activité des équipes » (ANALYSE DE GESTION, demande du 13/10)
    'activiteequipes',
    // menu « BFR » (ANALYSE DE GESTION, plan du 19/11)
    'bfr',
    // menu « Reprise de l'historique » (ANALYSE DE GESTION, plan du 14/12, point 10 ; V8.6.5, droit P_SM_REPRISE_HISTORIQUE)
    'reprisehistorique',
    // menu « Tâches en attente » (GESTION DES COMMANDES, plan du 14/12, point 9)
    'tachesinternes',
    // menu « Liste Articles Désactivés » (suite du plan du 27/12, point 4)
    'familledisablemanager',
    // menu « Prix de vente non reportés » (GESTION DES COMMANDES, plan du 17/12, point 9 ; V8.8.3, droit P_SM_PRIX_NON_REPORTES)
    'prixnonreportes',
    // menu « Livré non facturé » (GESTION DES COMMANDES, 25/12 ; V9.0.8, droit P_SM_LIVRE_NON_FACTURE)
    'livrenonfacture',
    // menu « Emplacements/Depot » (GESTION DES TIERS-PAYANTS, plan du 31/12, point 1 ; droit P_SM_EMPLACEMENT)
    'emplacement',
    // menu « Chiffre d'affaire famille » (MENU PHARMACIEN, demande du 02/01 ; droit P_SM_STATISTIQUE_FAMILLE_DEUX)
    'statfamilleartveto',
    // menu « Journal des messages » (CAMPAGNES SMS / WHATSAPP, plan du 21/11, point 8.1)
    'journalmessages',
    // menu « Péremptions courtes » (GESTION DES COMMANDES, demande mobile 36 D12)
    'peremptionscourtes',
    // menu « Extranets grossistes » (GESTION DES COMMANDES, plan du 07/11)
    'extranetsgrossistes',
    // plan du 11/12, point 2 : menus « Laboratoires » et « Gammes » (GESTION DU STOCK)
    'laboratoireproduits', 'gammeproduits',
    // menu « Modèles de ticket » (PARAMETRAGES, demande du 02/11)
    'modelesticket',
    // menu « Paramètres FNE » (PARAMETRAGES, demande du 22/12 ; V9.0.2, droit P_SM_PARAMETRES_FNE)
    'parametresfne',
    // menu « Correspondance grossistes » (GESTION DES COMMANDES, étude du 08/11, lot 3)
    'correspondancesgrossistes',
    // menu « Pré-saisie des BL » (GESTION DES COMMANDES, plan avoir du 08/11, point 6)
    'presaisiebl',
    // retour du 14/12 : menu « Tableau de bord commande » (GESTION DES COMMANDES, plan du 11/12, point 1). Ouvert sans
    // taille (par le menu ou par la bulle de l'accueil), il prenait la hauteur de son seul en-tete et etait centre :
    // etroite bande au milieu de l'image de fond. Colle, il occupe la zone de contenu et defile dans son corps, comme
    // le tableau de bord de l'accueil (dashboard, hauteur ajustee). Le tableau de l'accueil n'est pas concerne.
    'tableaubordcommande',
    // retours du 05/10 (lot A)
    'facturesubrogatoire', 'modelfacture', 'modelfacturedynamique', 'factureenattenteedition',
    // lot B
    'promotionhistorymanager', 'promotionmanager', 'promotionsonglets', 'venteugs', 'balanceagee_detail', 'balanceagee', 'remisemanager', 'groupetierspayant',
    // lot C
    'reservemanager',
    // lot D
    'info_officine', 'grossistemanager', 'smsfournisseur', 'dcimanager', 'tvastat', 'menunotification', 'rolemanager',
    // plan du 29/11 (point 8) : conteneur « Gestion DCI » (liste + mise a jour des produits)
    'dcionglets',
    // plan du 03/12 (point 5) : menu « Grossiste », conteneur (liste + onglet « Mise à jour grossiste »)
    'grossisteonglets',
    'myaccountmanager',
    // facturation
    'facturemanager', 'facturesubrogatoireother', 'groupeInvoices', 'factureprovisoire',
    // plan du 14/11 (point 5) : menu « Ouverture / clôture de caisse » (SERVICE CLIENT)
    'caisseouverturecloture',
    // plan du 14/11 (point 2) : menu « En-tête des factures » (FACTURATION)
    'entetefacture',
    // plan du 14/11 (point 3) : conteneur de la liste des bons par organisme (bons + bordereaux / suivi)
    'bonsorganismeonglets',
    'recapOrganisme',
    // parametrage et administration
    'parametermanager', 'kobysky', 'zonegeographiquemanager', 'usermanager',
    // caisse
    'listecaissemanager', 'visualisercaissemanager', 'gestcaissemanager',
    'caisserecetterecap', 'cashmovements', 'balancesalecahs',
    // gardes (retour des tests du 09/09)
    'gardemanager', 'analysearticle',
    // articles
    'famillemanager', 'produitsxx', 'produitsonglets', 'articlevendumanager', 'articlevendurecapitulatif',
    'ugmanager', 'mouvementprixvente', 'produitscodegeo', 'rappelshabitude', 'whatsappcomptes', 'rhmanager', 'analysecommande',
    // commandes et approvisionnement
    'reservesuggestionsgrid', 'i_sugg_manager', 'suggerercdemanager',
    'i_order_manager', 'ordermanagerlist', 'commandesencours', 'controleachats', 'retoursfournisseur', 'rappelstraitement', 'gestioncaisseonglets',
    'bonlivraisonmanager', 'retourfrsmanager', 'retourfournisseurmanagerlist',
    'bonlivraisondetail', 'pointagebl', 'fideliteclients',
    // retours du 11/10 : nouveaux menus
    'avisclients', 'etiquetagepro', 'auditrapprochements', 'setvalorisation', 'campagnes', 'whatsappdiscussions',
    // demande du 22/12 : menu « Suivi des tickets RNE » (CENTRE DE SUPPORT, V9.0.1, API v1/rne)
    'suivirne',
    // retours du 25/10 (point 9) : ancien menu « Gestion étiquette »
    'etiquette',
    // retours du 25/10 (point 3) : Ticket Z, ecran ExtJS sans iframe
    'ticketzmanager',
    // stock
    'ajustementmanager', 'etatstock', 'inventaire', 'editinventaireManager',
    'monitoringproduct', 'suivientreevente', 'monitoringarticlecomplet',
    'detailsmanager', 'gestionsurstock', 'stockmort', 'saisieperime', 'saisieperimeonglets', 'margeonglets',
    'evolutionstock', 'famillestockcomparaisonmanager', 'peremptionquery',
    'articlemvtgrid',
    'depotextension',
    // tiers payants et clients ; menu « Litiges tiers payant » (audit 05, V7.2.31.61)
    'tierspayantmanager', 'clientmanager', 'analysetierspayant', 'litige',
    // analyses
    'abcmanager', 'vingtquatrevingt', 'margeproducts', 'feuilledematch',
    'evaluationventemoyenne', 'cazonegeomanager', 'analyseFrequentationOffManager',
    // ventes
    'ventemanager', 'venteannuler', 'venteavoirmanager', 'venteproduitannules',
    'suppressionsvente', 'delayed', 'tpventes', 'ordonnancier', 'suiviremise',
    // cahier du 24/11, point 2 : « Ventes en cours de saisie et saisies interrompues », « Journal des ventes en saisie »
    'ventesencourssaisie', 'journalsaisievente',
    // ticket monnaie, lot 4 (analyse du 02/12/2026) : menu « Tickets monnaie » (SERVICE CLIENT)
    'ticketsmonnaie',
    // demande du 05/12/2026 : menu « Contre-indications » (SERVICE CLIENT, regles dossier client x produits)
    'contreindications',
    // interactions en local (08/12/2026) : menu « Interactions » (SERVICE CLIENT, couples lus a la vente)
    'interactionsmedicaments',
    // vente par kit (05/12/2026) : menu « Kits » (GESTION DU STOCK), kits et etat des ventes par kit
    'kitsmanager',
    // menu « Rattrapage d'unités gratuites » (GESTION DU STOCK, 30/12 ; V9.2.3, droit P_SM_RATTRAPAGE_UG)
    'rattrapageug',
    // menu « Historique ordonnancier » (SERVICE CLIENT, retour du 05/11)
    'historiqueordonnancier',
    // retours des tests du 12/09 : ruptures PharmaML, cautions tiers payant
    'rupturepharma', 'cautiontierspayant',
    // service client
    'ventesrateesmanager', 'modelemessagemanager',
    // gestion des fichiers
    'ventesmodifieesmanager',
    // etats et tableaux de bord
    'etatscontrolemanager', 'etatannuel', 'achatgrossistemensuel',
    'tableauPhama', 'tableauPhamaCarnet', 'statistiqueTVA', 'recap',
    // divers
    'diffmanager','valorisationstock',
    // centre de support
    'supportcontact', 'supporttickets', 'supportdiagnostic',
    'supportsante', 'supportserveur', 'rapportscaisses', 'supporthistorique', 'supportmaintenance',
    // depots et carnets
    'tierpayantasdepot', 'reglementdepot',
    // ventes et caisse
    'cloturerventemanager', 'mvtcaissemanager',
    // journal
    // (factureprovisoire figure deja plus haut, dans le bloc « facturation »)
    'logfile',
    // menu « Synchronisations des terminaux » (MENU PHARMACIEN, 05/12/2026) : envois des files hors ligne
    'synchroterminaux',
    // pilotage et ordonnances (retour de l'officine du 19/09)
    'pilotage', 'ordonnanceclient',
    // Analyse posologie (Posos) : ajoute a la demande de l'officine du 22/09.
    'pososmanager',
    // preventes et devis (demande de l'officine du 30/09, style du menu Vente)
    'preenregistrementmanager', 'devismanager',
    // retours du 10/10 : liste des lots, statistiques des ruptures, activite par operateur
    'LotStockManager', 'RuptureStockManager', 'statActiviteOperateurManager',
    // demande du 02/11 : comparaison CA familles, statistiques des ventes, clients et tiers payants desactives
    'comparaisonChiffreAffaireManager', 'statistiqueventemanager', 'clientdesactive', 'tierspayantdesactive'
];

/**
 * Ecrans habilles au STYLE DU MENU VENTE (demande de l'officine du 30/09), par leur xtype.
 *
 * Meme principe que la liste ci-dessus : un xtype par ecran, et l'habillage se pose tout seul a l'ouverture
 * (habillerStyleVente). Il ne touche qu'a la presentation : aucun itemId, aucun gestionnaire, aucun store n'est
 * change, les controleurs lisent et ecoutent les memes composants qu'avant.
 */
/**
 * Retours du 07/10 : « tous les menus, sous-menus, pop-up, vues de creation, modification, suppression, messages
 * doivent passer au nouveau design ». Le theme s'applique donc a TOUS les ecrans, fenetres et boites de message, sauf
 * ceux qui ont deja leur propre dessin (liste ci-dessous). ECRANS_STYLE_VENTE reste la liste historique.
 */
window.PrestigeAffichage.THEME_PARTOUT = true;
/* retour du 22/11 (lot 9) : 'ventedepot' (liste des ventes depot, menu « Vente dépôt ») sort de cette liste et prend le
   theme (ECRANS_COLLES et ECRANS_STYLE_VENTE) ; l'ecran de saisie d'une vente depot (doventeendepot) garde son dessin */
window.PrestigeAffichage.ECRANS_DESSIN_PROPRE = ['doventemanager', 'ventemanager_new', 'doventeendepot',
    'tableaubord', 'dashboard', 'mainmenumanager', 'ordonnanceclient', 'menuvente',
    // decision du 19/11 : « Nouvelle proforma » au dessin de l'ecran de vente (vp-shell / vp-vente, DoDevis.js)
    'doDevis',
    // plan du 11/12, point 1 : menu « Tableau de bord commande » (GESTION DES COMMANDES, V8.5.6 ; dessin du tableau de
    // bord de l'accueil, droit P_CEC_TDB_COMMANDE)
    'tableaubordcommande'];

window.PrestigeAffichage.ECRANS_STYLE_VENTE = [
    // retours du 07/10
    'produitsxx', 'produitsonglets',
    // retour du 22/11 (lot 9) : menus « Liste des Reglements » et « Vente dépôt »
    'reglementmanager', 'ventedepot',
    // lot 1
    'preenregistrementmanager', 'devismanager',
    // lot 2 : ventes, ventes annulees, suppressions de vente, ordonnancier
    'ventemanager', 'venteannuler', 'suppressionsvente', 'ordonnancier',
    // cahier du 24/11, point 2 : ventes en saisie (suivi des postes, journal de preuve)
    'ventesencourssaisie', 'journalsaisievente',
    // ticket monnaie, lot 4 (analyse du 02/12/2026) : menu « Tickets monnaie » (SERVICE CLIENT)
    'ticketsmonnaie',
    // demande du 05/12/2026 : menu « Contre-indications » (SERVICE CLIENT, regles dossier client x produits)
    'contreindications',
    // interactions en local (08/12/2026) : menu « Interactions » (SERVICE CLIENT, couples lus a la vente)
    'interactionsmedicaments',
    // menu « Synchronisations des terminaux » (MENU PHARMACIEN, 05/12/2026)
    'synchroterminaux',
    // vente par kit (05/12/2026) : menu « Kits » (GESTION DU STOCK), kits et etat des ventes par kit
    'kitsmanager',
    // menu « Rattrapage d'unités gratuites » (GESTION DU STOCK, 30/12 ; V9.2.3, droit P_SM_RATTRAPAGE_UG)
    'rattrapageug',
    // menu « Historique ordonnancier » (retour du 05/11)
    'historiqueordonnancier',
    // lot 3 : Posos, articles vendus (recapitulatif), gestion de caisse, mouvements de caisse
    'pososmanager', 'articlevendurecapitulatif', 'gestcaissemanager', 'mvtcaissemanager',
    // lot 4 : facture subrogatoire, ventes ratees, mouchard des prix de vente
    'facturesubrogatoireother', 'ventesrateesmanager', 'mouvementprixvente', 'produitscodegeo', 'rappelshabitude', 'whatsappcomptes', 'rhmanager', 'analysecommande',
    // plan du 14/11 (point 3) : conteneur de la liste des bons par organisme
    'bonsorganismeonglets',
    // plan du 14/11 (point 5) : menu « Ouverture / clôture de caisse »
    'caisseouverturecloture',
    // plan du 14/11 (point 2) : menu « En-tête des factures »
    'entetefacture',
    // retours du 05/10, lot A : facturation et caisse
    'facturemanager', 'listecaissemanager', 'visualisercaissemanager', 'caisserecetterecap', 'facturesubrogatoire', 'delayed',
    'factureprovisoire', 'groupeInvoices', 'recapOrganisme', 'modelfacture', 'modelfacturedynamique', 'factureenattenteedition',
    // lot B : clients, tiers payants, promotions, remises
    'promotionhistorymanager', 'promotionmanager', 'promotionsonglets', 'venteugs', 'logfile', 'ventesmodifieesmanager', 'tierspayantmanager', 'clientmanager',
    'groupetierspayant', 'reglementdepot', 'balanceagee', 'balanceagee_detail', 'remisemanager', 'suiviremise', 'litige',
    // lot C : achats et stock
    'etatscontrolemanager', 'bonlivraisonmanager', 'i_order_manager', 'retourfrsmanager', 'detailsmanager', 'ajustementmanager',
    'inventaire', 'peremptionquery', 'monitoringarticlecomplet', 'etatstock', 'evaluationventemoyenne', 'reservemanager',
    'saisieperime', 'saisieperimeonglets', 'margeonglets', 'gestionsurstock', 'i_sugg_manager',
    // menu « Activité des équipes »
    'activiteequipes',
    // menu « BFR » (plan du 19/11)
    'bfr',
    // menu « Reprise de l'historique » (plan du 14/12, point 10)
    'reprisehistorique',
    // menu « Tâches en attente » (plan du 14/12, point 9)
    'tachesinternes',
    // menu « Liste Articles Désactivés » (suite du plan du 27/12, point 4)
    'familledisablemanager',
    // menu « Prix de vente non reportés » (plan du 17/12, point 9)
    'prixnonreportes',
    // menu « Livré non facturé » (GESTION DES COMMANDES, 25/12 ; V9.0.8, droit P_SM_LIVRE_NON_FACTURE)
    'livrenonfacture',
    // menu « Emplacements/Depot » (GESTION DES TIERS-PAYANTS, plan du 31/12, point 1 ; droit P_SM_EMPLACEMENT)
    'emplacement',
    // menu « Chiffre d'affaire famille » (MENU PHARMACIEN, demande du 02/01 ; droit P_SM_STATISTIQUE_FAMILLE_DEUX)
    'statfamilleartveto',
    // menu « Journal des messages » (plan du 21/11, point 8.1)
    'journalmessages',
    // menu « Extranets grossistes » (GESTION DES COMMANDES, plan du 07/11)
    'extranetsgrossistes',
    // menu « Péremptions courtes »
    'peremptionscourtes',
    // plan du 11/12, point 2 : menus « Laboratoires » et « Gammes » (GESTION DU STOCK)
    'laboratoireproduits', 'gammeproduits',
    // menu « Modèles de ticket »
    'modelesticket',
    // menu « Paramètres FNE » (PARAMETRAGES, demande du 22/12 ; V9.0.2, droit P_SM_PARAMETRES_FNE)
    'parametresfne',
    // menu « Correspondance grossistes »
    'correspondancesgrossistes',
    // menu « Pré-saisie des BL »
    'presaisiebl',
    // lot D : statistiques, parametres, administration
    'info_officine', 'parametermanager', 'grossistemanager', 'smsfournisseur', 'dcimanager', 'cazonegeomanager', 'analyseFrequentationOffManager', 'gardemanager',
    // plan du 29/11 (point 8) : conteneur « Gestion DCI »
    'dcionglets',
    // plan du 03/12 (point 5) : conteneur du menu « Grossiste » (onglet « Mise à jour grossiste »)
    'grossisteonglets',
    'tvastat', 'margeproducts', 'abcmanager', 'feuilledematch', 'recap', 'usermanager', 'rolemanager', 'myaccountmanager',
    'menunotification', 'evolutionstock', 'stockmort', 'articlemvtgrid',
    // retours du 09/10 (5) : pointage des BL et avoirs ; (6) fidelite clients
    'pointagebl', 'fideliteclients', 'avisclients', 'etiquetagepro', 'auditrapprochements', 'setvalorisation', 'campagnes', 'whatsappdiscussions',
    // demande du 22/12 : « Suivi des tickets RNE »
    'suivirne',
    // retours du 25/10 (point 9) : ancien menu « Gestion étiquette »
    'etiquette',
    // retours du 06/10 : contenu d'une suggestion
    'suggerercdemanager',
    // retours du 06/10 (4) : balance vente / caisse
    'balancesalecahs',
    // retours du 10/10 : liste des lots, statistiques des ruptures, activite par operateur
    'LotStockManager', 'RuptureStockManager', 'statActiviteOperateurManager',
    // demande du 02/11 : comparaison CA familles, statistiques des ventes, clients et tiers payants desactives
    'comparaisonChiffreAffaireManager', 'statistiqueventemanager', 'clientdesactive', 'tierspayantdesactive'
];
/**
 * FENETRES au nouveau style (retours du 06/10) : toute fenetre ouverte depuis l'un de ces ecrans (detail, modification,
 * creation, quantites, disponibilite...) prend l'habillage du theme a son premier affichage. Dessin seulement : memes
 * champs, memes identifiants, memes gestionnaires.
 */
window.PrestigeAffichage.ECRANS_FENETRES_THEME = [
    'famillemanager', 'articlevendurecapitulatif', 'i_sugg_manager', 'suggerercdemanager'
];
/**
 * Retour du 22/11 (lot 9) : ecrans dont la pagination numerotee garde le champ « Page [ ] sur N » pour aller
 * directement a une page (saisie d'inventaire, des centaines de pages).
 */
window.PrestigeAffichage.ECRANS_SAISIE_PAGE = ['editinventaireManager'];
/** Ecrans dont les cadres (fieldsets) prennent le dessin des sections du theme (retours du 06/10). */
window.PrestigeAffichage.ECRANS_SECTIONS = ['suggerercdemanager'];
/** Libelles des boutons de pied qui valident (bouton principal). */
window.PrestigeAffichage.BOUTON_PRINCIPAL = /^(enregistrer|valider|modifier|cr[ée]er|ajouter|ok|oui|commander|v[ée]rifier|appliquer|confirmer)/i;

/**
 * Habille une fenetre ExtJS ordinaire, AVANT son rendu : en-tete en degrade, corps clair, sections en cartes, et le
 * meme traitement que les ecrans pour ses tableaux, barres, onglets et icones d'action.
 */
window.PrestigeAffichage.habillerFenetre = function (fenetre) {
    'use strict';
    if (fenetre.fenThemeFait) {
        return;
    }
    fenetre.fenThemeFait = true;
    fenetre.addCls('fen-theme');
    window.PrestigeAffichage.habillerStyleVente(fenetre);
    // Pas de fond d'ecran ni de liste « theme-liste » sur la fenetre elle-meme : seulement sur son contenu.
    fenetre.removeCls('mv-panneau');
    Ext.each(fenetre.query('fieldset'), function (section) {
        section.addCls('fen-section');
    });
    Ext.each(fenetre.getDockedItems('toolbar[dock="bottom"]'), function (pied) {
        Ext.each(pied.query('button'), function (b) {
            b.addCls(window.PrestigeAffichage.BOUTON_PRINCIPAL.test(String(b.text || '')) ? 'fen-btn-principal' : 'fen-btn');
        });
    });
};

/** Ecran concerne actuellement affiche, s'il y en a un. */
window.PrestigeAffichage.ecranFenetresTheme = function () {
    'use strict';
    var trouve = null;
    Ext.each(window.PrestigeAffichage.ECRANS_FENETRES_THEME, function (xtype) {
        Ext.each(Ext.ComponentQuery.query(xtype), function (c) {
            if (!c.isDestroyed && c.rendered && c.isVisible(true)) {
                trouve = c;
                return false;
            }
        });
        return !trouve;
    });
    return trouve;
};

/**
 * Ecrans qui prennent seulement les COULEURS du menu Vente (fond clair, cadre gris-bleu), sans autre habillage :
 * leur presentation est deja au theme commun (ordonnances clients, demande du 30/09).
 */
window.PrestigeAffichage.ECRANS_FOND_VENTE = ['ordonnanceclient'];

/**
 * Icones d'action au trait du theme commun, reconnues par le nom de l'image d'origine. Une icone absente de
 * cette table garde son image.
 */
/**
 * Regles lues sur l'INFO-BULLE de l'icone, avant celles de l'image : une meme image sert a des actions differentes
 * (cog_edit = « Reinitialiser le mot de passe » chez les utilisateurs, retour du 05/10 : deux crayons identiques).
 */
window.PrestigeAffichage.ICONES_TRAIT_INFOBULLE = [
    [/mot de passe|password/i, 'act-motdepasse'],
    // plan du 06/11, point 9 (Ventes terminees) : meme imprimante pour le ticket et la facture, meme crayon pour la
    // vente et le client ; la facture et le client ont leur propre dessin
    [/^re-?imprimer la facture$/i, 'act-facture'],
    [/^modifier info client$/i, 'act-client'],
    // plan avoir du 08/11, point 8 (Gestion des inventaires) : les trois icones donnaient l'oeil (application_view_list
    // et paste_plain) ; choisies par l'infobulle, elles ne changent pas les autres ecrans qui utilisent ces images
    [/^effectuer une analyse simple$/i, 'act-analyse'],
    [/^ouvrir l'inventaire$/i, 'act-ouvrir'],
    [/^valorisation d'inventaire$/i, 'act-valorisation']
];

window.PrestigeAffichage.ICONES_TRAIT = [
    // engrenage + crayon : reglage, distinct du crayon « Modifier » (regle suivante)
    [/cog_edit/i, 'act-reglage'],
    // ajoutees le 05/10 ; « disable » avant « enable » (qu'il contient)
    [/chart/i, 'act-stat'],
    [/disable/i, 'act-desactiver'],
    [/enable/i, 'act-activer'],
    [/order_tracking|envoi|send/i, 'act-envoyer'],
    [/connect/i, 'act-tester'],
    [/upload|import/i, 'act-importer'],
    [/inventaire/i, 'act-inventaire'],
    [/\/add\.(png|gif)|ajout/i, 'act-ajouter'],
    [/page_white_edit|pencil|edit|modif/i, 'act-modifier'],
    // ticket modifie (imprimante verte) : garde sa couleur pour rester distinct du ticket ordinaire
    [/printergreen/i, 'act-imprimer-vert'],
    [/delete|trash|remove|cross|poubelle/i, 'act-supprimer'],
    [/printer|print|imprim/i, 'act-imprimer'],
    [/pdf/i, 'act-pdf'],
    [/excel|xls|csv/i, 'act-excel'],
    [/docx|word/i, 'act-word'],
    [/duplicate|copy|copie/i, 'act-dupliquer'],
    [/application_go|arrow|go\.png|transform/i, 'act-transformer'],
    [/folder_wrench|wrench|cog|config/i, 'act-reglage'],
    [/book\.png|valid|accept|tick|check|coches/i, 'act-valider'],
    // retours du 09/10 : factures (verrouillee, certification FNE)
    [/lock|verrou/i, 'act-verrou'],
    // retours du 29/10 : etats de reglement des factures, rendus par getClass (meme dessin que leur ancienne image :
    // delete.png, folder_go.png ; reglee ou payee : coche)
    [/\bunpaid\b/, 'act-supprimer'],
    [/\bnonregle\b/, 'act-transformer'],
    [/\b(paid|regle)\b/, 'act-valider'],
    [/certi/i, 'act-certifier'],
    [/download|telecharg/i, 'act-telecharger'],
    [/table_refresh|calendar/i, 'act-date'],
    [/detail|view|eye|loupe|search|zoom|information|info|grid\.png|paste_plain/i, 'act-voir'],
    [/cart|panier/i, 'act-ventes'],
    // en dernier : user_edit reste un « modifier » (regle plus haut)
    [/user|client/i, 'act-client']
];

/**
 * Habille un ecran au style du menu Vente, AVANT son rendu : fond clair, barres du haut arrondies, boutons
 * compacts (le bouton de creation en vert), tableau du theme commun, pagination numerotee, icones d'action au trait.
 *
 * @param {Ext.Component} ecran ecran qui vient d'etre cree
 */
window.PrestigeAffichage.habillerStyleVente = function (ecran) {
    'use strict';

    ecran.addCls('mv-panneau theme-liste');
    Ext.each(ecran.query('toolbar'), function (barre) {
        if (barre.isXType('pagingtoolbar')) {
            barre.addCls('theme-pagination');
            // Chargee a la demande (Ext.Loader) si aucun ecran ne l'a encore demandee. Ecrans ou l'on tape le numero
            // de page (retour du 22/11, lot 9) : le champ « Page [ ] sur N » reste a cote des numeros.
            Ext.create('testextjs.view.commun.PaginationNumerotee', {
                saisiePage: Ext.Array.some(window.PrestigeAffichage.ECRANS_SAISIE_PAGE || [], function (xtype) {
                    return ecran.isXType(xtype) || !!barre.up(xtype);
                })
            }).init(barre);
            return;
        }
        if (barre.dock !== 'top') {
            return;
        }
        barre.addCls('mv-barre');
        // Marges posees avant le rendu : la mise en page les compte (une marge CSS deborderait).
        if (barre.margin === undefined) {
            barre.margin = '10 10 8 10';
        }
        // Champs de date a largeur fixe : etires, ils repoussaient la recherche et les boutons.
        // (largeur MAXIMALE seulement : le champ garde sa souplesse et se resserre si la barre est pleine)
        Ext.each(barre.query('datefield'), function (champ) {
            if (champ.flex && !champ.maxWidth) {
                champ.maxWidth = (champ.hideLabel || !champ.fieldLabel ? 0 : (champ.labelWidth || 100) + 5) + 130;
            }
        });
        // Listes de choix (filtres) a largeur fixe elles aussi ; la recherche texte garde la place restante.
        Ext.each(barre.query('combobox'), function (champ) {
            if (champ.flex && !champ.maxWidth && !champ.isXType('datefield')) {
                champ.maxWidth = (champ.hideLabel || !champ.fieldLabel ? 0 : (champ.labelWidth || 100) + 5) + 240;
            }
        });
        Ext.each(barre.query('button'), function (b) {
            var texte = String(b.text || '');
            // Bouton deja au dessin du theme (puces « Par jour / Par mois », segments...) : laisse tel quel.
            if (/(^|\s)(ordo-|seg-|vc-|mv-)/.test(String(b.cls || ''))) {
                return;
            }
            b.addCls(/^(nouveau|nouvelle|ajouter|cr[ée]er)/i.test(texte) ? 'ordo-btn-primaire' : 'ordo-btn');
        });
        // Barre trop chargee (le dernier bouton sortait deja de l'ecran sur certains postes, ex. suggestions) : elle passe
        // en mode serre (boutons plus compacts), une seule fois, puis la mise en page est refaite. Dessin seulement.
        barre.on('afterlayout', function () {
            if (barre.hasCls('mv-barre-serree') || !barre.rendered || !barre.isVisible(true)) {
                return;
            }
            var droite = barre.getEl().getRight(), deborde = barre.items.getRange().some(function (i) {
                return i.rendered && i.isVisible() && i.getEl().getRight() > droite + 1;
            });
            if (deborde) {
                barre.addCls('mv-barre-serree');
                Ext.defer(function () {
                    if (!barre.isDestroyed) {
                        barre.updateLayout();
                    }
                }, 1);
            }
        });
    });
    // Onglets en boutons segmentes, l'actif en bleu fonce (meme dessin que l'historique des ordonnances).
    Ext.each(ecran.isXType('tabpanel') ? [ecran].concat(ecran.query('tabpanel')) : ecran.query('tabpanel'), function (onglets) {
        onglets.addCls('ordo-onglets');
    });
    // L'ecran peut etre lui-meme la grille (articles vendus, mouvements de caisse).
    Ext.each(ecran.isXType('gridpanel') ? [ecran].concat(ecran.query('gridpanel')) : ecran.query('gridpanel'), function (grille) {
        grille.addCls(grille === ecran ? 'theme-grille' : 'ordo-carte theme-grille');
        if (grille.ownerCt === ecran && grille.margin === undefined) {
            grille.margin = '0 10 10 10';
        }
        Ext.each(grille.query('actioncolumn'), function (col) {
            Ext.each(col.items || [], function (item) {
                var image = String(item.icon || '');
                var parInfoBulle = null;
                Ext.each(window.PrestigeAffichage.ICONES_TRAIT_INFOBULLE, function (regle) {
                    if ((image || (item.iconCls && !/act-ico/.test(item.iconCls))) && regle[0].test(String(item.tooltip || ''))) {
                        parInfoBulle = regle[1];
                        return false;
                    }
                });
                // Icone donnee par une classe CSS seule (ex. « detailclients », « edit ») : reconnue par les memes regles,
                // la classe d'origine (qui ne porte que l'image) est remplacee par le dessin au trait.
                if (!image && item.iconCls && !/act-ico/.test(item.iconCls) && !Ext.isFunction(item.getClass)) {
                    Ext.each(parInfoBulle ? [[/./, parInfoBulle]] : window.PrestigeAffichage.ICONES_TRAIT, function (regle) {
                        if (regle[0].test(item.iconCls)) {
                            item.iconCls = 'act-ico ' + regle[1];
                            return false;
                        }
                    });
                    return;
                }
                /*
                 * Retours du 09/10 : icone sans image ni classe fixe, dont la classe est rendue par getClass selon la
                 * ligne (factures : « lock », « printable », « excel », « word ») : la classe rendue est convertie au
                 * trait par les memes regles ; une icone masquee (x-hide-display) le reste.
                 */
                if (!image && !item.iconCls && Ext.isFunction(item.getClass) && !item.traitParClasse) {
                    var rendue = item.getClass;
                    item.traitParClasse = true;
                    item.getClass = function () {
                        var cls = rendue.apply(this, arguments) || '';
                        if (/x-hide-display/.test(cls) || /act-ico/.test(cls)) {
                            return cls;
                        }
                        var trait = parInfoBulle;
                        if (!trait) {
                            Ext.each(window.PrestigeAffichage.ICONES_TRAIT, function (regle) {
                                if (regle[0].test(cls)) {
                                    trait = regle[1];
                                    return false;
                                }
                            });
                        }
                        return trait ? 'act-ico ' + trait : cls;
                    };
                    return;
                }
                if (!image) {
                    return;
                }
                Ext.each(parInfoBulle ? [[/./, parInfoBulle]] : window.PrestigeAffichage.ICONES_TRAIT, function (regle) {
                    if (regle[0].test(image)) {
                        var trait = 'act-ico ' + regle[1];
                        if (Ext.isFunction(item.getClass)) {
                            // getClass remplace iconCls au rendu : on garde sa reponse (ex. x-hide-display pour
                            // masquer l'icone sur certaines lignes) et on y ajoute le dessin au trait.
                            var origine = item.getClass;
                            item.getClass = function () {
                                var cls = origine.apply(this, arguments);
                                return Ext.String.trim((cls || '') + ' ' + trait);
                            };
                        } else {
                            item.iconCls = Ext.String.trim((item.iconCls || '') + ' ' + trait);
                        }
                        item.icon = null;
                        return false;
                    }
                });
            });
        });
    });
};

/**
 * Applique la presentation "collee" a un ecran s'il figure dans la liste ci-dessus.
 *
 * Appele par App.onLoadNewComponent APRES la creation de l'ecran et AVANT son ajout au
 * panneau central : header:false doit etre pose avant le rendu.
 *
 * @param {Ext.Component} ecran ecran qui vient d'etre cree
 */
window.PrestigeAffichage.appliquerSiConcerne = function (ecran) {
    'use strict';

    if (!ecran || !ecran.isXType) {
        return;
    }
    var concerne = Ext.Array.some(window.PrestigeAffichage.ECRANS_COLLES, function (xtype) {
        return ecran.isXType(xtype);
    });
    if (concerne) {
        window.PrestigeAffichage.collerAuConteneur(ecran);
    }
    var styleVente = Ext.Array.some(window.PrestigeAffichage.ECRANS_STYLE_VENTE, function (xtype) {
        return ecran.isXType(xtype);
    }) || (window.PrestigeAffichage.THEME_PARTOUT && ecran.isXType('panel')
            && !Ext.Array.some(window.PrestigeAffichage.ECRANS_DESSIN_PROPRE, function (xtype) {
                return ecran.isXType(xtype);
            }));
    if (styleVente) {
        window.PrestigeAffichage.habillerStyleVente(ecran);
    }
    if (Ext.Array.some(window.PrestigeAffichage.ECRANS_SECTIONS, function (xtype) {
        return ecran.isXType(xtype);
    })) {
        Ext.each(ecran.query('fieldset'), function (section) {
            section.addCls('fen-section');
        });
    }
    if (Ext.Array.some(window.PrestigeAffichage.ECRANS_FOND_VENTE, function (xtype) {
        return ecran.isXType(xtype);
    })) {
        ecran.addCls('mv-panneau');
    }
    // Retours des tests du 12/09 (point 5) : sur un videoprojecteur, la resolution change en cours de
    // session sans que le navigateur envoie toujours un redimensionnement ; l'ecran suivant s'ouvrait
    // alors sur une mise en page memorisee trop etroite, laissant un vide a droite. On resynchronise
    // donc aussi a chaque ouverture de menu, une fois l'ecran en place.
    if (window.PrestigeAffichage.resynchroniserMiseEnPage) {
        window.PrestigeAffichage.resynchroniserMiseEnPage.planifier();
    }
};

Ext.onReady(function () {
    'use strict';

    corrigerInfobulles();
    corrigerBoitesDeMessage();
    corrigerLibellesSurDeuxLignes();

    /*
     * Retours du 07/10 (« troncage d'informations ») : un libelle de champ a gauche, plus large que la place prevue
     * (labelWidth), passait sur deux lignes et decalait la barre (« Filtrer par », « Type Tiers Payant »...). Au rendu,
     * si le texte du libelle ne tient pas, la place du libelle est agrandie de ce qui manque, et le champ d'autant
     * s'il a une largeur fixe : la zone de saisie garde sa taille. Une seule fois par champ ; libelles au-dessus,
     * caches ou vides : rien ne change.
     */
    function corrigerLibellesSurDeuxLignes() {
        if (!Ext.form || !Ext.form.field || !Ext.form.field.Base || Ext.form.field.Base.prototype.libellesCorriges) {
            return;
        }
        Ext.form.field.Base.prototype.libellesCorriges = true;
        /* enchainement sur la methode existante (heritee de Component) : pas de callParent, qui n'a pas de methode
           precedente sur cette classe */
        var proto = Ext.form.field.Base.prototype;
        proto.afterRender = Ext.Function.createSequence(proto.afterRender, function () {
            var champ = this;
            Ext.Function.defer(function () {
                ajusterLibelle(champ);
            }, 1);
        });
    }

    function ajusterLibelle(champ) {
        try {
            if (champ.isDestroyed || champ.libelleAjuste || !champ.labelEl || champ.hideLabel || !champ.fieldLabel
                    || champ.labelAlign === 'top' || !champ.labelWidth) {
                return;
            }
            var el = champ.labelEl, texte = el.dom.textContent || '';
            if (!texte.trim() || !el.dom.offsetWidth) {
                return;
            }
            champ.libelleAjuste = true;
            var largeur = Ext.util.TextMetrics.measure(el, texte).width + 6;
            var manque = Math.ceil(largeur - el.dom.clientWidth);
            if (manque <= 0 || manque > 160) {
                return;
            }
            champ.labelWidth += manque;
            var cellule = champ.labelCell || (el.parent ? el.parent('.x-field-label-cell') : null);
            if (cellule) {
                cellule.setStyle('width', (champ.labelWidth + (champ.labelPad || 5)) + 'px');
            }
            el.setStyle('width', champ.labelWidth + 'px');
            if (typeof champ.width === 'number') {
                champ.setWidth(champ.width + manque);
            } else {
                champ.updateLayout();
            }
        } catch (e) {
            /* jamais bloquant */
        }
    }

    rendreBarresLisibles();

    /*
     * Demande du 13/11 (captures « Ventes terminées », « Paramétrage général », « Campagnes » ; defaut ancien) : dans
     * les barres d'outils, dates, heures et listes etaient coupees (« 13/11/2C », « 00:( », « Selectic ») des que la
     * barre manquait de place, et le dernier element sortait parfois a droite. Regle generale, pour tous les ecrans et
     * toutes les tailles d'ecran ; aucune largeur propre a un ecran :
     *   1. un champ d'une barre ne descend jamais sous la largeur de son contenu : date ou heure entiere au format du
     *      champ, texte d'invite d'une liste ou d'une recherche (borne). Plancher (minWidth) si le champ est souple,
     *      largeur relevee s'il est fixe. Le plancher est ensuite verifie sur le champ affiche (police et marges
     *      reelles du theme) et releve si la valeur ne tient toujours pas ;
     *   2. si la barre deborde malgre tout, les champs de largeur fixe plus larges que leur contenu cedent ce qui
     *      manque, jusqu'a leur plancher ; ils reprennent leur largeur des que la place revient ;
     *   3. s'il manque encore de la place (tres petit ecran), la barre defile au lieu de couper : rien n'est cache.
     */
    function rendreBarresLisibles() {
        var proto = Ext.form.field.Base.prototype;
        if (proto.barresLisibles) {
            return;
        }
        proto.barresLisibles = true;
        proto.onAdded = Ext.Function.createSequence(proto.onAdded, function (conteneur) {
            try {
                if (conteneur && conteneur.isXType && conteneur.isXType('toolbar') && !conteneur.isXType('pagingtoolbar')) {
                    poserPlancher(this);
                    veillerBarre(conteneur);
                }
            } catch (e) {
                /* jamais bloquant */
            }
        });
    }

    var police = null;
    function largeurTexte(texte) {
        if (!police) {
            var essai = Ext.getBody().createChild({cls: 'x-toolbar mv-barre', style: 'position:absolute;left:-10000px;top:0;visibility:hidden',
                cn: [{tag: 'input', cls: 'x-form-field x-form-text'}]});
            var cs = window.getComputedStyle(essai.dom.firstChild);
            police = document.createElement('canvas').getContext('2d');
            police.font = cs.font || ((cs.fontSize || '13px') + ' ' + (cs.fontFamily || 'sans-serif'));
            police.marge = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
                    + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
            essai.remove();
        }
        return Math.ceil(police.measureText(String(texte || '')).width);
    }

    /** Largeur sous laquelle le champ ne se lit plus en entier (0 : champ non concerne). */
    function largeurLisible(champ) {
        var contenu, exemple = new Date(2026, 11, 28, 23, 58, 58);
        if (champ.isXType('timefield')) {
            contenu = largeurTexte(Ext.Date.format(exemple, champ.format || 'H:i'));
        } else if (champ.isXType('datefield')) {
            contenu = largeurTexte(Ext.Date.format(exemple, champ.format || 'd/m/Y'));
        } else if (champ.isXType('combobox')) {
            contenu = Ext.Number.constrain(largeurTexte(champ.emptyText), 70, 170);
        } else if (champ.isXType('textfield') && !champ.isXType('numberfield') && !champ.isXType('trigger')) {
            contenu = Ext.Number.constrain(largeurTexte(champ.emptyText), 60, 140);
        } else {
            return 0;
        }
        var declencheurs = champ.isXType('trigger') && !champ.hideTrigger ? (champ.trigger2Cls ? 2 : 1) : 0;
        var libelle = champ.fieldLabel && !champ.hideLabel && champ.labelAlign !== 'top'
                ? (champ.labelWidth || 100) + (champ.labelPad === undefined ? 5 : champ.labelPad) : 0;
        return Math.ceil(contenu + police.marge + 6 + declencheurs * 22 + libelle);
    }

    function poserPlancher(champ, plancher) {
        plancher = Math.max(plancher || 0, largeurLisible(champ));
        if (!plancher) {
            return;
        }
        champ.plancherLisible = plancher;
        if (typeof champ.width === 'number') {
            champ.largeurPrevue = Math.max(champ.largeurPrevue || champ.width, plancher);
            if (champ.width < plancher) {
                champ.width = plancher;
            }
        } else {
            champ.minWidth = Math.max(champ.minWidth || 0, plancher);
        }
        if (champ.maxWidth && champ.maxWidth < plancher) {
            champ.maxWidth = plancher;
        }
    }

    var barresVeillees = [];
    Ext.EventManager.onWindowResize(function () {
        Ext.each(barresVeillees, function (x) {
            if (!x.barre.isDestroyed && x.barre.rendered && x.barre.isVisible(true)) {
                x.tache.delay(120);
            }
        });
    });

    function veillerBarre(barre) {
        if (barre.veilleLisible) {
            return;
        }
        barre.veilleLisible = true;
        /*
         * 14/11 (« Gestion depots extensions » a 1024 px) : mesuree PENDANT la mise en page, une barre de grille
         * pouvait encore avoir ses anciennes positions ; rien n'etait ajuste. Le controle passe maintenant juste APRES
         * la mise en page (une fois par serie de mises en page rapprochees), et en relance une si une largeur change.
         */
        var tache = new Ext.util.DelayedTask(function () {
            if (barre.isDestroyed) {
                return;
            }
            try {
                var maintenant = Date.now();
                if (!barre.serieLisible || maintenant - barre.serieLisible.debut > 1000) {
                    barre.serieLisible = {debut: maintenant, n: 0};
                }
                /*
                 * garde-fou : au plus 8 ajustements par seconde (une barre qui hesiterait ne boucle pas). Les etapes
                 * (ceder, puis faire defiler) s'enchainent dans le meme passage : une barre que la page elargit ou
                 * retrecit sans mise en page ExtJS ne rappellerait pas la tache entre deux etapes.
                 */
                while (barre.serieLisible.n < 8 && ajusterBarre(barre)) {
                    barre.serieLisible.n++;
                    barre.updateLayout();
                }
            } catch (e) {
                /* jamais bloquant */
            }
        });
        barre.on('afterlayout', function () {
            tache.delay(30);
        });
        /*
         * une barre dont la largeur suit la page sans nouvelle mise en page ExtJS (« Gestion depots extensions ») n'emet
         * pas 'afterlayout' quand la fenetre change de taille : elle est aussi controlee a chaque redimensionnement
         */
        barresVeillees.push({barre: barre, tache: tache});
        barre.on('destroy', function () {
            tache.cancel();
            barresVeillees = Ext.Array.filter(barresVeillees, function (x) {
                return x.barre !== barre;
            });
        });
    }

    /** @return {Boolean} vrai si une largeur a change (nouvelle mise en page a faire) */
    function ajusterBarre(barre) {
        var cadre = barre.layout && barre.layout.innerCt;
        if (barre.isDestroyed || !barre.rendered || !cadre || !barre.isVisible() || !cadre.dom.clientWidth) {
            return false;
        }
        var champs = Ext.Array.filter(barre.items.items, function (x) {
            return x.plancherLisible && x.rendered && x.isVisible();
        });
        var change = false;
        /* 1. plancher verifie sur le champ affiche : la valeur (date, heure) doit tenir en entier */
        Ext.each(champs, function (champ) {
            var saisie = champ.inputEl && champ.inputEl.dom;
            if (saisie && saisie.value && (champ.isXType('datefield') || champ.isXType('timefield'))
                    && saisie.scrollWidth > saisie.clientWidth + 1 && (champ.relevesLisibles || 0) < 2) {
                champ.relevesLisibles = (champ.relevesLisibles || 0) + 1;
                poserPlancher(champ, champ.plancherLisible + saisie.scrollWidth - saisie.clientWidth + 2);
                change = true;
            }
        });
        if (change) {
            return true;
        }
        /* 2. debord : les champs fixes cedent jusqu'a leur plancher ; place revenue : ils reprennent leur largeur */
        var droite = cadre.dom.getBoundingClientRect().right, fin = droite;
        Ext.each(barre.items.items, function (x) {
            if (x.rendered && x.isVisible() && x.el) {
                fin = Math.max(fin, x.el.dom.getBoundingClientRect().right);
            }
        });
        var debord = Math.ceil(fin - droite), libre = debord <= 1 ? Math.floor(placeLibre(barre)) : 0;
        Ext.each(champs, function (champ) {
            if (!champ.largeurPrevue || typeof champ.width !== 'number') {
                return;
            }
            if (debord > 1 && champ.width > champ.plancherLisible) {
                var cede = Math.min(champ.width - champ.plancherLisible, debord);
                champ.width -= cede;
                debord -= cede;
                change = true;
            } else if (libre > 1 && champ.width < champ.largeurPrevue) {
                var repris = Math.min(champ.largeurPrevue - champ.width, libre);
                champ.width += repris;
                libre -= repris;
                change = true;
            }
        });
        /*
         * 2 bis (16/11, « Factures » a 1366 px) : ExtJS repartit la place des champs extensibles (flex) avec des
         * largeurs de boutons arrondies, alors que les boutons mesurent quelques fractions de pixel de plus : la barre
         * debordait de 1 a 2 px et coupait son dernier bouton. Un champ extensible plus large que son plancher cede
         * ce debord (largeur maximale posee ici) ; quand la place revient, cette largeur maximale remonte d'autant,
         * seulement si c'est elle qui retient le champ.
         */
        Ext.each(champs, function (champ) {
            if (!champ.flex || champ.largeurPrevue || !champ.el) {
                return;
            }
            var actuelle = champ.el.getWidth();
            if (debord > 1 && actuelle - debord >= champ.plancherLisible) {
                champ.maxWidth = actuelle - debord;
                champ.maxLisiblePose = true;
                debord = 0;
                change = true;
            } else if (libre > 1 && champ.maxLisiblePose && actuelle >= champ.maxWidth - 1) {
                champ.maxWidth += libre;
                libre = 0;
                change = true;
            }
        });
        if (change) {
            return true;
        }
        /* 3. toujours trop large : la barre defile, aucun element n'est coupe */
        var defile = debord > 1 ? 'auto' : '';
        if (cadre.dom.style.overflowX !== defile) {
            /* « important » : une regle du theme force overflow:visible !important sur certaines barres (14/11, depots) */
            if (defile) {
                cadre.dom.style.setProperty('overflow-x', defile, 'important');
            } else {
                cadre.dom.style.removeProperty('overflow-x');
            }
        }
        return false;
    }

    /** Place reellement libre dans la barre : celle d'un remplissage (->) s'il y en a un, sinon a droite du dernier element. */
    function placeLibre(barre) {
        var cadre = barre.layout.innerCt.dom.getBoundingClientRect(), bord = cadre.left, remplissage = 0, avecRemplissage = false;
        Ext.each(barre.items.items, function (x) {
            if (!x.rendered || !x.isVisible() || !x.el) {
                return;
            }
            if (x.isXType('tbfill')) {
                avecRemplissage = true;
                remplissage += x.el.getWidth();
            } else {
                bord = Math.max(bord, x.el.dom.getBoundingClientRect().right);
            }
        });
        return avecRemplissage ? remplissage : cadre.right - bord;
    }

    /* pour les tests : relance l'ajustement d'une barre et rend vrai si une largeur a change */
    window.PrestigeAffichage.ajusterBarre = function (barre) {
        return ajusterBarre(barre);
    };

    window.PrestigeAffichage.largeurLisible = function (champ) {
        return largeurLisible(champ);
    };

    // ---------------------------------------------------------------------------------
    // 6) un ecouteur de redimensionnement fautif ne doit plus empecher le viewport de
    //    suivre la fenetre (cf. l'explication detaillee plus haut). Pose AVANT nos
    //    propres abonnements ci-dessous, pour qu'ils soient deja isoles.
    // ---------------------------------------------------------------------------------
    window.PrestigeAffichage.isolerEcouteursRedimensionnement();

    // Retours du 06/10 : fenetres ouvertes depuis les ecrans de ECRANS_FENETRES_THEME au nouveau style. Les boites de
    // message et les fenetres deja dessinees (vc-, ouv-caisse, ordo-fenetre) gardent leur dessin. Une erreur ici ne
    // doit jamais empecher la fenetre de s'ouvrir.
    var beforeRenderOrigine = Ext.window.Window.prototype.beforeRender;
    Ext.window.Window.prototype.beforeRender = function () {
            try {
                var cls = String(this.cls || '') + ' ' + String(this.baseCls || '') + ' ' + String(this.ui || '');
                if (!this.isXType('messagebox') && !/vc-fenetre|ouv-caisse|ordo-fenetre|mb-theme|fen-theme|dispo-choix/.test(cls)
                        && (window.PrestigeAffichage.THEME_PARTOUT || window.PrestigeAffichage.ecranFenetresTheme())) {
                    window.PrestigeAffichage.habillerFenetre(this);
                }
            } catch (e) {
                if (window.console && console.error) {
                    console.error('habillerFenetre', e);
                }
            }
            return beforeRenderOrigine.apply(this, arguments);
    };

    // ---------------------------------------------------------------------------------
    // 5) rabat apres redimensionnement (cf. l'explication detaillee plus haut)
    //
    // Le redimensionnement est le seul moment ou la memoire de mise en page peut se
    // desynchroniser de la realite : c'est la que le navigateur etire les elements sans
    // qu'ExtJS calcule quoi que ce soit. On resynchronise donc a ce moment-la, avant que
    // le premier geste de l'utilisateur ne fasse ressortir l'ancienne taille.
    // ---------------------------------------------------------------------------------
    Ext.EventManager.onWindowResize(window.PrestigeAffichage.resynchroniserMiseEnPage.planifier);

    // ---------------------------------------------------------------------------------
    // 1) info-bulles
    // ---------------------------------------------------------------------------------
    function corrigerInfobulles() {
        if (!Ext.tip || !Ext.tip.QuickTipManager) {
            return;
        }
        // init() est idempotent : s'il a deja ete appele (Ext.app.Application le fait
        // via enableQuickTips), il ne recree pas l'info-bulle.
        Ext.tip.QuickTipManager.init();

        var infobulle = Ext.tip.QuickTipManager.getQuickTip();
        if (!infobulle || infobulle.correctifTexteTronque) {
            return;
        }
        infobulle.correctifTexteTronque = true;
        /* retours du 07/10 : bulles au nouveau design (bleu) et assez longtemps visibles pour etre lues (15 s au lieu
           de 5 ; elles restent aussi tant que la souris est dessus) ; elles apparaissent un peu plus vite */
        infobulle.dismissDelay = 15000;
        infobulle.showDelay = 350;
        infobulle.showAt = Ext.Function.createInterceptor(infobulle.showAt, function () {
            var propre = this.activeTarget && this.activeTarget.cls;
            this[propre ? 'removeCls' : 'addCls']('bulle-theme');
        });

        infobulle.showAt = Ext.Function.createSequence(infobulle.showAt, function () {
            var tip = this;
            // L'ajustement est repousse d'un tour de boucle : au tout premier
            // affichage, ExtJS vient de rendre l'info-bulle et sa mise en page n'est
            // appliquee qu'ensuite. Mesurer immediatement donnerait les dimensions de
            // l'etat intermediaire, et le correctif ne prendrait pas.
            // setWidth/setHeight rappellent la mise en page, jamais showAt : pas de
            // recursion possible. Le garde-fou couvre une eventuelle surcharge tierce.
            if (tip.ajustementEnCours) {
                return;
            }
            tip.ajustementEnCours = true;
            Ext.Function.defer(function () {
                try {
                    ajuster(tip);
                } finally {
                    tip.ajustementEnCours = false;
                }
            }, 1);
        });
    }

    // ---------------------------------------------------------------------------------
    // 2) boites de message
    // ---------------------------------------------------------------------------------
    function corrigerBoitesDeMessage() {
        var boite = Ext.MessageBox;
        if (!boite || !boite.on || boite.correctifTexteTronque) {
            return;
        }
        boite.correctifTexteTronque = true;
        /* Ecran de vente (demande du 05/10) : les boites ouvertes pendant la vente (attente, impression du ticket,
           caisse fermee...) prennent le dessin du theme. Seule une classe est posee : memes boutons, meme focus,
           memes touches. */
        boite.on('beforeshow', function () {
            /* retours du 07/10 : toutes les boites de message au nouveau design (avant : seulement pendant la vente) */
            var vente = window.PrestigeAffichage.THEME_PARTOUT || Ext.Array.some(Ext.ComponentQuery.query('doventemanager'), function (c) {
                return c.isVisible(true);
            });
            this[vente ? 'addCls' : 'removeCls']('mb-theme');
            // Oui / OK en bouton principal (les boutons caches restent dans la barre : pas de :first-child).
            Ext.Object.each(this.msgButtons || {}, function (nom, b) {
                if (b && b.addCls) {
                    b[vente && (nom === 'yes' || nom === 'ok') ? 'addCls' : 'removeCls']('mb-principal');
                }
            });
        });
        boite.on('show', function () {
            var fenetre = this;
            // meme raison que pour les info-bulles : la mise en page n'est pas encore
            // appliquee au moment ou l'evenement est emis
            Ext.Function.defer(function () {
                agrandirSiTexteMasque(fenetre);
            }, 1);
            /* retours du 07/10 : texte encore coupe sur certains postes (« Voulez-vous generer le fichier CSV ? »
               cache) : la police du poste finit de se charger APRES la mesure et le texte passe sur une ligne de
               plus. On remesure un peu plus tard et quand les polices sont pretes. */
            Ext.each([150, 500], function (ms) {
                Ext.Function.defer(function () {
                    agrandirSiTexteMasque(fenetre);
                }, ms);
            });
            if (document.fonts && document.fonts.ready) {
                document.fonts.ready.then(function () {
                    agrandirSiTexteMasque(fenetre);
                });
            }
        });
    }

    function agrandirSiTexteMasque(fenetre) {
        var manque = 0,
            elements = [],
            corps = fenetre.body && fenetre.body.dom;

        if (!fenetre.isVisible() || !corps) {
            return;
        }
        elements.push(corps);
        // .x-box-inner : conteneur de la mise en page en boite, hauteur en dur et
        // overflow:hidden, c'est lui qui coupe reellement le texte
        Ext.Array.each(corps.querySelectorAll('.x-box-inner, .x-container, .x-component, .x-form-display-field, .x-window-text'), function (n) {
            var o = getComputedStyle(n).overflowY;
            if (o === 'hidden' || o === 'auto' || o === 'scroll') {
                elements.push(n);
            }
        });
        if (fenetre.msg && fenetre.msg.el) {
            elements.push(fenetre.msg.el.dom);
        }
        Ext.Array.each(elements, function (n) {
            manque = Math.max(manque, n.scrollHeight - n.clientHeight);
        });
        if (manque > 1) {
            fenetre.setHeight(fenetre.getHeight() + manque + 2);
            fenetre.center();
        }
    }

    function contenuMasque(corps) {
        return corps.scrollHeight > corps.clientHeight + 1
                || corps.scrollWidth > corps.clientWidth + 1;
    }

    function ajuster(tip) {
        var corps = tip.body && tip.body.dom,
            redimensionnee = false,
            largeurImposee,
            cadre,
            naturelle,
            manque;

        if (!corps || !tip.isVisible()) {
            return;
        }
        // ExtJS recalcule la largeur a chaque affichage (setWidth dans showAt) mais
        // pas la hauteur : une hauteur forcee par un passage precedent resterait
        // collee a l'info-bulle suivante. On la libere avant de mesurer.
        if (tip.hauteurForcee) {
            tip.hauteurForcee = false;
            tip.setHeight(null);
        }
        if (!contenuMasque(corps)) {
            return;
        }

        largeurImposee = tip.activeTarget && tip.activeTarget.width;
        if (!largeurImposee) {
            // largeur du texte s'il tenait sur une seule ligne
            corps.style.whiteSpace = 'nowrap';
            naturelle = corps.scrollWidth;
            corps.style.whiteSpace = '';
            cadre = tip.getWidth() - corps.clientWidth;
            // +2 px : marge de securite contre l'arrondi qui a cause le probleme
            if (naturelle + cadre + 2 <= tip.maxWidth) {
                tip.setWidth(naturelle + cadre + 2);
                redimensionnee = true;
            }
        }

        // texte volontairement long : il reste sur plusieurs lignes, on lui donne
        // la hauteur necessaire pour que toutes soient visibles
        manque = corps.scrollHeight - corps.clientHeight;
        if (manque > 1) {
            tip.setHeight(tip.getHeight() + manque);
            tip.hauteurForcee = true;
            redimensionnee = true;
        }

        if (redimensionnee && (tip.constrainPosition || tip.constrain)) {
            tip.doConstrain();
        }
    }
});

/**
 * Retours du 10/10 : choix du nombre de lignes par page (25 / 50 / 100 par defaut), a placer dans une barre de
 * pagination : items: [PrestigeAffichage.choixLignes(store)]. Le choix recharge la premiere page.
 */
window.PrestigeAffichage.choixLignes = function (store, valeurs) {
    'use strict';
    valeurs = valeurs || [25, 50, 100];
    return {
        xtype: 'combo', itemId: 'choixLignes', width: 118, labelWidth: 42, fieldLabel: 'Lignes', editable: false,
        queryMode: 'local', forceSelection: true, value: store.pageSize, displayField: 'n', valueField: 'n',
        store: Ext.create('Ext.data.Store', {fields: [{name: 'n', type: 'int'}], data: Ext.Array.map(valeurs, function (n) {
                return {n: n};
            })}),
        listeners: {
            select: function (c) {
                store.pageSize = c.getValue();
                store.loadPage(1);
            }
        }
    };
};

/*
 * Retours du 10/10 (journal) : nom du poste, saisi une fois sur le poste (Fichier journal › « Ce poste ») et memorise
 * par le navigateur ; il part avec chaque requete (en-tete X-Poste) et figure dans le journal. Sans nom saisi, le
 * serveur reprend le nom reseau du poste.
 */
/*
 * Retour du 25/10 : reference de vente lue par une douchette dont la disposition du clavier ne correspond pas a celle
 * du poste. Le ticket de prevente de l'application mobile porte « 261025_00145 » ; le « _ » arrive par exemple comme
 * « ) » ou « ° ». Une reference AAMMJJ + separateur + 5 chiffres reprend son « _ » ; un identifiant de vente (UUID)
 * reprend ses tirets. Toute autre saisie est rendue telle quelle.
 */
window.PrestigeReferenceVente = {
    normaliser: function (valeur) {
        'use strict';
        var v = String(valeur || '').trim(), m = /^(\d{6})[^0-9A-Za-z](\d{5})$/.exec(v);
        if (m) {
            return m[1] + '_' + m[2];
        }
        /* demande du 28/10 (point 4) : separateur perdu par la douchette (« 26102800005 ») : 6 chiffres d'une date
           valide puis 5 chiffres -> reference AAMMJJ_NNNNN ; tout autre nombre est rendu tel quel */
        m = /^(\d{6})(\d{5})$/.exec(v);
        if (m && this.dateValide(m[1])) {
            return m[1] + '_' + m[2];
        }
        m = /^([0-9a-f]{8})[^0-9a-f]([0-9a-f]{4})[^0-9a-f]([0-9a-f]{4})[^0-9a-f]([0-9a-f]{4})[^0-9a-f]([0-9a-f]{12})$/i.exec(v);
        return m ? [m[1], m[2], m[3], m[4], m[5]].join('-') : v;
    },
    /* AAMMJJ : vraie date */
    dateValide: function (aammjj) {
        'use strict';
        var a = 2000 + parseInt(aammjj.substr(0, 2), 10), mo = parseInt(aammjj.substr(2, 2), 10), j = parseInt(aammjj.substr(4, 2), 10);
        var d = new Date(a, mo - 1, j);
        return d.getFullYear() === a && d.getMonth() === mo - 1 && d.getDate() === j;
    },
    /* demande du 28/10 : a la caisse, « 5 » cherche la prevente du jour n° 5 (AAMMJJ_00005) ; 1 a 5 chiffres seulement */
    completerNumeroDuJour: function (valeur, maintenant) {
        'use strict';
        var v = String(valeur || '').trim();
        if (!/^\d{1,5}$/.test(v)) {
            return v;
        }
        var d = maintenant || new Date(), z = function (n) {
            return (n < 10 ? '0' : '') + n;
        };
        return z(d.getFullYear() % 100) + z(d.getMonth() + 1) + z(d.getDate()) + '_' + ('00000' + v).slice(-5);
    },
    /* demande du 28/10 : ce texte est-il un ticket de vente scanne (reference, avec ou sans separateur, ou identifiant
       du QR de prevente) ? */
    estScan: function (valeur) {
        'use strict';
        var v = this.normaliser(valeur);
        return /^\d{6}_\d{5}$/.test(v) && this.dateValide(v.substr(0, 6))
                || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
    }
};

/*
 * Demande du 28/10 : sur l'ecran de vente, le scan d'un ticket de vente (reference ou QR de prevente) lance la
 * recherche de la prevente meme si le curseur n'est pas dans la zone « N° ticket / scan ». Une douchette tape tres vite
 * (moins de 50 ms entre deux caracteres) et finit par Entree ; une saisie a la main n'est jamais prise pour un scan. Si
 * le scan est tombe dans un autre champ (produit...), ce champ retrouve sa valeur d'avant et son Entree est absorbee.
 * Un code produit (CIP, EAN) n'a pas la forme d'un ticket : il suit son chemin habituel.
 */
window.PrestigeScanVente = {
    DELAI: 50,
    /* Retour du 05/12 : longueur minimale d'une rafale de douchette prise pour un code article (CIP 7, EAN 13...) */
    LONGUEUR_ARTICLE: 6,
    /*
     * Retour du 05/12 : le curseur est « perdu » s'il n'est dans aucun element (fond de la page) et qu'aucune fenetre
     * (boite de message, fenetre ExtJS, voile modal, choix « quitter la vente ») n'est ouverte : dans ces cas, Entree
     * appartient a la fenetre.
     */
    curseurPerdu: function () {
        'use strict';
        var a = document.activeElement;
        if (a && a !== document.body && a !== document.documentElement) {
            return false;
        }
        if (window.Ext && Ext.ComponentQuery.query('window{isVisible()}').length > 0) {
            return false;
        }
        var voiles = document.querySelectorAll('.x-mask, #psv-choix-attente');
        for (var i = 0; i < voiles.length; i++) {
            if (voiles[i].offsetWidth > 0 && voiles[i].offsetHeight > 0 && getComputedStyle(voiles[i]).visibility !== 'hidden') {
                return false;
            }
        }
        return true;
    },
    installer: function (vue) {
        'use strict';
        var rafale = '', dernier = 0, cible = null, valeurAvant = null, repetition = false;
        var handler = function (e) {
            if (!vue || vue.destroyed || !vue.isVisible(true)) {
                return;
            }
            var champ = vue.down('#preventeSearchField'), saisie = champ && champ.inputEl ? champ.inputEl.dom : null;
            var maintenant = Date.now();
            if (e.key === 'Enter') {
                /* Retour du 05/12 : Entree tenue apres un retour du curseur : les repetitions sont avalees jusqu'au
                 * relachement (sinon elles tombent dans « Produit » vide et demandent le net) */
                if (repetition && e.repeat) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                var texte = rafale, rapide = texte.length >= 11 && maintenant - dernier < 200;
                var douchette = texte.length >= this.LONGUEUR_ARTICLE && maintenant - dernier < 200;
                rafale = '';
                if (!rapide || !window.PrestigeReferenceVente.estScan(texte) || document.activeElement === saisie) {
                    /* pas un ticket de vente : si le curseur est perdu, Entree le ramene dans « Produit » ; une rafale
                     * de douchette arrivee dans le vide y est reprise comme un scan dans « Produit » */
                    if (!e.repeat && this.curseurPerdu()) {
                        e.preventDefault();
                        e.stopPropagation();
                        repetition = true;
                        vue.fireEvent('curseurperdu', vue, douchette ? texte : null);
                    }
                    return;
                }
                e.preventDefault();
                e.stopPropagation();
                if (cible && cible !== saisie && valeurAvant !== null && 'value' in cible) {
                    cible.value = valeurAvant;
                }
                champ.fireEvent('scanvente', champ, texte);
                return;
            }
            if (e.key && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
                if (!rafale || maintenant - dernier > this.DELAI) {
                    rafale = '';
                    cible = document.activeElement;
                    valeurAvant = cible && 'value' in cible ? cible.value : null;
                }
                rafale += e.key;
                dernier = maintenant;
            }
        }.bind(this);
        var relache = function (e) {
            if (e.key === 'Enter') {
                repetition = false;
            }
        };
        document.addEventListener('keydown', handler, true);
        document.addEventListener('keyup', relache, true);
        return function () {
            document.removeEventListener('keydown', handler, true);
            document.removeEventListener('keyup', relache, true);
        };
    }
};

/*
 * Retour du 05/12 : raccourci clavier affiche dans un bouton (etiquette grise a droite du texte). Le bouton declare
 * « raccourci: 'F2' » et appelle PrestigeRaccourci.poser au rendu ; l'etiquette est un attribut de l'element du texte,
 * dessine par la feuille de style : elle reste quand le texte du bouton change (setText) et n'entre pas dans getText().
 */
window.PrestigeRaccourci = {
    poser: function (bouton) {
        'use strict';
        if (bouton && bouton.raccourci && bouton.btnInnerEl) {
            bouton.btnInnerEl.dom.setAttribute('data-raccourci', bouton.raccourci);
            bouton.addCls('vp-raccourci');
        }
    }
};
(function () {
    'use strict';
    var css = '.vp-raccourci .x-btn-inner[data-raccourci]::after{content:attr(data-raccourci);display:inline-block;margin-left:8px;'
            + 'padding:0 5px;border:1px solid currentColor;border-radius:3px;font-size:10px;font-weight:normal;line-height:14px;'
            + 'opacity:.75;vertical-align:middle;letter-spacing:0;text-transform:none}';
    var style = document.createElement('style');
    style.setAttribute('data-origine', 'raccourcis-boutons-0512');
    style.appendChild(document.createTextNode(css));
    (document.head || document.documentElement).appendChild(style);
}());

/*
 * Demande du 28/10 (point 10) : a l'affichage, « VNO » devient « Comptant » et « VO » devient « Assurance » (Ventes
 * terminees, Liste de caisse, Visualisation de caisse). Les valeurs elles-memes (filtres, tests) ne changent pas.
 */
window.PrestigeLibelleVente = {
    TYPES: {'VNO': 'COMPTANT', 'VO': 'ASSURANCE', 'ventes N.O.': 'Ventes comptant', 'ventes ordonnancees': 'Ventes assurance'},
    libelle: function (valeur) {
        'use strict';
        if (valeur === null || valeur === undefined) {
            return valeur;
        }
        var v = String(valeur).trim();
        if (Object.prototype.hasOwnProperty.call(this.TYPES, v)) {
            return this.TYPES[v];
        }
        return v.replace(/\bVNO\b/g, 'COMPTANT').replace(/\bVO\b/g, 'ASSURANCE');
    },
    /* renderer de colonne : texte echappe */
    renderer: function (valeur) {
        'use strict';
        return Ext.String.htmlEncode(window.PrestigeLibelleVente.libelle(valeur) || '');
    }
};

/*
 * Demande du 28/10 (point 20) : nom et prenoms d'un client (vente, gestion des clients), designation d'un produit. Un
 * espace en debut de saisie ou juste apres un autre espace n'est pas pris ; un collage est nettoye ; les espaces de fin
 * sont retires en quittant le champ. Le serveur applique la meme regle (util.NomSaisi).
 */
window.PrestigeSaisieNom = {
    CHAMPS: {strFIRSTNAME: 1, strLASTNAME: 1, str_FIRST_NAME: 1, str_LAST_NAME: 1, str_DESCRIPTION: 1},
    concerne: function (el) {
        'use strict';
        return !!el && el.tagName === 'INPUT' && Object.prototype.hasOwnProperty.call(this.CHAMPS, el.name || '');
    },
    nettoyer: function (v, fin) {
        'use strict';
        var t = String(v || '').replace(/\s+/g, ' ').replace(/^ /, '');
        return fin ? t.replace(/ $/, '') : t;
    },
    installer: function () {
        'use strict';
        var me = this;
        document.addEventListener('keydown', function (e) {
            var el = e.target;
            if (e.key !== ' ' || !me.concerne(el)) {
                return;
            }
            var debut = el.selectionStart, fin = el.selectionEnd, v = el.value || '';
            if (debut === null) {
                return;
            }
            var avant = v.substring(0, debut), apres = v.substring(fin);
            if (avant.replace(/\s+$/, '') === '' || /\s$/.test(avant) || /^\s/.test(apres)) {
                e.preventDefault();
            }
        }, true);
        var remettre = function (el, fin) {
            var propre = me.nettoyer(el.value, fin);
            if (propre !== el.value) {
                var pos = el.selectionStart, retire = el.value.length - propre.length;
                el.value = propre;
                if (pos !== null && document.activeElement === el) {
                    pos = Math.max(0, Math.min(propre.length, pos - retire));
                    el.setSelectionRange(pos, pos);
                }
            }
        };
        document.addEventListener('input', function (e) {
            if (me.concerne(e.target)) {
                remettre(e.target, false);
            }
        }, true);
        document.addEventListener('blur', function (e) {
            if (me.concerne(e.target)) {
                remettre(e.target, true);
            }
        }, true);
    }
};
window.PrestigeSaisieNom.installer();

window.PrestigePoste = {
    CLE: 'prestige.poste',
    lire: function () {
        'use strict';
        try {
            return window.localStorage.getItem(this.CLE) || '';
        } catch (e) {
            return '';
        }
    },
    ecrire: function (nom) {
        'use strict';
        var v = String(nom || '').replace(/[^0-9A-Za-zÀ-ÿ ._\-]/g, '').trim().substring(0, 60);
        try {
            if (v) {
                window.localStorage.setItem(this.CLE, v);
            } else {
                window.localStorage.removeItem(this.CLE);
            }
        } catch (e) {
            // stockage indisponible (navigation privee) : le nom reseau sera utilise
        }
        return v;
    },
    /* plan du 09/11, point 7 : reglages du POSTE, gardes a la deconnexion (nom, bandeau « Nommez cet appareil » deja
       propose) ; tout le reste du stockage (donnees de la session) est vide comme avant */
    /* J28-8 (journal support du 28/11) : les notes de deconnexion lente survivent a la deconnexion, envoyees a la
       connexion suivante */
    /* sonde des gels 2.0 (16/12) : identifiant du poste sans nom saisi, stable d'une connexion a l'autre */
    GARDES: ['prestige.poste', 'prestige.poste.demande', 'prestige.deconnexion.notes', 'prestige.sondeGels.poste'],
    viderSession: function () {
        'use strict';
        var gardes = {};
        try {
            this.GARDES.forEach(function (k) {
                var v = window.localStorage.getItem(k);
                if (v !== null) {
                    gardes[k] = v;
                }
            });
            window.localStorage.clear();
            Object.keys(gardes).forEach(function (k) {
                window.localStorage.setItem(k, gardes[k]);
            });
        } catch (e) {
            // stockage indisponible : rien a vider
        }
    }
};
Ext.onReady(function () {
    'use strict';
    Ext.Ajax.on('beforerequest', function (connexion, options) {
        var nom = window.PrestigePoste.lire();
        if (nom) {
            options.headers = Ext.apply(options.headers || {}, {'X-Poste': encodeURIComponent(nom)});
        }
    });
});

/*
 * Retours du 25/10 (point 4) : un telephone ou un terminal (navigateur mobile) sans nom de poste apparait par son
 * adresse IP dans « Ventes terminees ». Il est invite UNE fois a se nommer, par un bandeau en bas de l'ecran (pas de
 * fenetre). « Plus tard » ne redemande plus : le nom reste reglable dans Fichier journal › Ce poste.
 */
Ext.onReady(function () {
    'use strict';
    var DEMANDE = 'prestige.poste.demande';
    if (!/Android|iPhone|iPad|iPod|Mobile/i.test(window.navigator.userAgent || '') || window.PrestigePoste.lire()) {
        return;
    }
    try {
        if (window.localStorage.getItem(DEMANDE)) {
            return;
        }
    } catch (e) {
        return; // stockage indisponible : le nom ne pourrait pas etre garde
    }
    var fermer = function (b) {
        try {
            window.localStorage.setItem(DEMANDE, '1');
        } catch (e) {
            // rien
        }
        if (b.parentNode) {
            b.parentNode.removeChild(b);
        }
    };
    Ext.defer(function () {
        if (document.getElementById('prestige-nom-appareil')) {
            return;
        }
        var b = document.createElement('div');
        b.id = 'prestige-nom-appareil';
        b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:30000;background:#1b4f72;color:#fff;padding:10px 16px;'
                + 'font:14px/1.4 Arial,sans-serif;display:flex;flex-wrap:wrap;align-items:center;gap:8px;box-shadow:0 -2px 8px rgba(0,0,0,.3)';
        b.innerHTML = '<span style="flex:1 1 260px">Nommez cet appareil pour le retrouver dans « Ventes terminées » et dans le journal :</span>'
                + '<input id="prestige-nom-appareil-champ" type="text" maxlength="60" placeholder="Ex. : Sunmi caisse 2" '
                + 'style="flex:0 1 220px;padding:6px;border:1px solid #aed6f1;border-radius:4px;font-size:14px">'
                + '<button id="prestige-nom-appareil-ok" type="button" style="padding:6px 14px;border:0;border-radius:4px;background:#1e8449;color:#fff;font-weight:bold;cursor:pointer">Enregistrer</button>'
                + '<button id="prestige-nom-appareil-plustard" type="button" style="padding:6px 14px;border:1px solid #aed6f1;border-radius:4px;background:transparent;color:#fff;cursor:pointer">Plus tard</button>'
                + '<span id="prestige-nom-appareil-msg" style="flex-basis:100%;color:#f9e79f;display:none"></span>';
        document.body.appendChild(b);
        var champ = document.getElementById('prestige-nom-appareil-champ'), msg = document.getElementById('prestige-nom-appareil-msg');
        var enregistrer = function () {
            if (!window.PrestigePoste.ecrire(champ.value)) {
                msg.textContent = 'Saisissez un nom (lettres, chiffres, espace, point, tiret).';
                msg.style.display = 'block';
                champ.focus();
                return;
            }
            fermer(b);
            if (window.PrestigeToast) {
                window.PrestigeToast.afficher('Appareil nommé « ' + window.PrestigePoste.lire() + ' ».', {niveau: 'ok'});
            }
        };
        document.getElementById('prestige-nom-appareil-ok').onclick = enregistrer;
        champ.onkeydown = function (e) {
            if (e.key === 'Enter') {
                enregistrer();
            }
        };
        document.getElementById('prestige-nom-appareil-plustard').onclick = function () {
            fermer(b);
        };
    }, 1500);
});

/**
 * FILTRE MULTIPLE (maquette validee le 13/10) : dans ces ecrans, les listes a choix unique de rayon, famille et
 * grossiste sont remplacees par le filtre multiple (testextjs.view.commun.FiltresMulti.remplacer). Les listes restent
 * en place, masquees, et rendent la selection : le code de chaque ecran (recherche, exports, impressions) n'est pas
 * modifie. Le branchement se fait sur la CLASSE de l'ecran, pour couvrir aussi les ecrans ouverts dans un onglet.
 * Cle : nom de classe ; valeur : selecteur de la liste de chaque axe.
 */
window.PrestigeAffichage.FILTRES_MULTIPLES = {
    'testextjs.view.produits.ArticlesInvendus': {rayon: '#rayons', famille: '#codeFamile', grossiste: '#grossiste'},
    'testextjs.view.produits.ArticlesDormants': {rayon: '#rayon', famille: '#famille', grossiste: '#grossiste'},
    'testextjs.view.produits.GestionSurstock': {rayon: '#rayons', famille: '#codeFamille', grossiste: '#grossiste'},
    'testextjs.view.Dashboard.MargeManager': {rayon: '#rayons', famille: '#codeFamile', grossiste: '#grossiste'},
    'testextjs.view.stockmanagement.etatstock.EtatStockManager': {rayon: '#lg_ZONE_GEO_ID', famille: '#lg_FAMILLEARTICLE_ID', grossiste: '#lg_GROSSISTE_ID'},
    'testextjs.view.configmanagement.famille.ArticleVenduBis': {rayon: '#rayons', grossiste: '#grossiste'},
    'testextjs.view.configmanagement.famille.ArticleVendu': {rayon: '#rayons'},
    'testextjs.view.produits.ComparaisonStock': {rayon: '#rayons', famille: '#codeFamile', grossiste: '#grossiste'},
    'testextjs.view.stockmanagement.suivistockvente.EvaluationVenteMoyenneManager': {rayon: '#emplacementId', famille: '#familleId'},
    'testextjs.view.Report.saisieperimes.SaisiePerimeManager': {rayon: '#codeRayon', famille: '#codeFamile', grossiste: '#codeGrossiste'},
    'testextjs.view.configmanagement.famille.FamilleManager': {rayon: '#lg_ZONE_GEO_ID'},
    'testextjs.view.Report.abc.AbcManager': {rayon: '#rayons', famille: '#codeFamile', grossiste: '#grossiste'},
    'testextjs.view.Report.abc.FeuilleDeMatchManager': {rayon: '#rayons', famille: '#codeFamile', grossiste: '#grossiste'},
    'testextjs.view.analyseArticle.AnalyseArticleManager': {rayon: '#filtreRayon', famille: '#filtreFamille', grossiste: '#filtreGrossiste'},
    'testextjs.view.stat.ArticleMvtGrid': {rayon: '#filtreEmplacement', famille: '#filtreFamille'},
    /* demande du 29/10 (point 4) : produits perimes, filtres regroupes comme sur la fiche article */
    'testextjs.view.Report.peremptions.peremptionManager': {rayon: '#rayons', famille: '#codeFamile', grossiste: '#grossiste'}
};

(function () {
    'use strict';
    function brancher(nom) {
        var listes = window.PrestigeAffichage.FILTRES_MULTIPLES[nom];
        Ext.ClassManager.onCreated(function () {
            /* l'initComponent d'origine est appele tel quel (son callParent garde ses reperes), puis le filtre est pose */
            var proto = Ext.ClassManager.get(nom).prototype, origine = proto.initComponent;
            if (origine.filtreMultiBranche) {
                return;
            }
            proto.initComponent = function () {
                var r = origine.apply(this, arguments);
                try {
                    Ext.syncRequire('testextjs.view.commun.FiltresMulti');
                    testextjs.view.commun.FiltresMulti.remplacer(this, listes);
                } catch (e) {
                    // l'ecran reste avec ses listes d'origine
                    if (window.console) {
                        console.warn('Filtre multiple non branche sur ' + nom, e);
                    }
                }
                return r;
            };
            proto.initComponent.filtreMultiBranche = true;
        }, null, nom);
    }
    if (window.Ext && Ext.ClassManager) {
        Ext.Object.each(window.PrestigeAffichage.FILTRES_MULTIPLES, function (nom) {
            brancher(nom);
        });
    }
})();

/**
 * Indicateur de chargement des actions longues (retours du 13/10, points 8 et 9 : export des invendus, recalcul des
 * previsions). Le bouton montre une roue et le temps ecoule, une fine barre court en haut de l'ecran, et le resultat
 * s'affiche dans le bouton lui-meme (aucune fenetre) avant qu'il ne reprenne son libelle.
 *
 *   var fin = PrestigeChargement.occuper(bouton, 'Préparation de l\'export');
 *   ... fin('Export prêt', true)  ou  fin('Échec de l\'export', false)
 *   PrestigeChargement.telecharger(bouton, url, 'Préparation de l\'export');   // export par fetch, avec indicateur
 */
window.PrestigeChargement = (function () {
    var enCours = 0;
    function style() {
        if (document.getElementById('pr-chargement-style')) {
            return;
        }
        var s = document.createElement('style');
        s.id = 'pr-chargement-style';
        s.textContent = '@keyframes prRoue{to{transform:rotate(360deg)}}'
                + '@keyframes prBarre{0%{left:-35%;width:35%}60%{left:100%;width:35%}100%{left:100%;width:0}}'
                + '.pr-roue{display:inline-block;width:12px;height:12px;margin-right:6px;vertical-align:-2px;border:2px solid rgba(30,58,95,.25);'
                + 'border-top-color:#1e3a5f;border-radius:50%;animation:prRoue .8s linear infinite}'
                + '#pr-barre-chargement{position:fixed;top:0;left:0;right:0;height:3px;z-index:100000;overflow:hidden;pointer-events:none;display:none}'
                + '#pr-barre-chargement i{position:absolute;top:0;height:3px;background:linear-gradient(90deg,#17987e,#2a9bb3);'
                + 'border-radius:2px;animation:prBarre 1.4s ease-in-out infinite}'
                + '.pr-fini-ok .x-btn-inner{color:#17987e !important}.pr-fini-ko .x-btn-inner{color:#c0392b !important}';
        document.head.appendChild(s);
    }
    function barre(visible) {
        var b = document.getElementById('pr-barre-chargement');
        if (!b) {
            b = document.createElement('div');
            b.id = 'pr-barre-chargement';
            b.innerHTML = '<i></i>';
            document.body.appendChild(b);
        }
        enCours = Math.max(0, enCours + (visible ? 1 : -1));
        b.style.display = enCours > 0 ? 'block' : 'none';
    }
    function occuper(bouton, texte) {
        style();
        barre(true);
        var origine = {texte: bouton.getText ? bouton.getText() : '', icone: bouton.iconCls, icon: bouton.icon}, debut = Date.now(), fini = false;
        var majTexte = function () {
            var s = Math.floor((Date.now() - debut) / 1000);
            bouton.setText('<span class="pr-roue"></span>' + texte + '…' + (s >= 2 ? ' ' + s + ' s' : ''));
        };
        if (bouton.setIconCls) {
            bouton.setIconCls('');
        }
        if (bouton.setIcon) {
            bouton.setIcon('');
        }
        bouton.disable();
        bouton.addCls('pr-occupe');
        majTexte();
        var minuteur = setInterval(majTexte, 1000);
        return function (message, ok) {
            if (fini) {
                return;
            }
            fini = true;
            clearInterval(minuteur);
            barre(false);
            if (bouton.isDestroyed) {
                return;
            }
            bouton.removeCls('pr-occupe');
            bouton.enable();
            var remettre = function () {
                if (bouton.isDestroyed) {
                    return;
                }
                bouton.removeCls('pr-fini-ok');
                bouton.removeCls('pr-fini-ko');
                bouton.setText(origine.texte);
                if (origine.icone && bouton.setIconCls) {
                    bouton.setIconCls(origine.icone);
                }
                if (origine.icon && bouton.setIcon) {
                    bouton.setIcon(origine.icon);
                }
            };
            if (message) {
                bouton.addCls(ok === false ? 'pr-fini-ko' : 'pr-fini-ok');
                bouton.setText((ok === false ? '✕ ' : '✓ ') + message);
                setTimeout(remettre, ok === false ? 6000 : 2500);
            } else {
                remettre();
            }
        };
    }
    function nomFichier(reponse, defaut) {
        var cd = reponse.headers.get('content-disposition') || '', m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
        return m ? decodeURIComponent(m[1]) : defaut;
    }
    /* plan du 19/11, point 9 : options de fetch facultatives (envoi POST d'un corps JSON, par exemple) */
    function telecharger(bouton, url, texte, defaut, options) {
        var fin = occuper(bouton, texte || 'Préparation du fichier');
        return fetch(url, Ext.apply({credentials: 'same-origin'}, options || {})).then(function (r) {
            if (!r.ok) {
                throw new Error('code ' + r.status);
            }
            var nom = nomFichier(r, defaut || 'export');
            return r.blob().then(function (b) {
                var lien = document.createElement('a');
                lien.href = URL.createObjectURL(b);
                lien.download = nom;
                document.body.appendChild(lien);
                lien.click();
                setTimeout(function () {
                    URL.revokeObjectURL(lien.href);
                    lien.remove();
                }, 1000);
                fin('Fichier prêt', true);
            });
        }).catch(function (e) {
            fin('Échec (' + (e && e.message ? e.message : 'réseau') + ')', false);
        });
    }
    /*
     * Verrou des actions qui demandent d'abord des donnees au serveur puis ouvrent une fenetre dans la reponse
     * (retour du 15/10) : un double clic lancait deux appels et ouvrait deux fenetres. Tant que la reponse n'est pas
     * revenue, un nouveau clic sur la meme action est ignore ; la cible (grille, bouton, ecran) montre le message
     * d'ouverture. Liberation de secours apres « secours » ms si la reponse ne vient jamais.
     *
     *   var fin = PrestigeChargement.verrou('detail-vente', grille, 'Ouverture du détail');
     *   if (!fin) { return; }          // deja en cours : clic ignore
     *   Ext.Ajax.request({..., callback: fin, success: ...});
     */
    var verrous = {};
    function verrou(cle, cible, texte, secours) {
        if (verrous[cle]) {
            return null;
        }
        style();
        barre(true);
        var masque = cible && cible.setLoading && !cible.isDestroyed ? cible : null;
        if (masque) {
            masque.setLoading((texte || 'Ouverture') + '…');
        }
        var fini = false;
        var fin = function () {
            if (fini) {
                return;
            }
            fini = true;
            clearTimeout(minuteur);
            delete verrous[cle];
            barre(false);
            if (masque && !masque.isDestroyed) {
                masque.setLoading(false);
            }
        };
        var minuteur = setTimeout(fin, secours || 30000);
        verrous[cle] = fin;
        return fin;
    }
    return {occuper: occuper, telecharger: telecharger, verrou: verrou};
})();

/**
 * Apercu d'une etiquette telle qu'elle sera imprimee (retours du 13/10, point 2 : fiche article). Dessine, a partir
 * de la reponse du serveur (disposition, texte de chaque element, modules du code), l'etiquette dans un element.
 *
 *   PrestigeApercuEtiquette.dessiner(element, reponse, largeurPx);
 */
window.PrestigeApercuEtiquette = (function () {
    var PT_MM = 25.4 / 72;
    function texte(el, p, k, r, gras) {
        var mise = r.mise && r.mise[p.element];
        if (!mise || !mise.lignes || !mise.lignes.length) {
            return false;
        }
        var align = p.alignement === 'G' ? 'left' : p.alignement === 'D' ? 'right' : 'center';
        var taille = mise.taille * PT_MM * k, hl = taille * 1.15, total = mise.lignes.length * hl;
        el.style.fontWeight = gras ? 'bold' : 'normal';
        el.style.fontSize = taille + 'px';
        el.style.lineHeight = hl + 'px';
        el.style.textAlign = align;
        el.style.whiteSpace = 'nowrap';
        el.innerHTML = '<div style="padding-top:' + Math.max(0, (p.h * k - total) / 2) + 'px">' + mise.lignes.map(function (l) {
            return '<div>' + Ext.String.htmlEncode(l) + '</div>';
        }).join('') + '</div>';
        return true;
    }
    function code(el, p, k, s) {
        if (!s || !s.lignes || !s.lignes.length) {
            return false;
        }
        var cv = document.createElement('canvas'), lp = Math.max(1, Math.round(p.l * k)), hp = Math.max(1, Math.round(p.h * k));
        cv.width = lp;
        cv.height = hp;
        var c = cv.getContext('2d'), lignes = s.lignes, n = lignes[0].length, q = s.silence || 0, i, y;
        c.fillStyle = '#000';
        if (s.lineaire) {
            var mod = lp / (n + 2 * q), x0 = q * mod;
            for (i = 0; i < n; i++) {
                if (lignes[0].charAt(i) === '1') {
                    c.fillRect(x0 + i * mod, 0, mod + 0.3, hp);
                }
            }
        } else {
            var tot = Math.min(lp, hp), m = tot / (n + 2 * q), ox = (lp - tot) / 2 + q * m, oy = (hp - tot) / 2 + q * m;
            for (y = 0; y < lignes.length; y++) {
                for (i = 0; i < n; i++) {
                    if (lignes[y].charAt(i) === '1') {
                        c.fillRect(ox + i * m, oy + y * m, m + 0.3, m + 0.3);
                    }
                }
            }
        }
        el.appendChild(cv);
        return true;
    }
    function dessiner(cible, r, largeurPx) {
        var d = r && r.disposition;
        cible.innerHTML = '';
        if (!d || !d.largeur) {
            cible.innerHTML = '<div class="pr-etq-vide">Aperçu indisponible</div>';
            return;
        }
        var k = (largeurPx || 260) / d.largeur, gras = {};
        (r.elements || []).forEach(function (e) {
            gras[e.id] = !!e.gras;
        });
        var plan = document.createElement('div');
        plan.className = 'pr-etq-apercu';
        plan.setAttribute('role', 'img');
        plan.setAttribute('aria-label', 'Exemple d\'étiquette');
        plan.style.cssText = 'position:relative;overflow:hidden;background:#fff;border:1px solid #b9c6d3;border-radius:3px;'
                + 'box-shadow:0 1px 4px rgba(0,0,0,.18);color:#000;font-family:Helvetica,Arial,sans-serif;'
                + 'width:' + (d.largeur * k) + 'px;height:' + (d.hauteur * k) + 'px';
        (d.elements || []).forEach(function (p) {
            if (!p.imprime || !(p.l > 0) || !(p.h > 0)) {
                return;
            }
            var el = document.createElement('div');
            el.setAttribute('data-el', p.element);
            el.style.cssText = 'position:absolute;overflow:hidden;left:' + p.x * k + 'px;top:' + p.y * k + 'px;width:' + p.l * k + 'px;height:' + p.h * k + 'px';
            if (p.element === 'CODE' ? code(el, p, k, r.symbole) : texte(el, p, k, r, gras[p.element])) {
                plan.appendChild(el);
            }
        });
        cible.appendChild(plan);
    }
    return {dessiner: dessiner};
})();

/**
 * Recherche des clients : toujours « contient » (retour du 30/11). Le choix « Commence par / Contient » (retours du
 * 13/10, point 11) est retire : il poussait « Nouveau client » hors de la fenetre client de la vente. « Contient » trouve
 * aussi ce qui commence par la saisie. L'ancien reglage memorise sur le poste est ignore. Toutes les demandes de clients
 * (vente, fenetres de choix du client, gestion des clients) partent avec mode=contient.
 *
 *   PrestigeRechercheClient.mode()        // 'contient'
 *   PrestigeRechercheClient.selecteur()   // garde pour les anciens appels : n'affiche rien
 */
window.PrestigeRechercheClient = (function () {
    var URLS = /\/api\/v1\/client\/(lambda|all|bytype\/|gestion)/;
    function mode() {
        return 'contient';
    }
    function choisir() {
        /* plus de choix : la recherche est toujours « contient » */
    }
    function selecteur() {
        return {xtype: 'tbspacer', width: 0};
    }
    Ext.onReady(function () {
        Ext.Ajax.on('beforerequest', function (conn, options) {
            if (!options || !URLS.test(options.url || '') || /[?&]mode=/.test(options.url || '')) {
                return;
            }
            if (options.params && typeof options.params !== 'object') {
                return;
            }
            options.params = Ext.apply({}, options.params);
            options.params.mode = mode();
        });
    });
    return {mode: mode, choisir: choisir, selecteur: selecteur};
})();

/**
 * Notifications a droite de l'ecran (retours du 14/10) : une information qui ne doit pas rester affichee
 * (controle du lot scanne, peremption la plus proche...) apparait en haut a droite puis disparait seule.
 * Elle ne prend jamais le curseur : la saisie continue. Survol : reste affichee ; clic : fermee.
 *
 *   PrestigeToast.afficher('Texte', {niveau: 'erreur'|'alerte'|'ok'|'info', titre: '...', duree: 6000})
 *
 * Le texte est echappe (aucun HTML). Au plus 4 notifications a la fois : la plus ancienne part.
 */
/*
 * Journal du 16/10 : QR code publicitaire scanne en caisse (lien internet imprime sur la boite). Ce n'est pas un code
 * produit : il partait au serveur (erreur 404) et rien ne s'affichait. Utilise par les cinq ecrans de scan (vente, vente en
 * depot, depot, devis, ajustement) avant toute recherche.
 *   if (PrestigeScan.refuserSiLien(champ, code)) { return; }
 */
window.PrestigeScan = (function () {
    function estLienInternet(valeur) {
        var v = String(valeur == null ? '' : valeur).trim();
        return /^(https?:\/\/|www\.)/i.test(v) || v.indexOf('://') > 0;
    }
    /* « . » ou « .. » : le navigateur reecrit l'adresse findone/.. en vente/, d'ou une erreur 404 (rapport du 26/10, A1) */
    function estPointsSeuls(valeur) {
        return /^\s*\.+\s*$/.test(String(valeur == null ? '' : valeur));
    }
    function refuserSiLien(champ, code) {
        var v = code || (champ && (champ.getRawValue ? champ.getRawValue() : champ.getValue && champ.getValue()));
        var points = estPointsSeuls(v);
        if (!points && !estLienInternet(v)) {
            return false;
        }
        if (champ) {
            if (champ.collapse) {
                champ.collapse();
            }
            if (champ.clearValue) {
                champ.clearValue();
            } else if (champ.setValue) {
                champ.setValue('');
            }
            if (champ.focus) {
                champ.focus(false, 50);
            }
        }
        if (window.PrestigeToast) {
            PrestigeToast.afficher(points ? 'Code illisible : ce n\'est pas un code produit. Scannez de nouveau le code-barres.'
                    : 'QR code publicitaire (lien internet) : ce n\'est pas un code produit. '
                    + 'Scannez le code-barres de la boîte.', {niveau: 'alerte', titre: 'Scan'});
        }
        return true;
    }
    return {estLienInternet: estLienInternet, estPointsSeuls: estPointsSeuls, refuserSiLien: refuserSiLien};
})();

/*
 * Retour du 06/12/2026 : ajout d'un produit a une commande en cours ou a une suggestion avec l'effet de la vente
 * (parametre VENTE_EFFET_CHARGEMENT). Hors « actuel » : ni boite « Veuillez patienter » ni voile « Chargement » sur la
 * grille quand tout va bien ; le champ et la grille portent le signe discret vp-attente le temps de l'appel ; la ligne
 * ajoutee clignote une fois revenue. « actuel » : la boite d'avant. Une erreur reste annoncee comme avant.
 *   var attente = PrestigeAjoutDiscret.attendre([champ, grille]); ... attente.hide();
 *   var fin = PrestigeAjoutDiscret.sansVoile(grille); store.load({callback: function () { fin(); ... }});
 */
window.PrestigeAjoutDiscret = (function () {
    var mode = null, demande = false;
    function lire() {
        if (demande || !window.Ext || !Ext.Ajax) {
            return;
        }
        demande = true;
        Ext.Ajax.request({url: '../api/v1/app-params/value/VENTE_EFFET_CHARGEMENT', method: 'GET',
            success: function (r) {
                var o = Ext.decode(r.responseText, true) || {};
                mode = o.success === true ? String(o.data || '').trim().toLowerCase() : null;
            },
            failure: function () {
                demande = false;
            }});
    }
    function actuel() {
        lire();
        return mode === 'actuel';
    }
    return {
        lire: lire,
        actuel: actuel,
        attendre: function (cibles) {
            if (actuel()) {
                var boite = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
                return {hide: function () {
                        boite.hide();
                    }};
            }
            var liste = Ext.Array.filter(Ext.Array.from(cibles), function (c) {
                return c && c.addCls && !c.isDestroyed;
            }), fini = false;
            Ext.each(liste, function (c) {
                c.addCls('vp-attente');
            });
            return {hide: function () {
                    if (fini) {
                        return;
                    }
                    fini = true;
                    Ext.each(liste, function (c) {
                        if (!c.isDestroyed) {
                            c.removeCls('vp-attente');
                        }
                    });
                }};
        },
        /* coupe le voile « Chargement » de la grille pour le prochain chargement ; rend la fonction qui le remet */
        sansVoile: function (grille) {
            var voile = !actuel() && grille && grille.getView ? grille.getView().loadMask : null;
            var coupe = !!voile && Ext.isObject(voile) && !voile.disabled;
            if (coupe) {
                voile.disabled = true;
            }
            return function () {
                if (coupe) {
                    voile.disabled = false;
                }
            };
        },
        /* la ligne ajoutee clignote (meme couleur que la suggestion) */
        clignoter: function (grille, champ, valeur) {
            var store = grille && grille.getStore ? grille.getStore() : null;
            var rec = store ? store.findRecord(champ, valeur, 0, false, true, true) : null;
            var noeud = rec ? grille.getView().getNode(rec) : null;
            if (noeud) {
                Ext.fly(noeud).addCls('vp-ligne-ajoutee');
                Ext.fly(noeud).highlight('7FD47F', {duration: 1500});
                setTimeout(function () {
                    if (noeud && noeud.parentNode) {
                        Ext.fly(noeud).removeCls('vp-ligne-ajoutee');
                    }
                }, 1600);
            }
            return !!noeud;
        }
    };
})();

/*
 * Confirmation dans l'icone de ligne (regle : aucune fenetre surgissante pour une modification). Premier clic :
 * l'icone devient « Confirmer ? » (rouge, par-dessus les icones voisines, sans changer la largeur de la colonne) ;
 * second clic : l'action. Sans second clic, l'icone revient au bout de 5 s. Les clics des 400 premieres ms sont
 * ignores : un double-clic ne vaut pas confirmation (journal du 16/10 : deux suppressions dans la meme seconde).
 *   handler: function (grid, rowIndex, colIndex, item, e) {
 *       PrestigeConfirmation.icone(e.getTarget(), 'Confirmer ?', function () { ... });
 *   }
 */
window.PrestigeConfirmation = (function () {
    var DELAI = 5000, GARDE = 400;
    /* plan du 09/11, point 18 : une seule couleur pour tout bouton arme (rouge, texte blanc), quel que soit l'ecran */
    (function () {
        if (document.getElementById('prestige-confirmer-style')) {
            return;
        }
        var st = document.createElement('style');
        st.id = 'prestige-confirmer-style';
        st.textContent = '.x-btn.prestige-confirmer-bouton,.x-btn.prestige-confirmer-bouton.x-btn-over,'
                + '.x-btn.prestige-confirmer-bouton.x-btn-focus,.x-btn.prestige-confirmer-bouton.x-btn-pressed'
                + '{background:#c0392b !important;background-image:none !important;border-color:#922b21 !important}'
                + '.x-btn.prestige-confirmer-bouton .x-btn-inner{color:#fff !important}';
        (document.head || document.documentElement).appendChild(st);
    })();
    /* meme rendu que PrestigeConfirmation.bouton : le style pose sur le bouton l'emporte sur les regles du theme */
    function armer(btn) {
        if (!btn || btn.isDestroyed || !btn.addCls) {
            return;
        }
        btn.addCls('prestige-confirmer-bouton');
        if (btn.getEl()) {
            btn.getEl().setStyle({background: '#c0392b', borderColor: '#c0392b'});
            btn.getEl().select('.x-btn-inner').setStyle('color', '#fff');
        }
    }
    function desarmer(btn) {
        if (!btn || btn.isDestroyed || !btn.removeCls || !btn.hasCls('prestige-confirmer-bouton')) {
            return;
        }
        btn.removeCls('prestige-confirmer-bouton');
        if (btn.getEl()) {
            btn.getEl().setStyle({background: '', borderColor: ''});
            btn.getEl().select('.x-btn-inner').setStyle('color', '');
        }
    }
    function icone(img, texte, action) {
        if (!img || !img.parentNode || img.prestigeConfirmation) {
            return;
        }
        var bouton = document.createElement('span'), ouvert = Date.now(), fini = false, r = img.getBoundingClientRect();
        bouton.className = 'prestige-confirmer-icone';
        bouton.setAttribute('role', 'button');
        bouton.tabIndex = 0;
        bouton.textContent = texte || 'Confirmer ?';
        /* pose sur la page, au-dessus de l'icone, aligne sur son bord droit : une cellule etroite (colonne d'une
           seule icone) le couperait */
        bouton.style.cssText = 'position:fixed;z-index:30000;top:' + Math.round(r.top) + 'px;height:' + Math.round(r.height) + 'px;'
                + 'line-height:' + Math.round(r.height) + 'px;right:' + Math.round(window.innerWidth - r.right) + 'px;'
                + 'padding:0 8px;border-radius:4px;background:#c0392b;color:#fff;font-weight:bold;font-size:11px;'
                + 'white-space:nowrap;cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,.3)';
        img.prestigeConfirmation = bouton;
        /* demande du 22/12 : au clavier, la confirmation prend le focus du bouton qui l'a ouverte (elle est posee en fin
           de page, hors d'atteinte de la touche Tab en 5 s) et le lui rend. Ouverte a la souris : rien ne change, l'Entree
           d'une douchette ne doit pas confirmer. */
        var clavier = dernierClic.clavier && !!dernierClic.cible && img.contains(dernierClic.cible)
                && Date.now() - dernierClic.t < 1000;
        document.body.appendChild(bouton);
        if (clavier) {
            bouton.focus({preventScroll: true});
            /* la grille (ExtJS) donne ensuite le focus a la ligne cliquee : la confirmation le reprend */
            var parti = false, partir = function () { parti = true; };
            document.addEventListener('mousedown', partir, true);
            setTimeout(function () {
                document.removeEventListener('mousedown', partir, true);
                /* un clic ailleurs entre-temps est voulu : le focus n'est pas repris */
                if (!fini && !parti && document.activeElement !== bouton) {
                    bouton.focus({preventScroll: true});
                }
            }, 50);
        }
        function rendre() {
            if (!fini) {
                fini = true;
                img.prestigeConfirmation = null;
                if (clavier && document.activeElement === bouton && document.body.contains(img)) {
                    img.focus({preventScroll: true});
                }
                if (bouton.parentNode) {
                    bouton.parentNode.removeChild(bouton);
                }
                window.removeEventListener('wheel', rendre, true);
            }
        }
        /* la liste defile : le bouton ne doit pas rester sur une autre ligne */
        window.addEventListener('wheel', rendre, true);
        var minuterie = setTimeout(rendre, DELAI);
        function valider(ev) {
            /* le clic ne remonte pas a la grille (selection de ligne, autres icones) */
            ev.stopPropagation();
            ev.preventDefault();
            if (fini || Date.now() - ouvert < GARDE) {
                return;
            }
            clearTimeout(minuterie);
            rendre();
            action();
        }
        bouton.addEventListener('click', valider);
        bouton.addEventListener('mousedown', function (ev) {
            ev.stopPropagation();
            /* la souris ne donne pas le focus : apres un double-clic, l'Entree d'une douchette confirmait */
            ev.preventDefault();
        });
        bouton.addEventListener('keydown', function (ev) {
            if (ev.repeat) {
                /* touche restee enfoncee depuis le premier choix : ce n'est pas une confirmation */
                ev.stopPropagation();
                ev.preventDefault();
                return;
            }
            if (ev.key === 'Enter' || ev.key === ' ') {
                valider(ev);
            } else if (ev.key === 'Escape') {
                clearTimeout(minuterie);
                rendre();
            } else if (ev.key && ev.key.length === 1) {
                /* chiffres ou lettres (lecture de douchette, frappe) : la confirmation est abandonnee */
                clearTimeout(minuterie);
                rendre();
            }
        });
        /* pour l'ecran qui recharge sa liste : retire la confirmation sans rien faire */
        return rendre;
    }
    /*
     * Icone de ligne qui vient d'etre cliquee (phase de capture : avant le traitement de la grille). Sert a
     * PrestigeConfirmation.ligne : la confirmation se fait dans cette icone si l'appel suit directement le clic.
     */
    var dernierClic = {el: null, t: 0, clavier: false, cible: null};
    document.addEventListener('click', function (ev) {
        var el = ev.target && ev.target.closest ? ev.target.closest('.x-action-col-icon') : null;
        /* detail 0 : clic produit par une touche (Entree, Espace), pas par la souris */
        dernierClic = {el: el, t: Date.now(), clavier: ev.detail === 0, cible: ev.target};
    }, true);
    /*
     * Remplace Ext.MessageBox.confirm(titre, message, function (btn) { if (btn === 'yes') { ... } }) sur les icones
     * de ligne. Appel issu directement d'un clic sur une icone de ligne : confirmation dans l'icone. Sinon (clavier,
     * bouton de barre, reponse du serveur intercalee) : la meme fenetre qu'avant, rien ne change.
     */
    function ligne(titre, message, action) {
        var el = dernierClic.el;
        if (el && document.body.contains(el) && Date.now() - dernierClic.t < 1000 && el.offsetWidth > 0) {
            dernierClic = {el: null, t: dernierClic.t, clavier: dernierClic.clavier, cible: dernierClic.cible};
            icone(el, 'Confirmer ?', action);
            return;
        }
        Ext.MessageBox.confirm(titre, message, function (btn) {
            if (btn === 'yes') {
                action();
            }
        });
    }
    /*
     * Plan du 08/11 : la meme confirmation dans un bouton de barre (Ext.button.Button). Premier clic : le bouton
     * affiche « texte » en rouge ; second clic (apres 400 ms) : l'action. Sans second clic, il revient au bout de 5 s.
     *   handler: function (b) { PrestigeConfirmation.bouton(b, 'Confirmer : supprimer 3 ?', function () { ... }); }
     */
    function bouton(btn, texte, action) {
        if (!btn || btn.isDestroyed) {
            return;
        }
        var etat = btn.prestigeConfirmation;
        if (etat) {
            if (Date.now() - etat.ouvert < GARDE) {
                return;
            }
            clearTimeout(etat.minuterie);
            rendreBouton(btn);
            action();
            return;
        }
        btn.prestigeConfirmation = {ouvert: Date.now(), texte: btn.getText(), infobulle: btn.tooltip, minuterie: setTimeout(function () {
                rendreBouton(btn);
            }, DELAI)};
        /* plan du 08/11, point 11.3 : l'infobulle du bouton s'affichait sous la souris, par-dessus le bouton, et
           prenait le second clic ; elle est retiree le temps de la confirmation */
        if (btn.tooltip && btn.setTooltip) {
            btn.setTooltip('');
        }
        if (Ext.tip && Ext.tip.QuickTipManager && Ext.tip.QuickTipManager.getQuickTip()) {
            Ext.tip.QuickTipManager.getQuickTip().hide();
        }
        btn.setText(texte || 'Confirmer ?');
        btn.addCls('prestige-confirmer-bouton');
        if (btn.getEl()) {
            btn.getEl().setStyle({background: '#c0392b', borderColor: '#c0392b'});
            btn.getEl().select('.x-btn-inner').setStyle('color', '#fff');
        }
    }
    function rendreBouton(btn) {
        var etat = btn.prestigeConfirmation;
        if (!etat || btn.isDestroyed) {
            return;
        }
        btn.prestigeConfirmation = null;
        /* sinon le delai d'une confirmation abandonnee efface la confirmation suivante du meme bouton */
        clearTimeout(etat.minuterie);
        if (etat.infobulle && btn.setTooltip) {
            btn.setTooltip(etat.infobulle);
        }
        btn.removeCls('prestige-confirmer-bouton');
        if (btn.getEl()) {
            btn.getEl().setStyle({background: '', borderColor: ''});
            btn.getEl().select('.x-btn-inner').setStyle('color', '');
        }
        btn.setText(etat.texte);
    }
    /* demande du 13/12 : rendre un bouton arme avant la fin du delai (la saisie qu'il confirmait a change) */
    return {icone: icone, ligne: ligne, bouton: bouton, armer: armer, desarmer: desarmer, rendre: rendreBouton};
})();

/*
 * Cas d'officine du 17/10 : un compte se connecte dans un autre onglet du meme navigateur (session partagee) ;
 * l'onglet deja ouvert gardait ses boutons mais le serveur agissait au nom du nouveau compte. Chaque requete vers
 * l'application porte l'utilisateur de la page ; le serveur refuse (409, sessionChangee) si la session a change de
 * compte, sans rien executer. La page l'annonce, puis se recharge au nom du compte connecte.
 */
window.PrestigeSessionOnglet = (function () {
    var ENTETE = 'X-Prestige-Utilisateur', annonce = false;
    function interne(url) {
        var u = String(url || '');
        return !/^[a-z][a-z0-9+.-]*:/i.test(u) || u.indexOf(window.location.origin + '/') === 0;
    }
    function changee(msg) {
        if (annonce) {
            return;
        }
        annonce = true;
        if (window.PrestigeToast) {
            PrestigeToast.afficher(msg || 'Un autre compte s\'est connecté sur ce navigateur. Rien n\'a été enregistré : '
                    + 'la page se recharge au nom de ce compte.', {niveau: 'alerte', titre: 'Changement de compte', duree: 4000});
        }
        setTimeout(function () {
            window.location.reload();
        }, 3500);
    }
    function installer() {
        var id = window.PRESTIGE_UTILISATEUR;
        if (!id || !window.Ext || !Ext.Ajax) {
            return;
        }
        Ext.Ajax.on('beforerequest', function (conn, options) {
            if (options && interne(options.url)) {
                options.headers = Ext.apply({}, options.headers);
                options.headers[ENTETE] = id;
            }
        });
        Ext.Ajax.on('requestexception', function (conn, response) {
            if (response && response.status === 409) {
                var r = Ext.JSON.decode(response.responseText || '', true);
                if (r && r.sessionChangee) {
                    changee(r.msg);
                }
            }
        });
        if (window.fetch) {
            var fetchInitial = window.fetch;
            window.fetch = function (ressource, init) {
                var url = typeof ressource === 'string' ? ressource : (ressource && ressource.url);
                if (interne(url) && typeof ressource === 'string') {
                    init = Object.assign({}, init);
                    var h = new Headers(init.headers || {});
                    h.set(ENTETE, id);
                    init.headers = h;
                }
                return fetchInitial.call(this, ressource, init).then(function (rep) {
                    if (rep.status === 409 && rep.headers.get('X-Prestige-Session-Changee')) {
                        rep.clone().json().then(function (r) { changee(r && r.msg); }, function () { changee(); });
                    }
                    return rep;
                });
            };
        }
    }
    installer();
    return {changee: changee};
})();

/*
 * Plan du 15/12, point 3 : le pourquoi d'un echec, lisible (message du serveur, sinon son statut), au lieu d'une page
 * d'erreur brute ; une operation reussie ne montre plus de message.
 *   failure: function (r) { Ext.MessageBox.alert('Suppression impossible', PrestigeErreur.texte(r)); }
 */
window.PrestigeErreur = {
    texte: function (reponse, defaut) {
        /* contre-verification de Codex : JSON.parse (Ext.JSON.decode passe par eval dans cette version d'ExtJS) */
        var t = reponse && reponse.responseText, o = null, m;
        try { o = t ? JSON.parse(t) : null; } catch (e) { o = null; }
        m = o && typeof o === 'object' && (o.msg || o.message || o.errors);
        if (!m && t && t.length < 200 && t.indexOf('<') < 0) {
            m = t;
        }
        if (!m) {
            m = (defaut || 'L\'opération n\'a pas abouti')
                    + (reponse && reponse.status ? ' (erreur du serveur ' + reponse.status + ').' : ' : le serveur ne répond pas.');
        }
        return Ext.String.htmlEncode(String(m));
    }
};

window.PrestigeToast = (function () {
    var COULEURS = {erreur: '#c62828', alerte: '#e67e22', ok: '#1b7f3b', info: '#1e3a5f'};
    var ICONES = {erreur: '⛔', alerte: '⚠', ok: '✔', info: 'ℹ'};
    function pile() {
        var p = document.getElementById('prestige-toasts');
        if (!p) {
            p = document.createElement('div');
            p.id = 'prestige-toasts';
            p.style.cssText = 'position:fixed;top:78px;right:16px;z-index:100000;display:flex;flex-direction:column;gap:8px;'
                    + 'width:360px;max-width:calc(100vw - 32px);pointer-events:none;';
            document.body.appendChild(p);
        }
        return p;
    }
    function fermer(el) {
        if (!el.parentNode || el.fermeture) {
            return;
        }
        el.fermeture = true;
        el.style.opacity = '0';
        el.style.transform = 'translateX(30px)';
        setTimeout(function () {
            if (el.parentNode) {
                el.parentNode.removeChild(el);
            }
        }, 300);
    }
    function afficher(texte, options) {
        var o = options || {}, niveau = COULEURS[o.niveau] ? o.niveau : 'info', duree = o.duree || (niveau === 'erreur' ? 8000 : 6000);
        var p = pile(), el = document.createElement('div'), restant = duree, depart = Date.now(), minuteur;
        el.className = 'prestige-toast';
        el.setAttribute('data-niveau', niveau);
        el.setAttribute('role', niveau === 'erreur' ? 'alert' : 'status');
        el.style.cssText = 'pointer-events:auto;cursor:pointer;display:flex;gap:10px;align-items:flex-start;padding:10px 14px;border-radius:8px;'
                + 'background:#fff;color:#1e2a36;font-size:13px;line-height:18px;box-shadow:0 4px 14px rgba(0,0,0,.18);'
                + 'border-left:6px solid ' + COULEURS[niveau] + ';transition:opacity .3s,transform .3s;opacity:0;transform:translateX(30px);';
        var icone = document.createElement('span');
        icone.textContent = ICONES[niveau];
        icone.style.cssText = 'color:' + COULEURS[niveau] + ';font-size:18px;line-height:18px;';
        var corps = document.createElement('div');
        if (o.titre) {
            var t = document.createElement('div');
            t.textContent = o.titre;
            t.style.cssText = 'font-weight:bold;color:' + COULEURS[niveau] + ';margin-bottom:2px;';
            corps.appendChild(t);
        }
        var m = document.createElement('div');
        m.textContent = texte;
        /* plan du 08/12, point 10 : un refus detaille garde ses retours a la ligne (texte, jamais du HTML) */
        if (o.multiligne) {
            m.style.whiteSpace = 'pre-line';
        }
        corps.appendChild(m);
        el.appendChild(icone);
        el.appendChild(corps);
        p.insertBefore(el, p.firstChild);
        while (p.children.length > 4) {
            p.removeChild(p.lastChild);
        }
        requestAnimationFrame(function () {
            el.style.opacity = '1';
            el.style.transform = 'none';
        });
        var armer = function () {
            depart = Date.now();
            minuteur = setTimeout(function () {
                fermer(el);
            }, restant);
        };
        el.addEventListener('mouseenter', function () {
            clearTimeout(minuteur);
            restant = Math.max(1500, restant - (Date.now() - depart));
        });
        el.addEventListener('mouseleave', armer);
        /* mousedown sans prise du curseur : la saisie en cours garde le focus */
        el.addEventListener('mousedown', function (e) {
            e.preventDefault();
            fermer(el);
        });
        armer();
        return el;
    }
    return {afficher: afficher};
})();

/*
 * Rapport d'exploitation du 13/11, point 1 : TICKET D'UN MOUVEMENT DE CAISSE. Le serveur n'attend plus le spouleur au-dela
 * de 20 s et dit pourquoi le ticket n'est pas sorti (hors ligne, file bloquee). Le mouvement, lui, est enregistre :
 * l'avis le dit et renvoie au bouton « Reimprimer » de la liste des mouvements. Serveur sans imprimante a tickets
 * (serveur isole de l'officine, imprimante par defaut virtuelle) : c'est normal, aucun avis (sansImprimante). Un seul
 * appel pour les quatre ecrans qui impriment ce ticket (creation, ouverture de caisse, caution, reimpression).
 */
window.PrestigeTicketMvtCaisse = (function () {
    function avis(texte) {
        var msg = texte + ' Le mouvement est bien enregistré : réimprimez le ticket depuis « Mouvements de caisse »'
                + ' (bouton Réimprimer de la ligne).';
        if (window.PrestigeToast) {
            PrestigeToast.afficher(msg, {niveau: 'erreur', titre: 'Ticket non imprimé', duree: 15000});
        } else {
            Ext.Msg.alert('Ticket non imprimé', Ext.String.htmlEncode(msg));
        }
    }
    /* apres(reponduParLeServeur) : la suite de l'ecran appelant, comme avant */
    function imprimer(mvtCaisseId, apres) {
        Ext.Ajax.request({
            method: 'GET',
            timeout: 60000,
            url: '../api/v1/caisse/ticke-mvt-caisse?mvtCaisseId=' + encodeURIComponent(mvtCaisseId),
            success: function (reponse) {
                var r = Ext.JSON.decode(reponse.responseText, true);
                /* serveur sans imprimante a tickets (serveur isole) : c'est normal, rien a signaler (14/11) */
                if (r && r.success === false && !r.sansImprimante) {
                    avis(r.msg || 'Le ticket n\'a pas pu être imprimé.');
                }
                if (apres) {
                    apres(true); // le serveur a repondu (ticket sorti ou non : l'avis l'a dit)
                }
            },
            failure: function (reponse) {
                avis('Le serveur n\'a pas répondu (' + reponse.status + (reponse.statusText ? ' ' + reponse.statusText : '') + ').');
                if (apres) {
                    apres(false);
                }
            }
        });
    }
    return {imprimer: imprimer};
})();

/*
 * Plan du 08/11, point 18 : motif obligatoire d'une annulation ou d'une modification de vente. Un menu ancre sur l'icone
 * (pas de fenetre) liste les motifs ; « Autre » demande un texte. Avec « confirmer », le premier clic sur un motif
 * l'affiche en rouge (« Confirmer … (motif) ? »), le second (apres 400 ms) valide ; sans « confirmer », un clic suffit.
 *   PrestigeMotifVente.choisir(element, {titre: 'Motif de l\'annulation', confirmer: 'Confirmer l\'annulation'},
 *       function (motif) { motif.motifId, motif.commentaire, motif.libelle });
 */
window.PrestigeMotifVente = (function () {
    /* plan du 08/12, point 10 : options.url pour une autre liste de motifs (annulation d'un ajustement, d'un retour) */
    var GARDE = 400, URL_VENTE = '../api/v1/vente-motifs/motifs', caches = {};
    function charger(url, fin) {
        if (caches[url]) {
            fin(caches[url]);
            return;
        }
        Ext.Ajax.request({
            url: url, method: 'GET',
            success: function (r) {
                var o = Ext.decode(r.responseText, true) || {};
                if (o.success && o.data && o.data.length) {
                    caches[url] = o.data;
                    fin(caches[url]);
                } else if (window.PrestigeToast) {
                    PrestigeToast.afficher(o.msg || 'Motifs indisponibles.', {niveau: 'erreur'});
                }
            },
            failure: function () {
                if (window.PrestigeToast) {
                    PrestigeToast.afficher('Motifs indisponibles : réessayer.', {niveau: 'erreur'});
                }
            }
        });
    }
    function choisir(cible, options, fin) {
        options = options || {};
        charger(options.url || URL_VENTE, function (motifs) {
            var menu, arme = null, items = [{xtype: 'component', cls: 'prestige-motif-titre',
                    html: Ext.String.htmlEncode(options.titre || 'Motif'),
                    style: 'padding:6px 10px;font-weight:bold;color:#1a3d6d;border-bottom:1px solid #d0d7e2'}];
            /* demande du 16/12 : options.avis, un avertissement lu avant de choisir (annulation datee) */
            if (options.avis) {
                items.push({xtype: 'component', cls: 'prestige-motif-avis', width: 300,
                    html: Ext.String.htmlEncode(options.avis),
                    style: 'padding:6px 10px;color:#8a4b00;background:#fff6e5;border-bottom:1px solid #d0d7e2;white-space:normal'});
            }
            /* plan du 17/12, point 10 : options.caseLiee {texte, confirmer} = case « Annuler aussi la vente liée » (non
               cochee) ; cochee, le motif choisi porte avecLiee et sa confirmation dit que les deux ventes partent */
            if (options.caseLiee) {
                items.push({xtype: 'menucheckitem', itemId: 'avec-liee', cls: 'prestige-motif-liee', checked: false,
                    hideOnClick: false, text: Ext.String.htmlEncode(options.caseLiee.texte || 'Annuler aussi la vente liée'),
                    listeners: {checkchange: function () {
                            if (arme) {
                                arme.item.setText(arme.item.motif.libelle);
                                arme.item.getEl().setStyle({color: '', background: ''});
                                arme.item.getEl().select('.x-menu-item-text').setStyle('color', '');
                                arme = null;
                            }
                        }}});
            }
            Ext.Array.each(motifs, function (m) {
                if (m.texteLibre) {
                    items.push({xtype: 'textfield', itemId: 'texte-' + m.id, cls: 'prestige-motif-texte', width: 260,
                        margin: '4 8 0 8', maxLength: 255, enforceMaxLength: true, emptyText: 'Préciser le motif (' + m.libelle + ')'});
                }
                items.push({text: m.libelle, itemId: 'motif-' + m.id, cls: 'prestige-motif-item', hideOnClick: false,
                    motif: m, handler: function (item) {
                        var champ = m.texteLibre ? menu.down('#texte-' + m.id) : null,
                                texte = champ ? Ext.String.trim(champ.getValue() || '') : '';
                        if (m.texteLibre && !texte) {
                            item.setText('Précisez le motif ci-dessus');
                            item.getEl().setStyle('color', '#c0392b');
                            champ.focus();
                            return;
                        }
                        var caseLiee = options.caseLiee ? menu.down('#avec-liee') : null,
                                avecLiee = !!(caseLiee && caseLiee.checked);
                        var motif = {motifId: m.id, commentaire: texte, libelle: m.libelle, avecLiee: avecLiee};
                        if (!options.confirmer) {
                            menu.hide();
                            fin(motif);
                            return;
                        }
                        if (arme && arme.item === item) {
                            if (Date.now() - arme.ouvert < GARDE) {
                                return;
                            }
                            menu.hide();
                            fin(motif);
                            return;
                        }
                        if (arme) {
                            arme.item.setText(arme.item.motif.libelle);
                            arme.item.getEl().setStyle({color: '', background: ''});
                            arme.item.getEl().select('.x-menu-item-text').setStyle('color', '');
                        }
                        arme = {item: item, ouvert: Date.now()};
                        item.setText((avecLiee && options.caseLiee.confirmer ? options.caseLiee.confirmer : options.confirmer)
                                + ' (' + m.libelle + ') ?');
                        item.getEl().setStyle({background: '#c0392b'});
                        item.getEl().select('.x-menu-item-text').setStyle('color', '#fff');
                    }});
            });
            menu = Ext.create('Ext.menu.Menu', {cls: 'prestige-motif-vente', plain: true, minWidth: 280, items: items,
                listeners: {hide: function () {
                        Ext.defer(function () {
                            menu.destroy();
                        }, 50);
                    }}});
            if (cible && cible.nodeType) {
                menu.showBy(Ext.get(cible), 'tr-br?');
            } else {
                menu.showAt(Ext.EventObject.getXY ? Ext.EventObject.getXY() : [200, 200]);
            }
        });
    }
    return {choisir: choisir};
})();

/*
 * Transmission du 07/11 (point 3) : RETOURS FOURNISSEURS EN ATTENTE, SIGNAL AU VALIDEUR. Seuls les profils qui ont
 * P_VALIDER_RETOUR_FRS le voient. Aux autres, la route repond {autorise:false} (et non plus 403, qui devenait un
 * evenement FRONTEND a chaque connexion : 53 le 13/11) : rien n'est affiche et le compteur n'est plus interroge.
 *  - pastille avec le nombre sur l'entree de menu « Retours fournisseurs » (noeud 'retourfrsmanager') ;
 *  - a la connexion, un avis discret et non bloquant (choix 3 du 08/11) ; un clic ouvre la liste filtree sur « En
 *    attente de validation » ;
 *  - le nombre se met a jour apres chaque validation, refus, mise ou remise en attente, abandon, et toutes les 5 min.
 */
window.PrestigeRetoursAttente = (function () {
    var NOEUD = 'retourfrsmanager', URL = '../api/v1/retourfournisseur/en-attente/nombre';
    var nombre = null, avisMontre = false, essais = 0, minuterie = null, nonAutorise = false;
    /* arbre du menu (navigation) qui contient l'entree des retours */
    function noeuds() {
        var l = [];
        Ext.each(Ext.ComponentQuery.query('treepanel'), function (t) {
            var st = t.getStore && t.getStore(), n = st && st.getNodeById && st.getNodeById(NOEUD);
            if (n) {
                l.push({arbre: t, noeud: n});
            }
        });
        return l;
    }
    /*
     * La pastille est ajoutee au DOM, jamais au texte du noeud : ce texte est echappe par le menu flottant et sert de
     * titre a l'onglet ouvert. Elle se pose a cote du libelle (pas dedans) : le libelle reste lisible tel quel.
     */
    function decorer(el) {
        if (!el) {
            return;
        }
        var b = null;
        Ext.each(el.children, function (c) {
            if (c.classList && c.classList.contains('pastille-retours')) {
                b = c;
            }
        });
        if (!(nombre > 0)) {
            if (b) {
                el.removeChild(b);
            }
            return;
        }
        if (!b) {
            b = document.createElement('span');
            b.className = 'pastille-retours';
            b.title = 'Retours fournisseurs en attente de validation';
            b.style.cssText = 'display:inline-block;min-width:18px;margin-left:6px;padding:0 5px;border-radius:9px;background:#c0392b;'
                    + 'color:#fff;font-size:11px;line-height:16px;text-align:center;font-weight:bold;vertical-align:middle';
            el.appendChild(b);
        }
        b.textContent = String(nombre);
    }
    function poser() {
        Ext.each(noeuds(), function (x) {
            var vue = x.arbre.getView(), parent = x.noeud.parentNode;
            if (!x.arbre.pastilleRetoursArmee) {
                /* la ligne est redessinee au rechargement du menu : la pastille est reposee */
                x.arbre.pastilleRetoursArmee = true;
                vue.on('refresh', function () {
                    setTimeout(poser, 0);
                });
                vue.on('itemupdate', function () {
                    setTimeout(poser, 0);
                });
            }
            var ligne = parent && !parent.isRoot() && vue.getNode(parent);
            decorer(ligne && ligne.querySelector('td'));
            var libelle = Ext.String.htmlEncode(x.noeud.get('text') || '') + '</span>';
            Ext.each(Ext.ComponentQuery.query('menu'), function (m) {
                if (!m.hasCls || !m.hasCls('prestige-flyout-menu') || !m.rendered) {
                    return;
                }
                m.items.each(function (i) {
                    if (i.text && i.text.indexOf(libelle) >= 0 && i.rendered) {
                        decorer(i.getEl().dom.querySelector('.x-menu-item-text'));
                    }
                });
            });
        });
    }
    function ouvrirListe() {
        var app = window.testextjs && testextjs.app;
        if (!app) {
            return;
        }
        /* liste deja ouverte : l'ecran est recree ; le filtre va a la nouvelle liste, pas a l'ancienne */
        var avant = Ext.getCmp('retourFrsEtat');
        app.getController('App').onRedirectTo(NOEUD, {});
        filtrerEnAttente(avant);
    }
    /* la liste ouverte (par l'avis, ou par un clic sur la pastille du menu) est filtree sur « En attente » */
    function filtrerEnAttente(avant) {
        var tours = 0, filtre = null, filtrer = function () {
            var c = Ext.getCmp('retourFrsEtat'),
                    g = Ext.ComponentQuery.query('retourfrsmanager').filter(function (x) {
                        return !x.isDestroyed;
                    }).pop();
            /* nouvelle liste (ou la meme, si l'ecran n'a pas ete recree, apres une seconde) ; une liste recreee apres
               le filtre (deux ouvertures de suite) est filtree a son tour ; un choix de l'utilisateur sur la meme
               liste n'est jamais remplace */
            if (c && g && !c.isDestroyed && c !== filtre && (c !== avant || tours > 4)) {
                filtre = c;
                var appliquer = function () {
                    if (!c.isDestroyed && !g.isDestroyed) {
                        c.setValue('ATTENTE');
                        g.onRechClick();
                    }
                };
                /* apres son premier chargement, qui sinon remplacerait la liste filtree */
                if (g.getStore().isLoading()) {
                    g.getStore().on('load', appliquer, null, {single: true});
                } else {
                    appliquer();
                }
            }
            /* on continue de regarder quelques secondes : la liste peut etre recreee une seconde fois */
            if (tours++ < 40 && (!filtre || tours < 24)) {
                setTimeout(filtrer, 250);
            }
        };
        /* le chargement automatique de la nouvelle liste (sans filtre) part juste apres sa creation : on le laisse
           commencer, puis on filtre apres lui */
        setTimeout(filtrer, 300);
    }
    function avis() {
        if (avisMontre || !(nombre > 0) || !window.PrestigeToast) {
            return;
        }
        avisMontre = true;
        var el = PrestigeToast.afficher(nombre + ' retour' + (nombre > 1 ? 's' : '') + ' fournisseur' + (nombre > 1 ? 's' : '')
                + ' en attente de validation. Cliquer pour ouvrir la liste.', {titre: 'Retours fournisseurs', niveau: 'info', duree: 10000});
        if (el) {
            el.className += ' avis-retours-attente';
            el.addEventListener('mousedown', ouvrirListe);
        }
    }
    function actualiser() {
        if (nonAutorise) {
            return;
        }
        Ext.Ajax.request({
            url: URL, method: 'GET',
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                if (o.success && o.autorise === false) {
                    /* pas valideur : aucun signal, et plus d'interrogation jusqu'a la prochaine connexion */
                    nonAutorise = true;
                    nombre = null;
                    if (minuterie) {
                        clearInterval(minuterie);
                        minuterie = null;
                    }
                    return;
                }
                if (o.success) {
                    nombre = o.nombre || 0;
                    poser();
                    avis();
                }
            },
            failure: function () {
                nombre = null; // 403 (pas valideur) ou serveur sans la route : aucun signal
            }
        });
    }
    function demarrer() {
        if (!window.Ext || !Ext.Ajax || !Ext.ComponentQuery) {
            setTimeout(demarrer, 1000);
            return;
        }
        if (!noeuds().length && essais++ < 60) {
            setTimeout(demarrer, 2000); // menu pas encore charge
            return;
        }
        actualiser();
        minuterie = setInterval(actualiser, 5 * 60 * 1000);
        /* menu flottant d'un menu parent : la pastille est posee sur l'entree des retours a chaque ouverture */
        if (Ext.util.Observable.observe && Ext.menu && Ext.menu.Menu) {
            Ext.util.Observable.observe(Ext.menu.Menu, {
                show: function (m) {
                    if (m.hasCls && m.hasCls('prestige-flyout-menu') && nombre > 0) {
                        setTimeout(poser, 0);
                    }
                }
            });
        }
        Ext.Ajax.on('requestcomplete', function (c, resp, opts) {
            var u = String((opts && opts.url) || '');
            if (/validerretourfour|retourfournisseur\/(refuser|remettre-en-attente|mettre-en-attente|abandonner)|reception\/[^/]+\/retour-manquants/.test(u)) {
                setTimeout(actualiser, 300);
            }
        });
    }
    /* la pastille peut etre reposee (texte du menu redessine) entre l'affichage et l'appui : l'appui arrive alors sur
       le texte du menu ; on la reconnait aussi a la position du pointeur */
    function surPastille(e) {
        if (e.target && e.target.closest && e.target.closest('.pastille-retours')) {
            return true;
        }
        return [].some.call(document.querySelectorAll('.pastille-retours'), function (b) {
            var r = b.getBoundingClientRect();
            return r.width > 0 && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        });
    }
    if (/\/general\//.test(location.pathname)) {
        setTimeout(demarrer, 1500);
        /* a l'appui : le menu flottant se ferme avant le relachement, le clic n'arrive alors pas toujours ici */
        document.addEventListener('mousedown', function (e) {
            if (surPastille(e)) {
                /* le clic sur l'entree ouvre la liste ; on filtre ensuite la nouvelle liste, pas celle d'avant le clic */
                var avant = Ext.getCmp('retourFrsEtat');
                setTimeout(function () {
                    filtrerEnAttente(avant);
                }, 300);
            }
        }, true);
    }
    return {actualiser: actualiser, ouvrirListe: ouvrirListe, nombre: function () {
            return nombre;
        }};
})();

/**
 * Roue d'attente sur tout bouton dont le clic part vers le serveur (demande du 19/11 : « au clic, une roue qui tourne,
 * pour qu'on ne puisse pas cliquer plusieurs fois »).
 *
 * <p>
 * Un clic de bouton (Ext.button.Button) qui lance, dans son traitement, un appel au serveur (Ext.Ajax, chargement d'un
 * magasin, fetch) met le bouton en attente : les clics suivants sont ignores tant que la reponse n'est pas revenue, et
 * une roue apparait dans le bouton apres 150 ms (pas de clignotement pour une reponse immediate). Le bouton redevient
 * normal a la reponse, en erreur comme en succes, et au plus tard apres deux minutes (jamais bloque).
 * </p>
 *
 * <p>
 * Rien ne change pour un bouton qui n'appelle pas le serveur (ouvrir une fenetre, premier clic d'une confirmation dans
 * le bouton), pour un bouton a menu ou a bascule, ni pour un bouton qui montre deja sa propre roue
 * (PrestigeChargement). Un bouton peut s'exclure par « roueAuto: false ». Verifie par
 * src/test/e2e/ergonomie/test-roue-boutons-1911.js.
 * </p>
 */
window.PrestigeRoueBoutons = (function () {
    'use strict';
    var DELAI_ROUE = 150, PLAFOND = 120000, actif = null;

    function style() {
        if (document.getElementById('pr-roue-auto-style')) {
            return;
        }
        var s = document.createElement('style');
        s.id = 'pr-roue-auto-style';
        s.textContent = '@keyframes prRoueAuto{to{transform:rotate(360deg)}}'
                + '.pr-roue-auto{display:inline-block;width:12px;height:12px;margin-right:6px;vertical-align:-2px;'
                + 'border:2px solid currentColor;border-top-color:transparent;border-radius:50%;opacity:.85;'
                + 'animation:prRoueAuto .8s linear infinite}'
                + '.pr-attente,.pr-attente *{cursor:progress !important}';
        document.head.appendChild(s);
    }

    function exclu(b) {
        return !b || b.isDestroyed || b.roueAuto === false || !!b.menu || !!b.enableToggle
                || (b.hasCls && b.hasCls('pr-occupe'));
    }

    function interieur(b) {
        var el = b.btnInnerEl || (b.el ? b.el.down('.x-btn-inner') : null);
        return el && el.dom ? el.dom : null;
    }

    function retirerRoue(b) {
        var el = interieur(b), r = el ? el.querySelector('.pr-roue-auto') : null;
        if (r) {
            r.parentNode.removeChild(r);
        }
    }

    function liberer(b, tout) {
        var e = b && b.prRoueAuto;
        if (!e) {
            return;
        }
        e.n = tout ? 0 : e.n - 1;
        if (e.n > 0) {
            return;
        }
        clearTimeout(e.minuteur);
        clearTimeout(e.plafond);
        b.prRoueAuto = null;
        if (b.isDestroyed) {
            return;
        }
        b.removeCls('pr-attente');
        retirerRoue(b);
    }

    function occuper(b) {
        if (b.prRoueAuto) {
            b.prRoueAuto.n++;
            return;
        }
        style();
        var e = b.prRoueAuto = {n: 1};
        b.addCls('pr-attente');
        e.minuteur = setTimeout(function () {
            var el = b.prRoueAuto === e && !b.isDestroyed ? interieur(b) : null;
            if (el && !el.querySelector('.pr-roue, .pr-roue-auto')) {
                var r = document.createElement('span');
                r.className = 'pr-roue-auto';
                el.insertBefore(r, el.firstChild);
            }
        }, DELAI_ROUE);
        e.plafond = setTimeout(function () {
            liberer(b, true);
        }, PLAFOND);
    }

    /* un appel au serveur parti pendant le traitement d'un clic : le bouton l'attend */
    function suivre() {
        var b = actif;
        if (exclu(b)) {
            return null;
        }
        occuper(b);
        return b;
    }

    function brancher() {
        if (!window.Ext || !Ext.button || !Ext.button.Button || !Ext.Ajax) {
            return false;
        }
        var proto = Ext.button.Button.prototype;
        if (proto.prRoueAutoBranche) {
            return true;
        }
        proto.prRoueAutoBranche = true;
        var fireHandler = proto.fireHandler, onClick = proto.onClick;
        proto.fireHandler = function () {
            var avant = actif;
            actif = this;
            try {
                return fireHandler.apply(this, arguments);
            } finally {
                actif = avant;
            }
        };
        proto.onClick = function (e) {
            if (this.prRoueAuto) {
                /* reponse attendue : le clic est ignore */
                if (e && e.preventDefault) {
                    e.preventDefault();
                }
                return;
            }
            return onClick.apply(this, arguments);
        };
        /* les appels lances dans la reponse d'un appel suivi (verification de caisse, puis cloture...) sont suivis
           aussi : le bouton attend toute la chaine */
        var dans = function (b, f) {
            return function () {
                var avant = actif;
                actif = b;
                try {
                    return f.apply(this, arguments);
                } finally {
                    actif = avant;
                }
            };
        };
        Ext.Ajax.on('beforerequest', function (conn, options) {
            var b = suivre();
            if (b && options) {
                options.prRoueBouton = b;
                ['success', 'failure', 'callback'].forEach(function (cle) {
                    if (typeof options[cle] === 'function') {
                        options[cle] = dans(b, options[cle]);
                    }
                });
            }
        });
        /* liberation au tour suivant : la reponse a pu relancer un appel, le bouton reste alors en attente sans
           clignoter */
        var fin = function (conn, reponse, options) {
            if (options && options.prRoueBouton) {
                var b = options.prRoueBouton;
                options.prRoueBouton = null;
                setTimeout(function () {
                    liberer(b);
                }, 0);
            }
        };
        Ext.Ajax.on('requestcomplete', fin);
        Ext.Ajax.on('requestexception', fin);
        if (window.fetch && !window.fetch.prRoueAuto) {
            var fetchOrigine = window.fetch;
            var enveloppe = function () {
                var b = suivre(), p = fetchOrigine.apply(window, arguments);
                if (b) {
                    p.then(function () {
                        setTimeout(function () {
                            liberer(b);
                        }, 0);
                    }, function () {
                        liberer(b);
                    });
                }
                return p;
            };
            enveloppe.prRoueAuto = true;
            window.fetch = enveloppe;
        }
        return true;
    }

    if (!brancher() && window.Ext && Ext.onReady) {
        Ext.onReady(brancher);
    }
    return {brancher: brancher, liberer: liberer, enAttente: function (b) {
            return !!(b && b.prRoueAuto);
        }};
})();

/*
 * =====================================================================================
 * Plan du 21/11, point 8.2 : LISTES DEROULANTES A LA LARGEUR DE LEUR CONTENU (toute l'application).
 *
 * Symptome : dans les campagnes, « Achat dans les 12 derniers mois » s'affichait sur deux lignes ; ailleurs, un
 * libelle long etait coupe. Cause commune : la liste prend exactement la largeur du champ (matchFieldWidth d'ExtJS),
 * quelle que soit la longueur de ses elements.
 * Regle : la liste garde au moins la largeur du champ et s'elargit jusqu'a son plus long element, sans depasser la
 * fenetre ; chaque element tient sur une ligne. Un ecran peut garder l'ancienne largeur avec largeurListeFixe: true.
 */
(function () {
    'use strict';

    var Combo = window.Ext && Ext.form && Ext.form.field && Ext.form.field.ComboBox;
    if (!Combo || Combo.prototype.prLargeurContenu) {
        return;
    }
    if (!document.getElementById('pr-liste-une-ligne')) {
        Ext.util.CSS.createStyleSheet('.x-boundlist-item{white-space:nowrap}', 'pr-liste-une-ligne');
    }
    /* methode d'origine gardee a part (callParent depuis Ext.override echoue ici : methode heritee de Picker) */
    var alignerOrigine = Combo.prototype.alignPicker;
    Ext.override(Combo, {
        prLargeurContenu: true,
        alignPicker: function () {
            alignerOrigine.apply(this, arguments);
            var me = this, picker = me.picker;
            if (!me.isExpanded || !picker || !picker.rendered || !me.matchFieldWidth || me.largeurListeFixe) {
                return;
            }
            var el = picker.getEl(), items = el.query('.x-boundlist-item'), besoin = 0, i;
            for (i = 0; i < items.length && i < 500; i++) {
                besoin = Math.max(besoin, items[i].scrollWidth);
            }
            if (!besoin) {
                return;
            }
            var corps = picker.listEl ? picker.listEl.dom : el.dom;
            /* bordures et barre de defilement, plus une marge pour la mesure arrondie du texte */
            var voulu = Math.min(besoin + (picker.getWidth() - corps.clientWidth) + 12, Ext.Element.getViewWidth() - 16);
            if (voulu > picker.getWidth()) {
                picker.setWidth(voulu);
                me.doAlign();
            }
        }
    });
})();

/**
 * Demande du 02/12 : a la creation d'un article (fiche article et creation rapide), un article actif au nom ou au CIP
 * semblable est signale pendant la saisie dans un bandeau (retours du 14/12 : un article desactive aussi, a part) ; « Enregistrer » devient « Créer quand même ? » et le second
 * clic cree (confirmation dans le bouton, pas de fenetre). Condition de l'utilisateur : aucune lenteur pour
 * l'operation. La recherche (GET fichearticle/semblables, par les index) se fait pendant la saisie ; l'enregistrement
 * ne l'attend que si la saisie vient de changer.
 *
 *   var s = PrestigeArticleSemblable.brancher({ cip: champCip, nom: champNom, bandeau: conteneur,
 *                                               apresAffichage: function () {} });
 *   // au clic : if (!s.avantEnregistrer(bouton, function () { reprendre(bouton); })) { return; }
 */
window.PrestigeArticleSemblable = (function () {
    var h = function (t) { return Ext.String.htmlEncode(t == null ? '' : String(t)); };
    function brancher(o) {
        var e = {verifie: null, enCours: null, arme: null, armeLe: 0, confirme: null, bouton: null, texte: null};
        var valeur = function (c) { return c && !c.isDestroyed ? Ext.String.trim(String(c.getValue() || '')) : ''; };
        var signature = function () { return valeur(o.cip) + '|' + valeur(o.nom); };
        /* lignes du bandeau (HTML) : actifs, puis desactives a part (retours du 14/12) */
        function lignes(liste) {
            var l = [], actifs = liste.filter(function (a) { return a.statut !== 'désactivé'; }),
                desactives = liste.filter(function (a) { return a.statut === 'désactivé'; });
            var motif = function (a) {
                return a.par === 'CIP identique' ? 'même CIP' : (a.par === 'CIP' ? 'CIP semblable' : 'nom semblable');
            };
            if (actifs.length) {
                l.push({cls: 'article-semblable-titre', html: '<span style="color:#9a5a00;font-weight:bold">'
                    + (actifs.length > 1 ? actifs.length + ' articles actifs ressemblent' : 'Un article actif ressemble') + ' à celui-ci :</span>'});
                Ext.each(actifs, function (a) {
                    l.push({cls: 'article-semblable', html: '&bull; ' + h(a.cip) + ' ' + h(a.nom)
                        + ' <span style="color:#666">(' + motif(a) + ')</span>'});
                });
            }
            if (desactives.length) {
                l.push({cls: 'article-semblable-titre article-semblable-desactive', html: '<span style="color:#9a5a00;font-weight:bold">'
                    + 'Ce produit existe probablement, mais désactivé :</span>'});
                Ext.each(desactives, function (a) {
                    l.push({cls: 'article-semblable article-semblable-desactive', html: '&bull; ' + h(a.cip) + ' ' + h(a.nom)
                        + ' <span style="color:#666">(désactivé, ' + motif(a) + ')</span>'});
                });
            }
            l.push({html: '<span style="color:#555">Vérifiez qu\'il ne s\'agit pas du même article. « ' + h(o.libelleBouton || 'Enregistrer')
                + ' » demandera confirmation.</span>'});
            return l;
        }
        function afficher(liste) {
            /* retours du 14/12 (scan d'un produit inconnu) : affichage dans un simple composant (o.zone) */
            if (o.zone) {
                if (!o.zone.isDestroyed) {
                    /* un message de saisie pose dans la zone (prix manquant...) n'est pas efface : la liste s'ajoute
                       dessous ; ce que la zone affichait de notre fait est remplace */
                    var el = o.zone.getEl(), actuel = el ? el.dom.innerHTML : '';
                    var garde = actuel === e.zoneHtml ? (e.zoneGarde || '') : actuel;
                    o.zone.update(garde + (liste.length ? lignes(liste).map(function (x) {
                        return '<div class="' + (x.cls || '') + '">' + x.html + '</div>';
                    }).join('') : ''));
                    e.zoneGarde = garde;
                    e.zoneHtml = el ? el.dom.innerHTML : null;
                }
                if (o.apresAffichage) { o.apresAffichage(liste); }
                return;
            }
            var bd = o.bandeau;
            if (!bd || bd.isDestroyed) { return; }
            bd.removeAll();
            if (!liste.length) {
                bd.hide();
            } else {
                Ext.each(lignes(liste), function (x) {
                    bd.add(x.cls ? {xtype: 'component', cls: x.cls, html: x.html} : {xtype: 'component', html: x.html});
                });
                bd.show();
            }
            if (o.apresAffichage) { o.apresAffichage(liste); }
        }
        function verifier(rappel) {
            var sig = signature();
            if (e.verifie && e.verifie.sig === sig) {
                if (o.zone) { afficher(e.verifie.liste); } // zone videe entre-temps (nouveau scan de la meme etiquette)
                if (rappel) { rappel(e.verifie.liste); }
                return;
            }
            if (e.enCours && e.enCours.sig === sig) {
                if (rappel) { e.enCours.rappels.push(rappel); }
                return;
            }
            var enCours = e.enCours = {sig: sig, rappels: rappel ? [rappel] : []};
            var finir = function (liste) {
                if (e.enCours === enCours) { e.enCours = null; }
                if (liste !== null) { e.verifie = {sig: sig, liste: liste}; }
                if (signature() === sig) { afficher(liste || []); }
                enCours.rappels.forEach(function (f) { f(liste || []); });
            };
            var parts = sig.split('|'), nom = parts.slice(1).join('|');
            if (parts[0].length < 6 && !/[A-Za-z0-9]/.test(nom)) {
                finir([]);
                return;
            }
            Ext.Ajax.request({
                url: '../api/v1/fichearticle/semblables', method: 'GET', params: {cip: parts[0], nom: nom},
                success: function (r) {
                    var x = Ext.JSON.decode(r.responseText, true) || {};
                    var l = x.success ? (x.data || []) : null;
                    /* fiche article : une fiche desactivee au meme CIP a deja son bandeau « Réactiver » */
                    if (l && o.sansCipIdentique) { l = l.filter(function (a) { return a.par !== 'CIP identique'; }); }
                    finir(l);
                },
                failure: function () { finir(null); }
            });
        }
        function oublier() {
            if (e.arme && e.arme !== signature()) {
                e.arme = null;
                e.confirme = null;
                if (e.bouton && !e.bouton.isDestroyed) {
                    PrestigeConfirmation.desarmer(e.bouton);
                    e.bouton.setText(e.texte);
                }
            }
        }
        /* question posee effacee sans condition : le bouton reprend son texte d'origine */
        function reinitialiser() {
            e.arme = null;
            e.confirme = null;
            e.zoneHtml = null; // zone videe par l'ecran (nouveau scan) : aucun ancien message a garder
            e.zoneGarde = null;
            if (e.bouton && !e.bouton.isDestroyed) {
                PrestigeConfirmation.desarmer(e.bouton);
                if (e.texte) { e.bouton.setText(e.texte); }
            }
        }
        Ext.each([o.cip, o.nom], function (c) {
            if (c) {
                c.on('change', function () { oublier(); verifier(); }, null, {buffer: 600});
                c.on('change', oublier);
                c.on('blur', function () { verifier(); });
            }
        });
        /* retours du 14/12 (scan) : toute modification d'un autre champ remet aussi le bouton a son texte d'origine */
        Ext.each(o.autres || [], function (c) {
            if (c) { c.on('change', function () { if (e.arme) { reinitialiser(); } }); }
        });
        /* vrai : l'enregistrement peut partir ; faux : le controle s'en charge (question posee, ou reprise apres la
           recherche si la saisie vient de changer) */
        function avantEnregistrer(bouton, reprendre) {
            var sig = signature();
            if (e.confirme === sig) {
                return true;
            }
            if (e.arme === sig) {
                if (Date.now() - e.armeLe < 400) { return false; } // un double clic ne vaut pas confirmation
                e.confirme = sig;
                PrestigeConfirmation.desarmer(bouton);
                bouton.setText(e.texte);
                return true;
            }
            if (!e.verifie || e.verifie.sig !== sig) {
                var fin = PrestigeChargement.occuper(bouton, 'Contrôle des articles semblables');
                verifier(function () {
                    fin();
                    /* controle impossible (serveur injoignable) : simple information, l'enregistrement n'est pas bloque */
                    if (!e.verifie || e.verifie.sig !== sig) { e.verifie = {sig: sig, liste: []}; }
                    if (signature() === sig) { reprendre(); }
                });
                return false;
            }
            if (!e.verifie.liste.length) {
                return true;
            }
            e.bouton = bouton;
            e.texte = e.texte || bouton.getText();
            if (o.zone) { afficher(e.verifie.liste); } // la zone a pu etre ecrasee par un message de saisie
            e.arme = sig;
            e.armeLe = Date.now();
            bouton.setText('Créer quand même ?');
            PrestigeConfirmation.armer(bouton);
            return false;
        }
        return {verifier: verifier, avantEnregistrer: avantEnregistrer, signature: signature, reinitialiser: reinitialiser};
    }
    return {brancher: brancher};
})();

/*
 * Plan du 08/12, point 6 : badge d'evolution de la classe ABC (fiche article, suggestion, commande, ecran ABC).
 * Fleche verte = montee, fleche rouge = descente, tiret noir gras = maintien ; rien au depart (aucun changement connu).
 * Les grilles demandent l'evolution de leur page en un seul appel apres chaque chargement ; la reponse remplit les
 * emplacements deja dessines (aucun rafraichissement de la grille : une saisie en cours n'est pas interrompue).
 */
window.PrestigeAbc = (function () {
    var STYLE = {
        monte: {signe: '\u2191', couleur: '#177a17'},
        descend: {signe: '\u2193', couleur: '#c62828'},
        maintien: {signe: '\u2014', couleur: '#000000'}
    };
    var URL = '../api/v1/articles/abc/evolutions';
    var enc = function (v) { return Ext.String.htmlEncode(v === undefined || v === null ? '' : String(v)); };

    /* evo : {sens, texte, infobulle} ; court : signe seul (grilles), sinon signe + texte (fiche, colonne Evolution) */
    function badge(evo, court) {
        var s = evo && STYLE[evo.sens];
        if (!s) {
            return '';
        }
        return '<span class="abc-evo abc-evo-' + evo.sens + '" data-abc-sens="' + evo.sens + '" data-qtip="'
                + enc(enc(evo.infobulle || evo.texte)) + '" style="color:' + s.couleur + ';font-weight:bold;white-space:nowrap">'
                + '<span class="abc-evo-signe">' + s.signe + '</span>'
                + (court ? '' : ' <span class="abc-evo-texte">' + enc(evo.texte) + '</span>') + '</span>';
    }

    /* badge connu, ou emplacement a remplir a l'arrivee de la reponse */
    function marque(store, id, court) {
        var m = store && store.abcEvolutions;
        if (m && Object.prototype.hasOwnProperty.call(m, id)) {
            return badge(m[id], court);
        }
        return id ? '<span class="abc-evo-place" data-abc-id="' + enc(id) + '"' + (court ? ' data-abc-court="1"' : '') + '></span>' : '';
    }

    function remplir() {
        var places = document.querySelectorAll('.abc-evo-place');
        for (var i = 0; i < places.length; i++) {
            var p = places[i], id = p.getAttribute('data-abc-id'), evo = connues[id];
            if (evo !== undefined) {
                var t = document.createElement('span');
                t.innerHTML = badge(evo, p.getAttribute('data-abc-court') === '1');
                p.parentNode.replaceChild(t.firstChild || document.createTextNode(''), p);
            }
        }
    }

    var connues = {};

    function demander(ids, rappel) {
        if (!ids.length) {
            if (rappel) { rappel({}); }
            return;
        }
        Ext.Ajax.request({
            url: URL, method: 'POST', jsonData: {ids: ids},
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true), d = o && o.success ? o.data || {} : {};
                for (var k = 0; k < ids.length; k++) {
                    connues[ids[k]] = d[ids[k]] || null;
                }
                if (rappel) { rappel(d); }
                remplir();
            }
        });
    }

    /* a l'evenement load d'un magasin : evolution des produits de la page (champ = identifiant produit) */
    function charger(store, champ) {
        var ids = [], vus = {};
        /* un rechargement (apres « Appliquer aux fiches », page suivante...) redemande tout : rien de perime n'est dessine */
        if (!store.abcOubliAuChargement) {
            store.abcOubliAuChargement = true;
            store.on('beforeload', function () {
                store.abcEvolutions = {};
            });
        }
        store.each(function (r) {
            var id = r.get(champ);
            if (id && !vus[id]) { vus[id] = true; ids.push(id); }
        });
        demander(ids, function (d) {
            store.abcEvolutions = store.abcEvolutions || {};
            for (var k = 0; k < ids.length; k++) {
                store.abcEvolutions[ids[k]] = d[ids[k]] || null;
            }
        });
    }

    return {badge: badge, marque: marque, charger: charger, demander: demander};
}());

/**
 * Plan du 11/12, point 4 : dans les recherches du menu SERVICE CLIENT (vente VO / VNO, pre-vente, vente depot,
 * proforma, analyse posologie, contre-indications, interactions, produits rates), le texte saisi ne commence ni par
 * une espace, ni par « - », « * » ou « + ». Un champ porte la regle par rechercheSansSigne: true ; le debut fautif est
 * retire a la frappe comme au collage (le curseur reste a sa place), et la requete d'une liste deroulante est nettoyee
 * aussi (beforequery). Ces signes restent permis apres le premier caractere.
 */
window.PrestigeRecherche = (function () {
    'use strict';

    var DEBUT = /^[\s\-*+\u00a0\u202f]+/;

    function nettoyer(texte) {
        return String(texte === null || texte === undefined ? '' : texte).replace(DEBUT, '');
    }

    function corriger(champ) {
        var dom = champ && champ.inputEl && champ.inputEl.dom, brut, propre, position;
        if (!dom) {
            return false;
        }
        brut = dom.value;
        propre = nettoyer(brut);
        if (propre === brut) {
            return false;
        }
        position = typeof dom.selectionStart === 'number' ? dom.selectionStart : brut.length;
        dom.value = propre;
        try {
            position = Math.max(0, position - (brut.length - propre.length));
            dom.setSelectionRange(position, position);
        } catch (e) {
            // champ sans selection (type non texte) : le texte est corrige, le curseur reste ou il est
        }
        return true;
    }

    function proteger(champ) {
        if (!champ || champ.prRechercheProtegee || !champ.inputEl) {
            return;
        }
        champ.prRechercheProtegee = true;
        champ.inputEl.dom.addEventListener('input', function () {
            corriger(champ);
        }, true);
        champ.on('beforequery', function (qe) {
            if (qe && typeof qe.query === 'string') {
                qe.query = nettoyer(qe.query);
            }
        });
        corriger(champ);
    }

    (function brancher() {
        var Texte = window.Ext && Ext.form && Ext.form.field && Ext.form.field.Text, origine;
        if (!Texte || Texte.prototype.prRechercheSansSigne) {
            return;
        }
        /* methode d'origine gardee a part, comme pour alignPicker ci-dessus */
        origine = Texte.prototype.afterRender;
        Ext.override(Texte, {
            prRechercheSansSigne: true,
            afterRender: function () {
                origine.apply(this, arguments);
                if (this.rechercheSansSigne) {
                    proteger(this);
                }
            }
        });
    }());

    return {DEBUT: DEBUT, nettoyer: nettoyer, corriger: corriger, proteger: proteger};
}());

/*
 * Retours du 11/12, point C : en-tetes coupes du « Suivi mouvement article » (2 et complet). Les libelles sont mis en
 * majuscules et espaces par le theme : « QTÉ.PÉRIMÉE » ne tenait plus dans les 78 px prevus pour « Qté.périmée ».
 * Chaque colonne de largeur fixe dont le libelle deborde est elargie a la taille du libelle (marges comprises).
 * Rien n'est retreci ; une colonne cachee ou de largeur nulle n'est pas touchee.
 */
window.PrestigeEntetes = (function () {
    function besoin(c) {
        var titre = c.titleEl || (c.el && c.el.down('.x-column-header-inner'));
        var texte = c.textEl || (c.el && c.el.down('.x-column-header-text'));
        if (!titre || !texte || !titre.dom || !texte.dom) {
            return 0;
        }
        var st = window.getComputedStyle(titre.dom);
        var marges = (parseFloat(st.paddingLeft) || 0) + (parseFloat(st.paddingRight) || 0);
        return Math.ceil(texte.dom.getBoundingClientRect().width + marges + 6);
    }

    /** Elargit les colonnes dont l'en-tete est coupe ; rend le nombre de colonnes elargies. */
    function ajuster(grille) {
        if (!grille || grille.isDestroyed || !grille.headerCt || !grille.rendered) {
            return 0;
        }
        var n = 0, aElargir = [];
        Ext.each(grille.headerCt.getGridColumns(), function (c) {
            if (c.hidden || !c.rendered || c.flex || !c.getWidth()) {
                return;
            }
            var b = besoin(c);
            if (b > c.getWidth()) {
                aElargir.push([c, b]);
            }
        });
        if (!aElargir.length) {
            return 0;
        }
        Ext.suspendLayouts();
        try {
            Ext.each(aElargir, function (x) {
                x[0].setWidth(x[1]);
                n++;
            });
        } finally {
            Ext.resumeLayouts(true);
        }
        return n;
    }

    /** A brancher sur une grille : ajuste a l'affichage, puis une fois les polices chargees. */
    function suivre(grille) {
        grille.on('viewready', function () {
            ajuster(grille);
            if (document.fonts && document.fonts.ready) {
                document.fonts.ready.then(function () {
                    ajuster(grille);
                });
            }
        }, null, {single: true});
    }

    return {ajuster: ajuster, suivre: suivre, besoin: besoin};
}());

/*
 * Retours du 14/12, point 1 : boutons d'action rognes au bord droit des grilles (Retour fournisseur : « Imprimer » ;
 * Emplacement : colonne d'icones ; et d'autres menus). Cause commune : le theme dessine les icones d'action en boutons
 * de 26 px (24 px en liste) avec marges, alors que les colonnes d'action gardent la largeur fixe prevue pour une image
 * de 16 px (30 px le plus souvent). Le bouton deborde de sa cellule, qui le coupe ; en derniere colonne, la partie
 * coupee tombe sous la barre de defilement verticale, d'ou l'impression d'une barre qui le cache.
 * A chaque affichage des lignes d'une grille, une colonne d'action de largeur fixe dont le contenu deborde est elargie
 * de ce qui manque (les colonnes souples cedent la place). Rien n'est retreci ; colonne cachee ou souple : inchangee ;
 * au plus 400 px gagnes par colonne (garde-fou).
 */
window.PrestigeColonnesAction = (function () {
    var MAX_GAIN = 400, MAX_LIGNES = 60;

    /** Largeur qui manque a la colonne : debordement le plus grand parmi les lignes affichees (0 si tout tient). */
    function manque(vue, col) {
        var cellules, i, n, m = 0;
        try {
            cellules = vue.getEl().dom.querySelectorAll(col.getCellInnerSelector());
        } catch (e) {
            return 0;
        }
        n = Math.min(cellules.length, MAX_LIGNES);
        for (i = 0; i < n; i++) {
            if (cellules[i].clientWidth > 0) {
                m = Math.max(m, cellules[i].scrollWidth - cellules[i].clientWidth);
            }
        }
        return m;
    }

    /** Elargit les colonnes d'action qui debordent ; rend le nombre de colonnes elargies. */
    function ajuster(vue) {
        if (!vue || vue.isDestroyed || !vue.rendered || !vue.headerCt || !vue.getEl() || !vue.isVisible(true)) {
            return 0;
        }
        var aElargir = [];
        Ext.each(vue.headerCt.getGridColumns(), function (c) {
            if (!c.isXType('actioncolumn') || c.hidden || c.flex || !c.rendered || !c.getWidth()) {
                return;
            }
            var m = manque(vue, c), deja = c.prestigeGainAction || 0;
            if (m > 0 && deja < MAX_GAIN) {
                aElargir.push([c, Math.min(m + 2, MAX_GAIN - deja)]);
            }
        });
        if (!aElargir.length) {
            return 0;
        }
        Ext.suspendLayouts();
        try {
            Ext.each(aElargir, function (x) {
                x[0].prestigeGainAction = (x[0].prestigeGainAction || 0) + x[1];
                x[0].setWidth(x[0].getWidth() + x[1]);
            });
        } finally {
            Ext.resumeLayouts(true);
        }
        return aElargir.length;
    }

    function planifier(vue) {
        if (!vue || !vue.isXType || vue.prestigeColonnesActionPlanifie) {
            return;
        }
        vue.prestigeColonnesActionPlanifie = true;
        Ext.defer(function () {
            vue.prestigeColonnesActionPlanifie = false;
            try {
                ajuster(vue);
            } catch (e) {
                if (window.console) {
                    console.error('[Prestige] elargissement des colonnes d\'action impossible', e);
                }
            }
        }, 1);
    }

    /* toutes les vues de grille, une seule fois : premier affichage et chaque reaffichage des lignes (chargement, tri,
       page). Ecoute posee sur la classe : le gestionnaire recoit la vue en premier argument et ne rend jamais false
       (un false annulerait l'evenement d'origine). */
    if (window.Ext && Ext.util && Ext.util.Observable && Ext.view && Ext.view.Table) {
        Ext.util.Observable.observe(Ext.view.Table, {
            viewready: function (vue) {
                planifier(vue);
            },
            refresh: function (vue) {
                planifier(vue);
            }
        });
    }

    return {ajuster: ajuster, manque: manque};
}());

/*
 * Retours du 14/12, point 1 (suite) : barres de defilement SUPERPOSEES (Chrome sous Windows 11, Firefox). Elles ne
 * prennent aucune place : ExtJS mesure une barre de 0 px et ne reserve rien a droite des grilles ; la barre se dessine
 * alors sur la derniere colonne (icones d'action de l'Emplacement), plus large encore au survol de la souris.
 * Quand la mesure donne 0, la mise en page des COLONNES DE GRILLE (Ext.grid.ColumnLayout)
 * recoit la largeur d'une barre classique (15 px) : les colonnes s'arretent avant la barre. Decision du 14/12 : le reste
 * d'ExtJS (formulaires qui defilent, ecran de vente, conteneurs, grilles verrouillees) garde la mesure reelle.
 * Une mesure non nulle (barres classiques) est rendue telle quelle partout : rien ne change sur ces postes.
 */
window.PrestigeBarresSuperposees = (function () {
    var LARGEUR = 15, profondeur = 0, origine = window.Ext && Ext.getScrollbarSize;
    if (!origine || origine.prestigeBarresSuperposees || !Ext.grid || !Ext.grid.ColumnLayout) {
        return null;
    }
    var remplacement = function () {
        var t = origine.apply(Ext, arguments);
        if (profondeur > 0 && t && t.width === 0 && t.height === 0 && Ext.isReady) {
            return {width: LARGEUR, height: LARGEUR, superposees: true};
        }
        return t;
    };
    remplacement.prestigeBarresSuperposees = true;
    Ext.getScrollbarSize = remplacement;

    /* methode appelee « dans une grille » : la largeur de 15 px ne vaut que pendant son execution */
    function envelopper(proto, nom) {
        var m = proto && proto[nom];
        if (!Ext.isFunction(m) || m.prestigeDansGrille) {
            return;
        }
        var enveloppe = function () {
            profondeur++;
            try {
                return m.apply(this, arguments);
            } finally {
                profondeur--;
            }
        };
        enveloppe.prestigeDansGrille = true;
        enveloppe.$owner = m.$owner;
        enveloppe.$name = m.$name;
        enveloppe.$previous = m.$previous;
        proto[nom] = enveloppe;
    }
    Ext.each(['initLayout', 'beginLayout', 'getContainerSize', 'publishInnerCtSize'], function (nom) {
        envelopper(Ext.grid.ColumnLayout.prototype, nom);
    });
    /* Codex 14/12 (2e relecture) : Column.show n'est pas enveloppee : elle relance la mise en page de tout l'ecran
       (resumeLayouts) et d'autres composants y liraient les 15 px */
    return {LARGEUR: LARGEUR, origine: origine, dansGrille: function () {
            return profondeur > 0;
        }};
}());

/* Retour du 15/12 (plan du 15/12, point 2) : longueur minimale des mots de passe, parametre de l'officine
   (KEY_MDP_LONGUEUR_MIN, 8 par defaut). Les ecrans qui fixent un mot de passe la relisent avant l'envoi ; le serveur
   la verifie de toute facon. Aucun mot de passe ne passe ici. */
window.PrestigeMotDePasse = (function () {
    var DEFAUT = 8, longueur = DEFAUT;
    return {
        DEFAUT: DEFAUT,
        longueur: function () {
            return longueur;
        },
        /* relit la regle en vigueur puis appelle suite(longueur) ; sans reponse lisible, la derniere connue */
        charger: function (suite) {
            Ext.Ajax.request({
                method: 'GET', url: '../api/v1/user/mot-de-passe-regle',
                callback: function (o, succes, r) {
                    var d = succes ? Ext.JSON.decode(r.responseText || '{}', true) : null;
                    if (d && d.success === true && d.longueurMin > 0) {
                        longueur = d.longueurMin;
                    }
                    if (suite) {
                        suite(longueur);
                    }
                }
            });
        },
        message: function (n) {
            return 'Le mot de passe doit compter au moins ' + n + ' caractères';
        }
    };
}());

/*
 * Demande du 17/12 : SUIVI DES MOUVEMENTS D'UN ARTICLE. La ligne-jour qui porte un mouvement d'annulation a la date de
 * la vente (« Annuler à la date de la vente », table t_annulation_datee, champ annulationsDatees de la reponse) recoit
 * une pastille « A » a cote de la date ; au survol : « Annulation antérieure », saisie le … par …, motif, quantite.
 * Le stock debut / fin du jour reste tel quel (decision du 17/12 : pas de recalcul de l'historique).
 */
window.PrestigeAnnulationDatee = (function () {
    function infobulle(liste) {
        var e = Ext.String.htmlEncode;
        return liste.map(function (a) {
            return 'Annulation antérieure : ' + e(String(a.quantite)) + ' rendu(s), saisie le ' + e(a.saisie || '')
                    + (a.utilisateur ? ' par ' + e(a.utilisateur) : '') + (a.motif ? ' — motif : ' + e(a.motif) : '');
        }).join('<br>');
    }
    /* renderer de la colonne Date : la date, puis la pastille si la ligne en porte une */
    function date(v, meta, rec) {
        var liste = rec && rec.raw && rec.raw.annulationsDatees;
        var texte = Ext.String.htmlEncode(v === null || v === undefined ? '' : String(v));
        if (!liste || !liste.length) {
            return texte;
        }
        var bulle = Ext.String.htmlEncode(infobulle(liste));
        return texte + ' <span class="pastille-annulation-datee" data-qtip="' + bulle + '" style="display:inline-block;'
                + 'min-width:16px;height:16px;line-height:16px;padding:0 4px;margin-left:4px;border-radius:8px;'
                + 'background:#1a3d6d;color:#fff;font-size:10px;font-weight:bold;text-align:center;cursor:help">A</span>';
    }
    return {date: date, infobulle: infobulle};
})();
